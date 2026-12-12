import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REGISTRATION_PRIVACY_VERSION, REGISTRATION_TERMS_VERSION } from "../shared/registrationContract";
import { emailVerificationTokens, users } from "../drizzle/schema";

const mocks = vi.hoisted(() => ({
  getDb: vi.fn(), queue: vi.fn(), process: vi.fn(), activate: vi.fn(), validate: vi.fn(),
  welcome: vi.fn(), verification: vi.fn(), session: vi.fn(), fetch: vi.fn<typeof fetch>(),
}));
vi.mock("./db", () => ({ getDb: mocks.getDb }));
vi.mock("./email", () => ({
  sendPasswordResetEmail: vi.fn(), sendWelcomeEmail: mocks.welcome,
  sendAdminNewUserEmail: vi.fn(), sendEmailVerificationEmail: mocks.verification,
}));
vi.mock("./context", () => ({ COOKIE_NAME: "synthetic-session", createSessionToken: mocks.session, verifySessionToken: vi.fn() }));
vi.mock("bcryptjs", () => ({ default: { hash: vi.fn(async () => "synthetic-hash-not-a-real-password"), compare: vi.fn(async () => true) } }));
vi.mock("./invitationActivation", async importOriginal => {
  const actual = await importOriginal<typeof import("./invitationActivation")>();
  return { ...actual, activateInvitation: mocks.activate, validateInvitationActivation: mocks.validate };
});
vi.mock("./moneybirdContacts", async importOriginal => {
  const actual = await importOriginal<typeof import("./moneybirdContacts")>();
  return { ...actual, queueMoneybirdContact: mocks.queue, tryProcessMoneybirdContact: mocks.process };
});

import { authRouter } from "./auth";

type Request = { body: Record<string, unknown>; query: Record<string, unknown>; headers: Record<string, string>; protocol: string; ip: string };
function request(body: Record<string, unknown> = {}, query: Record<string, unknown> = {}): Request {
  return { body, query, headers: { host: "synthetic.invalid" }, protocol: "https", ip: "127.0.0.1" };
}
function recorder() {
  const state: { status: number; body?: unknown; location?: string } = { status: 200 };
  const res = {
    status: vi.fn((status: number) => { state.status = status; return res; }),
    json: vi.fn((body: unknown) => { state.body = body; return res; }),
    send: vi.fn((body: unknown) => { state.body = body; return res; }),
    redirect: vi.fn((location: string) => { state.status = 302; state.location = location; return res; }),
    cookie: vi.fn(),
  };
  return { res, state };
}
function handler(path: string, method: "get" | "post") {
  const layer = (authRouter as any).stack.find((entry: any) => entry.route?.path === path && entry.route.methods[method]);
  expect(layer).toBeDefined();
  return layer.route.stack[0].handle as (req: Request, res: ReturnType<typeof recorder>["res"]) => Promise<unknown>;
}
function selectRows(rows: unknown[]) {
  const query: any = { from: vi.fn(() => query), where: vi.fn(() => query), for: vi.fn(() => query), limit: vi.fn(async () => rows) };
  return query;
}
const VALID_TOKEN = "a".repeat(96);
const ACCOUNT_ID = 701;
const verifiedUser = () => ({ id: ACCOUNT_ID, name: "Synthetische Testklant", email: "auth-contact@synthetic.invalid", role: "user", isActive: true, emailVerifiedAt: new Date(), loginMethod: "email", passwordHash: "synthetic" });
const consent = { termsAccepted: true, privacyVersion: REGISTRATION_PRIVACY_VERSION, termsVersion: REGISTRATION_TERMS_VERSION, marketingOptIn: false };

function verificationDb(rows: unknown[]) {
  const events: string[] = [];
  const values: Array<{ table: unknown; patch: any }> = [];
  const tx = {
    select: vi.fn(() => selectRows(rows)),
    update: vi.fn((table: unknown) => ({ set: (patch: unknown) => ({ where: vi.fn(async () => { values.push({ table, patch }); events.push(table === users ? "verified" : "token-consumed"); return [{ affectedRows: 1 }]; }) }) })),
  };
  let committed = false;
  const db = { transaction: vi.fn(async (work: (t: typeof tx) => Promise<unknown>) => { events.push("begin"); const result = await work(tx); committed = true; events.push("commit"); return result; }) };
  mocks.queue.mockImplementation(async (passedTx, id) => {
    expect(passedTx).toBe(tx); expect(id).toBe(ACCOUNT_ID); expect(committed).toBe(false);
    const update = values.find(entry => entry.table === users)?.patch;
    expect(update).toMatchObject({ isActive: true, emailVerifiedAt: expect.any(Date) });
    expect(mocks.fetch).not.toHaveBeenCalled();
    events.push("queue");
  });
  mocks.process.mockImplementation(async id => { expect(id).toBe(ACCOUNT_ID); expect(committed).toBe(true); events.push("process"); });
  return { db, tx, values, events, committed: () => committed };
}

/** Real service/adapter, fake DB transport, synthetic 503: checks the real
 * tryProcess boundary rather than replacing it with a no-op that hides failure. */
async function useRealFailingProvider() {
  const actual = await vi.importActual<typeof import("./moneybirdContacts")>("./moneybirdContacts");
  mocks.process.mockImplementation(actual.tryProcessMoneybirdContact);
  const user = verifiedUser();
  const link = {
    id: 1701, userId: user.id, administrationId: "10001", externalCustomerId: "comf_123e4567-e89b-42d3-a456-426614174000",
    identityHash: createHash("sha256").update(user.email).digest("hex"), status: "pending", attemptCount: 0,
    providerContactId: null, createAttemptedAt: null, nextAttemptAt: null, leaseToken: null, leaseExpiresAt: null,
  };
  const select = vi.fn().mockReturnValueOnce(selectRows([link])).mockReturnValueOnce(selectRows([user]));
  const tx = {
    select,
    update: vi.fn(() => ({ set: vi.fn(() => ({ where: vi.fn(async () => [{ affectedRows: 1 }]) })) })),
    insert: vi.fn(() => ({ values: vi.fn(async () => [{ insertId: 1 }]) })),
  };
  const serviceDb = { transaction: vi.fn(async (work: (t: typeof tx) => Promise<unknown>) => work(tx)) };
  mocks.getDb.mockResolvedValueOnce(serviceDb);
  mocks.fetch.mockResolvedValue(new Response(JSON.stringify({ error: "synthetic outage" }), { status: 503 }));
  return serviceDb;
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  vi.stubEnv("MONEYBIRD_CONTACT_PROVISIONING_ENABLED", "true");
  vi.stubEnv("MONEYBIRD_ADMINISTRATION_ID", "10001");
  vi.stubEnv("MONEYBIRD_CONTACTS_API_TOKEN", "synthetic-auth-contact-only-token");
  vi.stubEnv("COMFORTABEL_FREE_REGISTRATION_RELEASE", "false");
  // No test in this file can access a real DB, mail service, auth token issuer or fetch.
  vi.stubGlobal("fetch", mocks.fetch);
  mocks.fetch.mockImplementation(async () => { throw new Error("REAL_PROVIDER_CALL_FORBIDDEN"); });
  mocks.welcome.mockResolvedValue({ success: true }); mocks.verification.mockResolvedValue({ success: true });
  mocks.session.mockResolvedValue("synthetic-session-value");
  mocks.queue.mockResolvedValue(undefined); mocks.process.mockResolvedValue(undefined);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("Moneybird contact auth hooks — direct authRouter stack, no database", () => {
  it("valid email verification updates eligibility and queues inside the same transaction, then processes only after commit", async () => {
    const fixture = verificationDb([{ id: 19, userId: ACCOUNT_ID }]);
    mocks.getDb.mockResolvedValueOnce(fixture.db);
    const { res, state } = recorder();
    await handler("/verify-email", "get")(request({}, { token: VALID_TOKEN }), res);
    expect(fixture.events).toEqual(["begin", "token-consumed", "verified", "queue", "commit", "process"]);
    expect(fixture.values[0].table).toBe(emailVerificationTokens);
    expect(fixture.values[0].patch.usedAt).toBeInstanceOf(Date);
    expect(mocks.queue).toHaveBeenCalledTimes(1);
    expect(mocks.process).toHaveBeenCalledTimes(1); expect(mocks.process).toHaveBeenCalledWith(ACCOUNT_ID);
    expect(state).toMatchObject({ status: 302, location: "/mijn/onboarding" });
    expect(mocks.fetch).not.toHaveBeenCalled();
  }, 6_000);

  it("malformed verification token is rejected before DB, queue or provider", async () => {
    const { res, state } = recorder();
    await handler("/verify-email", "get")(request({}, { token: "invalid-token" }), res);
    expect(state.status).toBe(400);
    expect(mocks.getDb).not.toHaveBeenCalled(); expect(mocks.queue).not.toHaveBeenCalled();
    expect(mocks.process).not.toHaveBeenCalled(); expect(mocks.fetch).not.toHaveBeenCalled();
  }, 6_000);

  it("a failed durable queue write prevents commit, session issuance and provider work", async () => {
    const fixture = verificationDb([{ id: 19, userId: ACCOUNT_ID }]);
    mocks.getDb.mockResolvedValueOnce(fixture.db);
    mocks.queue.mockRejectedValueOnce(new Error("synthetic local queue failure"));
    const { res, state } = recorder();
    await handler("/verify-email", "get")(request({}, { token: VALID_TOKEN }), res);
    expect(state.status).toBe(503);
    expect(String(state.body)).not.toContain("synthetic local queue failure");
    expect(fixture.committed()).toBe(false);
    expect(mocks.session).not.toHaveBeenCalled();
    expect(mocks.process).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  }, 6_000);

  it.each(["unknown", "expired", "already-consumed"])("%s valid-format verification token never queues or calls provider", async () => {
    // The real SQL query filters usedAt/expiresAt; no matching row reaches the hook.
    const fixture = verificationDb([]); mocks.getDb.mockResolvedValueOnce(fixture.db);
    const { res, state } = recorder();
    await handler("/verify-email", "get")(request({}, { token: VALID_TOKEN }), res);
    expect(state.status).toBe(400); expect(fixture.tx.update).not.toHaveBeenCalled();
    expect(mocks.queue).not.toHaveBeenCalled(); expect(mocks.process).not.toHaveBeenCalled(); expect(mocks.fetch).not.toHaveBeenCalled();
  }, 6_000);

  it("self-registration remains unverified/inactive, sends verification mail and never queues or POSTs", async () => {
    vi.stubEnv("COMFORTABEL_FREE_REGISTRATION_RELEASE", "true");
    const inserted: Array<{ table: unknown; value: any }> = [];
    const tx = { insert: vi.fn((table: unknown) => ({ values: vi.fn(async (value: unknown) => { inserted.push({ table, value }); return [{ insertId: ACCOUNT_ID }]; }) })) };
    const db = { select: () => selectRows([]), transaction: vi.fn(async (work: (t: typeof tx) => Promise<unknown>) => work(tx)) };
    mocks.getDb.mockResolvedValueOnce(db);
    const { res, state } = recorder();
    await handler("/register", "post")(request({ name: "Synthetische Testklant", email: "new-auth@synthetic.invalid", password: "Synthetisch-123!", ...consent }), res);
    expect(state.status).toBe(202);
    expect(inserted.find(entry => entry.table === users)?.value).toMatchObject({ isActive: false, emailVerifiedAt: null, loginMethod: "email" });
    expect(inserted.find(entry => entry.table === emailVerificationTokens)?.value).toMatchObject({ userId: ACCOUNT_ID, token: expect.stringMatching(/^[a-f0-9]{96}$/) });
    expect(mocks.verification).toHaveBeenCalledTimes(1);
    expect(mocks.queue).not.toHaveBeenCalled(); expect(mocks.process).not.toHaveBeenCalled(); expect(mocks.fetch).not.toHaveBeenCalled();
  }, 6_000);

  it("invitation route processes exactly the newly activated account ID after helper commit, without duplicate queue", async () => {
    const db = { syntheticActivationDb: true }; mocks.getDb.mockResolvedValueOnce(db);
    const activated = { id: ACCOUNT_ID, name: "Synthetische Testklant", email: "auth-contact@synthetic.invalid", role: "user" };
    let committed = false;
    mocks.validate.mockResolvedValue({});
    mocks.activate.mockImplementation(async (passedDb, input) => {
      expect(passedDb).toBe(db); expect(input.token).toBe(VALID_TOKEN); expect(input.email).toBe(activated.email);
      committed = true; return activated;
    });
    mocks.process.mockImplementation(async id => { expect(committed).toBe(true); expect(id).toBe(activated.id); });
    const { res, state } = recorder();
    await handler("/register", "post")(request({ ...activated, password: "Synthetisch-123!", inviteToken: VALID_TOKEN, ...consent }), res);
    expect(state).toMatchObject({ status: 201, body: activated });
    expect(mocks.activate).toHaveBeenCalledTimes(1);
    expect(mocks.process).toHaveBeenCalledTimes(1); expect(mocks.process).toHaveBeenCalledWith(ACCOUNT_ID);
    expect(mocks.queue).not.toHaveBeenCalled(); // activateInvitation owns the transactional queue; real helper is integration-tested separately.
    expect(mocks.fetch).not.toHaveBeenCalled();
  }, 6_000);

  it("real provider GET failure after verification commit preserves active verification and onboarding redirect", async () => {
    const fixture = verificationDb([{ id: 19, userId: ACCOUNT_ID }]);
    mocks.getDb.mockResolvedValueOnce(fixture.db);
    const serviceDb = await useRealFailingProvider();
    const { res, state } = recorder();
    await handler("/verify-email", "get")(request({}, { token: VALID_TOKEN }), res);
    expect(fixture.committed()).toBe(true);
    expect(fixture.values.find(entry => entry.table === users)?.patch).toMatchObject({ isActive: true, emailVerifiedAt: expect.any(Date) });
    expect(serviceDb.transaction).toHaveBeenCalledTimes(2);
    expect(mocks.fetch).toHaveBeenCalledTimes(1); expect(mocks.fetch.mock.calls[0][1]?.method).toBe("GET");
    expect(state).toMatchObject({ status: 302, location: "/mijn/onboarding" });
  }, 6_000);

  it("real provider failure after invitation activation preserves HTTP 201 and the activated account", async () => {
    const db = { syntheticActivationDb: true }; mocks.getDb.mockResolvedValueOnce(db);
    const activated = { id: ACCOUNT_ID, name: "Synthetische Testklant", email: "auth-contact@synthetic.invalid", role: "user" };
    mocks.validate.mockResolvedValue({}); mocks.activate.mockResolvedValue(activated);
    await useRealFailingProvider();
    const { res, state } = recorder();
    await handler("/register", "post")(request({ ...activated, password: "Synthetisch-123!", inviteToken: VALID_TOKEN, ...consent }), res);
    expect(mocks.activate).toHaveBeenCalledTimes(1);
    expect(mocks.fetch).toHaveBeenCalledTimes(1); expect(mocks.fetch.mock.calls[0][1]?.method).toBe("GET");
    expect(state).toMatchObject({ status: 201, body: activated });
  }, 6_000);

  it("successful login retries only existing queued work and never queues/backfills an account", async () => {
    const user = verifiedUser();
    const db = { select: () => selectRows([user]), update: () => ({ set: () => ({ where: async () => [{ affectedRows: 1 }] }) }) };
    mocks.getDb.mockResolvedValueOnce(db);
    const { res, state } = recorder();
    await handler("/login", "post")(request({ email: user.email, password: "Synthetisch-123!" }), res);
    expect(state.status).toBe(200);
    expect(mocks.process).toHaveBeenCalledTimes(1); expect(mocks.process).toHaveBeenCalledWith(ACCOUNT_ID);
    expect(mocks.queue).not.toHaveBeenCalled(); expect(mocks.fetch).not.toHaveBeenCalled();
  }, 6_000);
});
