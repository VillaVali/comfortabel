import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName } from "drizzle-orm";
import { FakeDb, type Pred, type OrderSpec } from "./test/fakeDb";

vi.mock("drizzle-orm", async (importOriginal) => {
  const actual = await importOriginal<typeof import("drizzle-orm")>();
  return {
    ...actual,
    eq: (col: any, value: any): Pred => ({ kind: "eq", col: { name: col?.name }, value }),
    desc: (col: any): OrderSpec => ({ col: { name: col?.name }, dir: "desc" }),
    and: (...parts: Pred[]): Pred => ({ kind: "and", parts: parts.filter(Boolean) }),
    inArray: (col: any, values: any[]): Pred => ({ kind: "in", col: { name: col?.name }, values }),
  };
});

vi.mock("./db", () => ({ getDb: async () => fake }));
vi.mock("./_core/notification", () => ({ notifyOwner: async () => true }));
vi.mock("./email", () => ({
  sendInvitationEmail: vi.fn().mockResolvedValue({ success: true }),
  sendPortalAccessEmail: vi.fn().mockResolvedValue({ success: true }),
}));
vi.mock("./featureGates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./featureGates")>();
  return {
    ...actual,
    assertCapabilityOpen: vi.fn(),
    isLimitedReleaseActiveFor: (capability: string) => capability === "customer_activation",
  };
});

import { appRouter } from "./routers";
import { sendInvitationEmail } from "./email";
import { users, customers, properties, invitations, founding100Leads, auditLog } from "../drizzle/schema";
import type { TrpcContext } from "./context";

const T = {
  users: getTableName(users),
  customers: getTableName(customers),
  properties: getTableName(properties),
  invitations: getTableName(invitations),
  founding100Leads: getTableName(founding100Leads),
  auditLog: getTableName(auditLog),
};

let fake: FakeDb;

function ctxFor(user: { id: number; role: "admin" | "manager" | "user" }): TrpcContext {
  return {
    user: {
      id: user.id,
      role: user.role,
      email: `user-${user.id}@synthetisch.invalid`,
      name: user.role === "admin" ? "Testbeheerder" : "Testgebruiker",
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    } as NonNullable<TrpcContext["user"]>,
    req: { protocol: "https", headers: {}, ip: "127.0.0.1" } as TrpcContext["req"],
    res: { clearCookie: () => {} } as TrpcContext["res"],
  };
}

beforeEach(() => {
  fake = new FakeDb({
    [T.users]: [{ id: 1, name: "Testbeheerder", email: "admin@synthetisch.invalid", role: "admin", isActive: true }],
    [T.customers]: [],
    [T.properties]: [],
    [T.invitations]: [],
    [T.founding100Leads]: [{
      id: 150001,
      name: "Acceptatie A — Fictief",
      email: "vv7-lr-a@synthetisch.invalid",
      phone: null,
      postalCode: "1521MC",
      message: "synthetische aanvraag",
      status: "new",
      marketingOptIn: false,
      customerId: null,
      decisionBy: null,
      decidedAt: null,
      rejectionReason: null,
      invitationLastSentAt: null,
      invitationError: null,
      createdAt: new Date("2026-11-22T10:00:00Z"),
    }],
    [T.auditLog]: [],
  });
});

describe("founding100Leads admin route", () => {
  it("rejects a normal user before reading or mutating leads", async () => {
    await expect(appRouter.createCaller(ctxFor({ id: 2, role: "user" })).founding100Leads.list()).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(fake.rowsOf(T.customers)).toHaveLength(0);
  });

  it("approves idempotently, creates one customer contact and audits the decision", async () => {
    const caller = appRouter.createCaller(ctxFor({ id: 1, role: "admin" }));
    const first = await caller.founding100Leads.approve({ leadId: 150001 });
    const second = await caller.founding100Leads.approve({ leadId: 150001 });
    expect(first).toMatchObject({ success: true, status: "accepted", alreadyApproved: false });
    expect(second).toMatchObject({ success: true, status: "accepted", alreadyApproved: true });
    expect(fake.rowsOf(T.customers)).toHaveLength(1);
    expect(fake.rowsOf(T.customers)[0]).toMatchObject({ email: "vv7-lr-a@synthetisch.invalid", firstName: "Acceptatie", lastName: "A — Fictief" });
    expect(fake.rowsOf(T.founding100Leads)[0]).toMatchObject({ status: "accepted", customerId: 1, decisionBy: 1 });
    expect(fake.rowsOf(T.auditLog).filter((row) => row.action === "founding100.application_approved")).toHaveLength(1);
  });

  it("keeps approval and invitation status separate and reuses one invitation token", async () => {
    const caller = appRouter.createCaller(ctxFor({ id: 1, role: "admin" }));
    const approval = await caller.founding100Leads.approve({ leadId: 150001 });
    expect(fake.rowsOf(T.properties)).toHaveLength(0);
    const first = await caller.founding100Leads.sendInvitation({ leadId: 150001, origin: "https://test.example.invalid" });
    const second = await caller.founding100Leads.sendInvitation({ leadId: 150001, origin: "https://test.example.invalid" });
    expect(approval.status).toBe("accepted");
    expect(first.emailSent).toBe(true);
    expect(second.emailSent).toBe(true);
    expect(fake.rowsOf(T.invitations)).toHaveLength(1);
    expect(fake.rowsOf(T.founding100Leads)[0].invitationLastSentAt).toBeInstanceOf(Date);
    expect(fake.rowsOf(T.founding100Leads)[0].invitationError).toBeNull();
  });

  it("stores a failed delivery and retries the same pending invite safely", async () => {
    const caller = appRouter.createCaller(ctxFor({ id: 1, role: "admin" }));
    await caller.founding100Leads.approve({ leadId: 150001 });
    vi.mocked(sendInvitationEmail).mockResolvedValueOnce({ success: false, error: "synthetic provider refusal" });
    const failed = await caller.founding100Leads.sendInvitation({ leadId: 150001, origin: "https://test.example.invalid" });
    const firstToken = fake.rowsOf(T.invitations)[0].token;
    expect(failed.emailSent).toBe(false);
    expect(fake.rowsOf(T.founding100Leads)[0]).toMatchObject({ invitationLastSentAt: null, invitationError: "synthetic provider refusal" });
    vi.mocked(sendInvitationEmail).mockResolvedValueOnce({ success: true });
    const retried = await caller.founding100Leads.sendInvitation({ leadId: 150001, origin: "https://test.example.invalid" });
    expect(retried.emailSent).toBe(true);
    expect(fake.rowsOf(T.invitations)).toHaveLength(1);
    expect(fake.rowsOf(T.invitations)[0].token).toBe(firstToken);
  });

  it("records a rejection with actor and reason and cannot mix it with property validation", async () => {
    const caller = appRouter.createCaller(ctxFor({ id: 1, role: "admin" }));
    await caller.founding100Leads.reject({ leadId: 150001, reason: "Synthetische afwijsproef" });
    expect(fake.rowsOf(T.founding100Leads)[0]).toMatchObject({ status: "rejected", decisionBy: 1, rejectionReason: "Synthetische afwijsproef" });
    expect(fake.rowsOf(T.properties)).toHaveLength(0);
    expect(fake.rowsOf(T.auditLog).some((row) => row.action === "founding100.application_rejected")).toBe(true);
  });
});
