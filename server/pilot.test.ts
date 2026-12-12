import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { getTableName } from "drizzle-orm";
import { FakeDb, type Pred } from "./test/fakeDb";
vi.mock("drizzle-orm", async original => ({ ...await original<typeof import("drizzle-orm")>(),
  eq: (col: any, value: any): Pred => ({ kind: "eq", col: { name: col.name }, value }),
  and: (...parts: Pred[]): Pred => ({ kind: "and", parts }), gt: () => ({ kind: "true" }) }));
vi.mock("./db", () => ({ getDb: vi.fn(async () => { throw Error("DB access forbidden"); }) }));
vi.mock("./email", () => ({ sendEmailVerificationEmail: vi.fn(async () => { throw Error("Provider forbidden"); }) }));
import { quickActivateRequests } from "../drizzle/quickActivateSchema";
import { users } from "../drizzle/schema";
import { QUICK_ACTIVATE_PILOT_COOKIE, QUICK_ACTIVATE_PILOT_ORIGIN, readQuickActivatePilotPolicy, hashPilotIdentity,
  signQuickActivatePilotTestInvite, exchangeQuickActivatePilotInvite, verifyQuickActivatePilotCookie,
  authorizeQuickActivatePilotReset } from "./quickActivatePilot";
import { createQuickActivateRouter, signQuickActivateAddress } from "./quickActivate";
import { requestQuickActivation, quickActivateRequestSchema, confirmQuickActivation } from "./quickActivateService";
import { REGISTRATION_PRIVACY_VERSION, REGISTRATION_TERMS_VERSION } from "../shared/registrationContract";

const T = getTableName(quickActivateRequests), U = getTableName(users);
const email = "new@synthetisch.invalid", existing = "existing@synthetisch.invalid";
const inviteJti = "a".repeat(64), existingJti = "b".repeat(64);
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
let policy: any, db: DurableFixture;
const operator = { id: 10, email: "operator@synthetisch.invalid", role: "comfortabel_employee", isActive: true };
const address = { street: "Synthetische Teststraat", houseNumber: "1", houseLetter: null, addition: null,
  postalCode: "1234 AB", city: "Teststad", bagObjectId: "TEST-OBJECT", bagNumberDesignationId: "TEST-NUMMER", source: "bag" as const };
const input = (extra = {}) => quickActivateRequestSchema.parse({ firstName: "Test", lastName: "Bewoner", email,
  addressToken: "trusted-service-fixture", termsAccepted: true, privacyVersion: REGISTRATION_PRIVACY_VERSION,
  termsVersion: REGISTRATION_TERMS_VERSION, mode: "self_service", requestKey: "pilot-test-request-001", ...extra });
/** Model a durable shared backing store and transactional row-lock adapter. This is NOT MySQL concurrency evidence. */
class DurableFixture extends FakeDb {
  tail: Promise<any> = Promise.resolve();
  async transaction<T>(callback: (tx: this) => Promise<T>): Promise<T> {
    const run = this.tail.then(() => super.transaction(callback)); this.tail = run.catch(() => undefined); return run;
  }
  select(projection?: any): any {
    const builder = super.select(projection);
    return { from: (table: any) => { const q: any = builder.from(table); q.for = () => q; return q; } };
  }
}
function req(cookie?: string, overrides = {}): any { return { protocol: "https", secure: true, hostname: "mijncomfortabel.nl",
  headers: { origin: QUICK_ACTIVATE_PILOT_ORIGIN }, query: {}, cookies: cookie ? { [QUICK_ACTIVATE_PILOT_COOKIE]: cookie } : {}, ...overrides }; }
const resolver = async () => null;
async function capability(recipient = email, jti = inviteJti) {
  const invite = await signQuickActivatePilotTestInvite(recipient, jti);
  const result = await exchangeQuickActivatePilotInvite(db, req(), invite, resolver);
  return { cookie: result.cookie, proof: await verifyQuickActivatePilotCookie(req(result.cookie)), invite };
}
async function dispatch(router: any, path: string, body: any, cookie?: string, overrides = {}, method = "post") {
  const layer = router.stack.find((entry: any) => entry.route?.path === path && entry.route.methods[method]);
  const result = { status: layer ? 200 : 404, body: null as any, cookies: [] as any[], headers: {} as any };
  if (!layer) return result;
  const request = { ...req(cookie), method: method.toUpperCase(), body, ip: "127.0.0.1", socket: { remoteAddress: "127.0.0.1" }, ...overrides };
  const res: any = { status: (n: number) => { result.status = n; return res; }, json: (v: any) => { result.body = v; return res; },
    setHeader: (k: string, v: string) => { result.headers[k] = v; }, cookie: (name: string, value: string, config: any) => result.cookies.push({ name, value, config }) };
  const stack = layer.route.stack.map((entry: any) => entry.handle);
  const run = async (i: number): Promise<void> => { if (i < stack.length) await stack[i](request, res, () => run(i + 1)); };
  await run(0);
  for (let i = 0; i < 80 && result.body === null; i++) await new Promise(resolve => setTimeout(resolve, 2));
  return result;
}
beforeEach(() => {
  vi.stubEnv("NODE_ENV", "test"); vi.stubEnv("TEST_ISOLATED", "true"); vi.stubEnv("QUICK_ACTIVATE_PILOT_TEST_SIGNING", "true");
  vi.stubEnv("QUICK_ACTIVATE_ENABLED", "true"); vi.stubEnv("QUICK_ACTIVATE_PILOT_AUTHORIZED", "true");
  vi.stubEnv("QUICK_ACTIVATE_PILOT_MAIL_CONTRACT_ACCEPTED", "true"); vi.stubEnv("QUICK_ACTIVATE_PILOT_ADDRESS_CONTRACT_ACCEPTED", "true");
  vi.stubEnv("QUICK_ACTIVATE_APP_ORIGIN", QUICK_ACTIVATE_PILOT_ORIGIN); vi.stubEnv("QUICK_ACTIVATE_PILOT_SECRET", "synthetic_test_only_secret_not_a_credential_1234567890");
  vi.stubEnv("QUICK_ACTIVATE_SIGNING_SECRET", "synthetic_test_only_address_secret_1234567890");
  vi.stubEnv("COMFORTABEL_SESSION_SECRET", "synthetic_test_only_session_secret_1234567890");
  policy = { windowId: "synthetic-window", startsAt: new Date(Date.now() - 60_000).toISOString(), endsAt: new Date(Date.now() + 30 * 60_000).toISOString(),
    maxParticipants: 5, operatorId: 10, participants: [{ emailHash: hashPilotIdentity(email), inviteHash: digest(inviteJti), account: "new" },
      { emailHash: hashPilotIdentity(existing), inviteHash: digest(existingJti), account: "existing", userId: 20 }] };
  vi.stubEnv("QUICK_ACTIVATE_PILOT_POLICY", JSON.stringify(policy));
  db = new DurableFixture({ [U]: [{ ...operator }, { id: 20, email: existing, role: "user", isActive: true }] });
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });
const setPolicy = () => vi.stubEnv("QUICK_ACTIVATE_PILOT_POLICY", JSON.stringify(policy));
describe("private pilot fail-closed policy and transport", () => {
  it("general flags alone never enable production", () => { vi.stubEnv("NODE_ENV", "production"); vi.stubEnv("QUICK_ACTIVATE_PILOT_AUTHORIZED", ""); expect(() => readQuickActivatePilotPolicy()).toThrow(); });
  it.each(["QUICK_ACTIVATE_ENABLED", "QUICK_ACTIVATE_PILOT_AUTHORIZED", "QUICK_ACTIVATE_PILOT_MAIL_CONTRACT_ACCEPTED", "QUICK_ACTIVATE_PILOT_ADDRESS_CONTRACT_ACCEPTED", "QUICK_ACTIVATE_PILOT_SECRET", "QUICK_ACTIVATE_APP_ORIGIN"])("requires %s", flag => { vi.stubEnv(flag, ""); expect(() => readQuickActivatePilotPolicy()).toThrow(); });
  it.each(["expired", "future", "oversized", "malformed", "duplicate", "wrong-account", "operator-account", "too-many"])("rejects %s policy", kind => {
    if (kind === "expired") { policy.startsAt = new Date(Date.now() - 30_000).toISOString(); policy.endsAt = new Date(Date.now() - 1000).toISOString(); }
    if (kind === "future") { policy.startsAt = new Date(Date.now() + 1000).toISOString(); }
    if (kind === "oversized") policy.endsAt = new Date(Date.now() + 61 * 60_000).toISOString();
    if (kind === "malformed") policy.startsAt = "not-date";
    if (kind === "duplicate") policy.participants[1].emailHash = policy.participants[0].emailHash;
    if (kind === "wrong-account") policy.participants[1].account = "new";
    if (kind === "operator-account") policy.participants[1].userId = 10;
    if (kind === "too-many") policy.maxParticipants = 6;
    setPolicy(); expect(() => readQuickActivatePilotPolicy()).toThrow();
  });
  it("test signer is explicit opt-in and unusable in production", async () => { vi.stubEnv("QUICK_ACTIVATE_PILOT_TEST_SIGNING", ""); await expect(signQuickActivatePilotTestInvite(email, inviteJti)).rejects.toThrow(); vi.stubEnv("QUICK_ACTIVATE_PILOT_TEST_SIGNING", "true"); vi.stubEnv("NODE_ENV", "production"); await expect(signQuickActivatePilotTestInvite(email, inviteJti)).rejects.toThrow(); });
  it.each([{ protocol: "http", secure: false }, { hostname: "evil.example" }, { headers: { origin: "https://evil.example" } }, { query: { token: "secret" } }])("rejects insecure/wrong-host/cross-origin/query transport before database", async overrides => {
    const database = vi.fn(async () => db); await expect(exchangeQuickActivatePilotInvite(database, req(undefined, overrides), "malformed", resolver)).rejects.toThrow(); expect(database).not.toHaveBeenCalled();
  });
  it.each(["tampered", "wrong-recipient", "expired", "future", "wrong-jti"])("rejects %s invite before database and session", async kind => {
    const overrides: any = {};
    if (kind === "wrong-recipient") overrides.emailHash = hashPilotIdentity("other@synthetisch.invalid");
    if (kind === "expired") { overrides.iat = Math.floor(Date.now()/1000)-100; overrides.nbf=overrides.iat; overrides.exp=overrides.iat+20; }
    if (kind === "future") overrides.iat = Math.floor(Date.now()/1000)+100;
    if (kind === "wrong-jti") overrides.jti = "c".repeat(64);
    let invite = await signQuickActivatePilotTestInvite(email, inviteJti, overrides); if (kind === "tampered") invite += "X";
    const database = vi.fn(async () => db), session = vi.fn(resolver);
    await expect(exchangeQuickActivatePilotInvite(database, req(), invite, session)).rejects.toThrow(); expect(database).not.toHaveBeenCalled(); expect(session).not.toHaveBeenCalled();
  });
});
describe("private pilot route and durable reservations", () => {
  it("missing participant proof blocks address, request and confirm before lookup/session/db/mail", async () => {
    const database = vi.fn(async () => db), lookup = vi.fn(async () => []), session = vi.fn(resolver), send = vi.fn(async () => ({ success: true }));
    const router = createQuickActivateRouter({ db: database, lookupAddress: lookup, resolveSession: session, sendVerification: send });
    for (const path of ["/address", "/requests", "/confirm"]) expect((await dispatch(router, path, {})).status).toBe(403);
    for (const spy of [database, lookup, session, send]) expect(spy).not.toHaveBeenCalled();
  });
  it("exchange sets only HttpOnly Secure strict cookie and durably rejects replay after fresh router", async () => {
    const invite = await signQuickActivatePilotTestInvite(email, inviteJti);
    const router = () => createQuickActivateRouter({ db, resolveSession: resolver });
    const first = await dispatch(router(), "/pilot/exchange", { invite });
    expect(first.status).toBe(200); expect(first.body).toEqual({ status: "authorized" }); expect(first.cookies[0]).toMatchObject({ name: QUICK_ACTIVATE_PILOT_COOKIE, config: { httpOnly: true, secure: true, sameSite: "strict", path: "/api" } });
    expect((await dispatch(router(), "/pilot/exchange", { invite })).status).toBe(409);
    expect(JSON.stringify(db.tables)).not.toContain(inviteJti); expect(JSON.stringify(first.body)).not.toContain(invite);
  });
  it("wrong email blocks before database, staff resolver and provider", async () => {
    const { cookie } = await capability(); const database = vi.fn(async () => db), session = vi.fn(resolver), send = vi.fn(async () => ({ success: true }));
    const router = createQuickActivateRouter({ db: database, resolveSession: session, sendVerification: send });
    expect((await dispatch(router, "/requests", input({ email: existing }), cookie)).status).toBe(403);
    expect(database).not.toHaveBeenCalled(); expect(session).not.toHaveBeenCalled(); expect(send).not.toHaveBeenCalled();
  });
  it.each([20, 99])("wrong identity session %s cannot use new recipient proof", async id => {
    const { cookie } = await capability(); const router = createQuickActivateRouter({ db, resolveSession: async () => ({ id, email: existing, role: "user", isActive: true } as any) });
    expect((await dispatch(router, "/address", {}, cookie)).status).toBe(403);
  });
  it("staff access is independent of participant identity and never body-established", async () => {
    const invite = await signQuickActivatePilotTestInvite(email, inviteJti);
    await expect(exchangeQuickActivatePilotInvite(db, req(), invite, async () => ({ ...operator, id: 99 } as any))).rejects.toMatchObject({ code: "PILOT_SESSION_MISMATCH" });
    const exchanged = await exchangeQuickActivatePilotInvite(db, req(), invite, async () => operator as any);
    const router = createQuickActivateRouter({ db, resolveSession: async () => operator as any });
    expect((await dispatch(router, "/requests", { ...input(), mode: "assisted", actor: operator, residentConsent: true }, exchanged.cookie)).status).toBe(400);
  });
  it("revoked operator and changed controls invalidate an already redeemed cookie", async () => {
    const { cookie } = await capability(); db.rowsOf(U)[0].isActive = false;
    expect((await dispatch(createQuickActivateRouter({ db, resolveSession: resolver }), "/address", {}, cookie)).status).toBe(403);
    db.rowsOf(U)[0].isActive = true; vi.stubEnv("QUICK_ACTIVATE_PILOT_REVOKED", "true"); await expect(verifyQuickActivatePilotCookie(req(cookie))).rejects.toThrow();
  });
  it("different recipient/window address token cannot authenticate the participant", async () => {
    const { cookie } = await capability(); const other = await capability(existing, existingJti);
    const token = await signQuickActivateAddress(address, other.proof);
    const send = vi.fn(async () => ({ success: true }));
    const result = await dispatch(createQuickActivateRouter({ db, resolveSession: resolver, sendVerification: send }), "/requests", { ...input(), addressToken: token }, cookie);
    expect(result.status).toBe(403); expect(send).not.toHaveBeenCalled();
  });
  it("two different concurrent request keys send only one activation, preserved after router/map reset", async () => {
    const { proof } = await capability(); const send = vi.fn(async () => ({ success: true })); const options = { actor: null, appOrigin: QUICK_ACTIVATE_PILOT_ORIGIN, sendVerification: send, pilot: proof };
    const results = await Promise.allSettled([requestQuickActivation(db, input(), address, options), requestQuickActivation(db, input({ requestKey: "pilot-test-request-002" }), address, options)]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1); expect(send).toHaveBeenCalledTimes(1);
    createQuickActivateRouter({ db, resolveSession: resolver });
    await expect(requestQuickActivation(db, input({ requestKey: "pilot-test-request-003" }), address, options)).rejects.toMatchObject({ code: "PILOT_ACTIVATION_BUDGET_EXHAUSTED" });
    expect(db.rowsOf(T).find(r => r.pilotLedger)?.pilotActivationCount).toBe(1);
  });
  it("same key concurrent/idempotent replay never resends", async () => {
    const { proof } = await capability(); const send = vi.fn(async () => ({ success: true })); const options = { actor: null, appOrigin: QUICK_ACTIVATE_PILOT_ORIGIN, sendVerification: send, pilot: proof };
    await Promise.all([requestQuickActivation(db, input(), address, options), requestQuickActivation(db, input(), address, options)]); expect(send).toHaveBeenCalledTimes(1);
  });
  it.each(["failed", "throw", "pending-expired", "mail-expired"])("%s mail attempt never refunds budget/resends", async kind => {
    const { proof } = await capability(); const send = vi.fn(async () => { if (kind === "throw") throw Error("Unknown provider result"); return { success: kind !== "failed" }; });
    const options = { actor: null, appOrigin: QUICK_ACTIVATE_PILOT_ORIGIN, sendVerification: send, pilot: proof };
    await requestQuickActivation(db, input(), address, options).catch(() => undefined);
    const row = db.rowsOf(T).find(r => !r.pilotLedger)!;
    if (kind === "pending-expired") { row.deliveryStatus = "pending"; row.updatedAt = new Date(Date.now() - 180_000); }
    if (kind === "mail-expired") row.expiresAt = new Date(Date.now()-1000);
    await requestQuickActivation(db, input(), address, options).catch(() => undefined); expect(send).toHaveBeenCalledTimes(1);
    expect(db.rowsOf(T).find(r => r.pilotLedger)?.pilotActivationCount).toBe(1);
  });
  it("confirmation binds original recipient, not operator cookie", async () => {
    const first = await capability(), other = await capability(existing, existingJti); let token = "";
    await requestQuickActivation(db, input(), address, { actor: null, appOrigin: QUICK_ACTIVATE_PILOT_ORIGIN, pilot: first.proof, sendVerification: async mail => { token = mail.verifyUrl.split("#token=")[1]; return { success: true }; } });
    await expect(confirmQuickActivation(db, token, { pilot: other.proof })).rejects.toThrow();
    expect(db.rowsOf(U)).toHaveLength(2); expect((await confirmQuickActivation(db, token, { pilot: first.proof })).sessionUserId).not.toBe(10);
    expect((await confirmQuickActivation(db, token, { pilot: first.proof })).sessionUserId).toBeNull();
  });
  it("two parallel reset attempts share durable 1-reset counter, activation remains separate", async () => {
    const { cookie, proof } = await capability(existing, existingJti); const opts = { db: async () => db, resolveSession: resolver };
    const outcomes = await Promise.allSettled([authorizeQuickActivatePilotReset(req(cookie), existing, opts), authorizeQuickActivatePilotReset(req(cookie), existing, opts)]);
    expect(outcomes.filter(r => r.status === "fulfilled")).toHaveLength(1);
    await expect(authorizeQuickActivatePilotReset(req(cookie), existing, opts)).rejects.toMatchObject({ code: "PILOT_RESET_BUDGET_EXHAUSTED" });
    const send = vi.fn(async () => ({ success: true })); await requestQuickActivation(db, input({ email: existing }), address, { actor: null, appOrigin: QUICK_ACTIVATE_PILOT_ORIGIN, pilot: proof, sendVerification: send }); expect(send).toHaveBeenCalledTimes(1);
  });
  it("new resident reset is bound to its confirmed created account, not an out-of-band same-email account", async () => {
    const { cookie, proof } = await capability(); const opts = { db: async () => db, resolveSession: resolver };
    db.rowsOf(U).push({ id: 90, email, role: "user", isActive: true });
    await expect(authorizeQuickActivatePilotReset(req(cookie), email, opts)).rejects.toMatchObject({ code: "PILOT_ACCOUNT_MISMATCH" });
    db.rowsOf(U).pop(); let token = "";
    await requestQuickActivation(db, input(), address, { actor: null, appOrigin: QUICK_ACTIVATE_PILOT_ORIGIN, pilot: proof,
      sendVerification: async mail => { token = mail.verifyUrl.split("#token=")[1]; return { success: true }; } });
    await confirmQuickActivation(db, token, { pilot: proof });
    expect(await authorizeQuickActivatePilotReset(req(cookie), email, opts)).toBe(true);
    await expect(authorizeQuickActivatePilotReset(req(cookie), email, opts)).rejects.toMatchObject({ code: "PILOT_RESET_BUDGET_EXHAUSTED" });
  });
  it("reset helper leaves other platform users untouched and blocks pilot email before DB without proof", async () => {
    const database = vi.fn(async () => db); expect(await authorizeQuickActivatePilotReset(req(), "other@synthetisch.invalid", { db: database })).toBe(false);
    await expect(authorizeQuickActivatePilotReset(req(), existing, { db: database })).rejects.toThrow(); expect(database).not.toHaveBeenCalled();
  });
  it("valid assisted HTTP request/confirmation preserves operator session and resident identity", async () => {
    const { cookie, proof } = await capability(); let token = "";
    const send = vi.fn(async (mail: any) => { token = mail.verifyUrl.split("#token=")[1]; return { success: true }; });
    const router = createQuickActivateRouter({ db, resolveSession: async () => operator as any, sendVerification: send });
    const body = { ...input(), mode: "assisted", residentConsent: true, addressToken: await signQuickActivateAddress(address, proof) };
    const requested = await dispatch(router, "/requests", body, cookie);
    expect(requested.status).toBe(202); expect(send).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(requested.body)).not.toContain(token);
    const confirmation = await dispatch(router, "/confirm", { token }, cookie);
    expect(confirmation.status).toBe(200); expect(confirmation.body).toMatchObject({ status: "confirmed", requiresLogin: true, nextPath: "/login" });
    expect(confirmation.cookies).toHaveLength(0); expect(db.rowsOf(U)[0]).toEqual(operator);
    expect(db.rowsOf(T).find(r => !r.pilotLedger)?.initiatedByUserId).toBe(10);
  });
  it("valid resident new-account HTTP confirmation issues only its own signed session", async () => {
    const { cookie, proof } = await capability(); let token = "";
    const router = createQuickActivateRouter({ db, resolveSession: resolver, sendVerification: async mail => { token = mail.verifyUrl.split("#token=")[1]; return { success: true }; } });
    expect((await dispatch(router, "/requests", { ...input(), addressToken: await signQuickActivateAddress(address, proof) }, cookie)).status).toBe(202);
    const first = await dispatch(router, "/confirm", { token }, cookie);
    expect(first.status).toBe(200); expect(first.body).toMatchObject({ requiresLogin: false, nextPath: "/mijn" });
    expect(first.cookies).toHaveLength(1); expect(first.cookies[0]).toMatchObject({ name: "mc_session", config: { httpOnly: true, secure: true } });
    expect((await dispatch(router, "/confirm", { token }, cookie)).cookies).toHaveLength(0);
  });
  it("actual sent mail bootstraps separate resident browser, rotates staff capability and confirms normally", async () => {
    const { cookie, proof } = await capability(); let token = "";
    const router = createQuickActivateRouter({ db, resolveSession: resolver, sendVerification: async mail => { token = mail.verifyUrl.split("#token=")[1]; return { success: true }; } });
    await requestQuickActivation(db, input(), address, { actor: null, appOrigin: QUICK_ACTIVATE_PILOT_ORIGIN, pilot: proof,
      sendVerification: async mail => { token = mail.verifyUrl.split("#token=")[1]; return { success: true }; } });
    const exchanged = await dispatch(router, "/pilot/confirmation-exchange", { token });
    expect(exchanged.status).toBe(200); expect(exchanged.body).toEqual({ status: "authorized" });
    expect(exchanged.cookies[0]).toMatchObject({ name: QUICK_ACTIVATE_PILOT_COOKIE, config: { httpOnly: true, secure: true, sameSite: "strict" } });
    const residentCookie = exchanged.cookies[0].value;
    expect((await dispatch(router, "/confirm", { token }, cookie)).status).toBe(403);
    expect((await dispatch(router, "/pilot/confirmation-exchange", { token })).status).toBe(409);
    const first = await dispatch(router, "/confirm", { token }, residentCookie);
    expect(first.status).toBe(200); expect(first.body.requiresLogin).toBe(false);
    expect((await dispatch(router, "/pilot/confirmation-exchange", { token })).status).toBe(403);
  });
  it("current matching capability can confirmation-exchange without rotation or budget change", async () => {
    const { cookie, proof } = await capability(); let token = "";
    await requestQuickActivation(db, input(), address, { actor: null, appOrigin: QUICK_ACTIVATE_PILOT_ORIGIN, pilot: proof,
      sendVerification: async mail => { token = mail.verifyUrl.split("#token=")[1]; return { success: true }; } });
    const result = await dispatch(createQuickActivateRouter({ db, resolveSession: resolver }), "/pilot/confirmation-exchange", { token }, cookie);
    expect(result.status).toBe(200); expect(result.cookies).toHaveLength(0);
    expect(db.rowsOf(T).find(r => r.pilotLedger)?.pilotActivationCount).toBe(1);
  });
  it.each(["wrong-token", "unsent", "expired", "wrong-window", "nonparticipant", "wrong-session", "operator-revoked"])("confirmation bootstrap rejects %s without identity/cookie mutation", async kind => {
    const { proof } = await capability(); let token = "";
    await requestQuickActivation(db, input(), address, { actor: null, appOrigin: QUICK_ACTIVATE_PILOT_ORIGIN, pilot: proof,
      sendVerification: async mail => { token = mail.verifyUrl.split("#token=")[1]; return { success: true }; } });
    const row = db.rowsOf(T).find(r => !r.pilotLedger)!;
    if (kind === "wrong-token") token = "f".repeat(96);
    if (kind === "unsent") row.deliveryStatus = "pending";
    if (kind === "expired") row.expiresAt = new Date(Date.now()-1000);
    if (kind === "wrong-window") row.pilotWindowId = "other-window";
    if (kind === "nonparticipant") row.email = "outsider@synthetisch.invalid";
    if (kind === "operator-revoked") db.rowsOf(U)[0].isActive = false;
    const before = db.rowsOf(T).find(r => r.pilotLedger)!.pilotCapabilityHash;
    const router = createQuickActivateRouter({ db, resolveSession: kind === "wrong-session" ? async () => ({ id: 20, email: existing, role: "user", isActive: true } as any) : resolver });
    const result = await dispatch(router, "/pilot/confirmation-exchange", { token });
    expect(result.status).toBe(403); expect(result.cookies).toHaveLength(0); expect(db.rowsOf(U)).toHaveLength(2);
    expect(db.rowsOf(T).find(r => r.pilotLedger)!.pilotCapabilityHash).toBe(before);
  });
  it("config is enabled only with a durable redeemed matching cookie", async () => {
    const { cookie } = await capability(); const router = createQuickActivateRouter({ db, resolveSession: resolver });
    expect((await dispatch(router, "/config", {}, undefined, { headers: {} }, "get")).body.enabled).toBe(false);
    expect((await dispatch(router, "/config", {}, cookie, { headers: {} }, "get")).body).toMatchObject({ enabled: true, preview: false, privatePilot: true });
    db.rowsOf(T).find(r => r.pilotLedger)!.pilotCapabilityHash = "f".repeat(64);
    expect((await dispatch(router, "/config", {}, cookie, { headers: {} }, "get")).body.enabled).toBe(false);
  });
  it("invite cannot be used as cookie and expired window invalidates redeemed capability", async () => {
    const { cookie, invite } = await capability();
    await expect(verifyQuickActivatePilotCookie(req(invite))).rejects.toThrow();
    const now = Date.now(); vi.spyOn(Date, "now").mockReturnValue(now + 60 * 60_000);
    await expect(verifyQuickActivatePilotCookie(req(cookie))).rejects.toThrow();
  });
  it("different new window cannot revive old cookie or durable budget", async () => {
    const { cookie } = await capability(); policy.windowId = "other-window"; setPolicy();
    await expect(verifyQuickActivatePilotCookie(req(cookie))).rejects.toThrow();
  });
  it("recipient can correct address under existing IP cap without durable lookup lockout", async () => {
    const { cookie } = await capability(); const lookup = vi.fn(async () => [{ postcode: "1234AB", huisnummer: 1,
      straatnaam: address.street, woonplaatsnaam: address.city, adresseerbaarobject_id: address.bagObjectId, nummeraanduiding_id: address.bagNumberDesignationId }]);
    const router = createQuickActivateRouter({ db, resolveSession: resolver, lookupAddress: lookup });
    expect((await dispatch(router, "/address", { postalCode: "1234AB", houseNumber: "1" }, cookie)).status).toBe(200);
    expect((await dispatch(router, "/address", { postalCode: "1234AB", houseNumber: "1" }, cookie)).status).toBe(200);
    expect(lookup).toHaveBeenCalledTimes(2); expect(db.rowsOf(T).find(r => r.pilotLedger)?.pilotInviteHash).toBe(digest(inviteJti));
  });
  it("missing real row-lock adapter is fail closed", async () => {
    const plain = new FakeDb({ [U]: [{ ...operator }] }); const invite = await signQuickActivatePilotTestInvite(email, inviteJti);
    await expect(exchangeQuickActivatePilotInvite(plain, req(), invite, resolver)).rejects.toMatchObject({ code: "PILOT_DURABLE_STORE_REQUIRED" });
  });
});
