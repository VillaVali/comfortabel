import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./context";
vi.mock("resend", () => ({ Resend: class {
  emails = { send: () => { throw new Error("REAL_MAIL_FORBIDDEN"); } };
} }));
const state = vi.hoisted(() => ({
  enabled: false,
  getStatus: vi.fn(),
  process: vi.fn(),
  audit: vi.fn(),
  database: {},
}));
vi.mock("./moneybirdContacts", () => ({
  moneybirdContactProvisioningEnabled: () => state.enabled,
  getMoneybirdContactStatus: (...args: unknown[]) => state.getStatus(...args),
  processMoneybirdContact: (...args: unknown[]) => state.process(...args),
}));
vi.mock("./db", () => ({ getDb: async () => state.database }));
vi.mock("./lib/audit", async original => ({
  ...await original<typeof import("./lib/audit")>(),
  writeCriticalAudit: (...args: unknown[]) => state.audit(...args),
}));
import { appRouter } from "./routers";
function context(role: NonNullable<TrpcContext["user"]>["role"] = "user"): TrpcContext {
  return {
    user: role ? { id: 930101, name: "Synthetic Owner", email: "owner@example.invalid", role,
      isActive: true, createdAt: new Date(), updatedAt: new Date(), lastSignedIn: null } : null,
    req: { headers: {}, protocol: "https", ip: "127.0.0.1" }, res: {},
  } as TrpcContext;
}
function caller(role: "user" | "manager" | "comfortabel_employee" | "admin" | null) {
  const ctx = role ? context(role) : { ...context(), user: null };
  return appRouter.createCaller(ctx).moneybirdContacts;
}
beforeEach(() => {
  state.enabled = false;
  state.getStatus.mockReset().mockResolvedValue({ status: "pending", attemptCount: 2,
    lastErrorCode: "CONTACT_NETWORK_ERROR", nextAttemptAt: new Date() });
  state.process.mockReset().mockResolvedValue("linked");
  state.audit.mockReset().mockResolvedValue(undefined);
});
describe("Moneybird account contact access", () => {
  it("rejects anonymous status and retry before helper access", async () => {
    await expect(caller(null).myStatus()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(caller(null).status({ userId: 930102 })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(caller(null).retry({ userId: 930102 })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(state.getStatus).not.toHaveBeenCalled();
    expect(state.process).not.toHaveBeenCalled();
  });
  it.each(["user", "manager", "comfortabel_employee"] as const)("rejects %s admin lookup and retry", async role => {
    await expect(caller(role).status({ userId: 930102 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller(role).retry({ userId: 930102 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(state.getStatus).not.toHaveBeenCalled();
    expect(state.audit).not.toHaveBeenCalled();
  });
  it("uses only the authenticated ID and exposes only a status", async () => {
    expect(await caller("user").myStatus()).toEqual({ status: "pending" });
    expect(state.getStatus).toHaveBeenCalledWith(930101);
    expect(state.process).not.toHaveBeenCalled();
  });
  it("rejects forged own-status user IDs", async () => {
    await expect((caller("user").myStatus as any)({ userId: 930102 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(state.getStatus).not.toHaveBeenCalled();
  });
  it("allows only an admin to read redacted operational status", async () => {
    const result = await caller("admin").status({ userId: 930102 });
    expect(result).toMatchObject({ status: "pending", attemptCount: 2 });
    expect(state.getStatus).toHaveBeenCalledWith(930102);
    expect(state.process).not.toHaveBeenCalled();
  });
  it("closed gate prevents admin retries before DB/helper access", async () => {
    expect(await caller("admin").retry({ userId: 930102 })).toEqual({ status: "disabled" });
    expect(state.getStatus).not.toHaveBeenCalled();
    expect(state.process).not.toHaveBeenCalled();
  });
  it("never backfills existing users without a registration queue", async () => {
    state.enabled = true;
    state.getStatus.mockResolvedValue({ status: "not_queued" });
    expect(await caller("admin").retry({ userId: 930102 })).toEqual({ status: "not_queued" });
    expect(state.process).not.toHaveBeenCalled();
    expect(state.audit).not.toHaveBeenCalled();
  });
  it("audits an admin retry before invoking the fenced worker", async () => {
    state.enabled = true;
    expect(await caller("admin").retry({ userId: 930102 })).toEqual({ status: "linked" });
    expect(state.audit).toHaveBeenCalledWith(state.database, expect.objectContaining({
      actorUserId: 930101, action: "moneybird.contact.retry_requested", entityId: 930102,
    }));
    expect(state.process).toHaveBeenCalledWith(930102, { db: state.database });
    expect(state.audit.mock.invocationCallOrder[0]).toBeLessThan(state.process.mock.invocationCallOrder[0]);
  });
  it("does not retry if the required audit fails", async () => {
    state.enabled = true;
    state.audit.mockRejectedValue(new Error("synthetic audit failure"));
    await expect(caller("admin").retry({ userId: 930102 })).rejects.toThrow();
    expect(state.process).not.toHaveBeenCalled();
  });
  it("never accepts a provider contact ID or reset-marker instruction", async () => {
    state.enabled = true;
    await expect(caller("admin").retry({ userId: 930102, providerContactId: "9001" } as any)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller("admin").retry({ userId: 930102, clearCreateAttemptedAt: true } as any)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(state.process).not.toHaveBeenCalled();
  });
  it.each([0, -1, 1.5, 2147483648])("rejects invalid account ID %s", async userId => {
    await expect(caller("admin").retry({ userId })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(state.getStatus).not.toHaveBeenCalled();
  });
});
