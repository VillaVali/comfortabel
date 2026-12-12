import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName } from "drizzle-orm";
import { FakeDb, type Pred } from "./test/fakeDb";
vi.mock("drizzle-orm", async original => ({ ...await original<typeof import("drizzle-orm")>(),
  eq: (col: any, value: any): Pred => ({ kind: "eq", col: { name: col.name }, value }),
  and: (...parts: Pred[]): Pred => ({ kind: "and", parts }),
  gt: () => ({ kind: "true" }),
}));
let db: FakeDb;
vi.mock("./db", () => ({ getDb: async () => db }));
vi.mock("./email", () => ({ sendEmailVerificationEmail: vi.fn(async () => { throw Error("External mail forbidden in tests"); }) }));
import { users, properties, propertyMembers, consents, auditLog, customers } from "../drizzle/schema";
import { quickActivateRequests } from "../drizzle/quickActivateSchema";
import { createQuickActivateRouter, selectExactQuickActivateAddress, signQuickActivateAddress,
  verifyQuickActivateAddress, type QuickActivateRouterOptions } from "./quickActivate";
import { confirmQuickActivation, hashQuickActivateToken, quickActivateRequestSchema, requestQuickActivation } from "./quickActivateService";
import { createSessionToken } from "./context";
import { canUserAccessProperty } from "./lib/membership";
import { REGISTRATION_PRIVACY_VERSION, REGISTRATION_TERMS_VERSION } from "../shared/registrationContract";
const T = { users: getTableName(users), properties: getTableName(properties), members: getTableName(propertyMembers),
  requests: getTableName(quickActivateRequests), consents: getTableName(consents), audit: getTableName(auditLog), customers: getTableName(customers) };
const address = { street: "Synthetische Teststraat", houseNumber: "1", houseLetter: null, addition: null,
  postalCode: "1234 AB", city: "Teststad", bagObjectId: "SYN-OBJECT-1", bagNumberDesignationId: "SYN-NUMMER-1", source: "bag" as const };
const doc = { postcode: "1234AB", huisnummer: 1, straatnaam: address.street, woonplaatsnaam: address.city,
  adresseerbaarobject_id: address.bagObjectId, nummeraanduiding_id: address.bagNumberDesignationId };
const staff = { id: 10, name: "Medewerker", email: "staff@synthetisch.invalid", role: "comfortabel_employee", isActive: true,
  createdAt: new Date(), updatedAt: new Date(), lastSignedIn: null };
const base = { firstName: "Anna", lastName: "Bewoner", email: "anna@synthetisch.invalid", termsAccepted: true,
  privacyVersion: REGISTRATION_PRIVACY_VERSION, termsVersion: REGISTRATION_TERMS_VERSION,
  followupConsent: false, analyticsConsent: false, requestKey: "synthetic-request-0001", mode: "self_service", addressToken: "unused" };
let rawToken = "";
const send = vi.fn(async ({ verifyUrl }: { verifyUrl: string }) => { rawToken = verifyUrl.split("#token=")[1]; return { success: true }; });
const options = { actor: null, appOrigin: "https://comfortabel.example", sendVerification: send };
async function request(overrides: Record<string, unknown> = {}) {
  return requestQuickActivation(db, quickActivateRequestSchema.parse({ ...base, ...overrides }), address, options);
}
/** Drive the real Express route stack (incl. gate/rate-limit handlers), no network. */
async function dispatch(router: any, method: string, path: string, body: unknown = {}, cookies: Record<string, string> = {}, requestOverrides: Record<string, unknown> = {}) {
  const layer = router.stack.find((entry: any) => entry.route?.path === path && entry.route.methods[method]);
  const result = { status: layer ? 200 : 404, body: null as any, cookies: [] as any[], headers: {} as Record<string, unknown> };
  if (!layer) return result;
  const req = { body, cookies, headers: {}, protocol: "https", ip: "127.0.0.1", socket: { remoteAddress: "127.0.0.1" }, ...requestOverrides };
  const res = { status: (code: number) => { result.status = code; return res; },
    json: (value: any) => { result.body = value; return res; }, setHeader: (name: string, value: unknown) => { result.headers[name] = value; },
    cookie: (name: string, value: string, config: any) => { result.cookies.push({ name, value, config }); return res; } };
  const handlers = layer.route.stack.map((entry: any) => entry.handle);
  const execute = async (index: number): Promise<void> => { if (index >= handlers.length) return; await handlers[index](req, res, () => execute(index + 1)); };
  await execute(0);
  // Express rate-limit next is sync; flush the async downstream handler.
  for (let i = 0; i < 40 && result.body === null; i++) await new Promise(resolve => setTimeout(resolve, 2));
  return result;
}
const router = (extra: QuickActivateRouterOptions = {}) => createQuickActivateRouter({ db, sendVerification: send,
  lookupAddress: async () => [doc], appOrigin: options.appOrigin, ...extra });
beforeEach(() => {
  process.env.QUICK_ACTIVATE_ENABLED = "true";
  delete process.env.QUICK_ACTIVATE_PILOT_AUTHORIZED;
  process.env.ACQUISITION_PREVIEW = "true";
  process.env.QUICK_ACTIVATE_SIGNING_SECRET = "quick-activate-address-secret-32-characters";
  process.env.COMFORTABEL_SESSION_SECRET = "signed-real-session-secret-32-characters";
  db = new FakeDb(); rawToken = ""; send.mockClear();
});

describe("Quick Activate current closed HTTP gate and historical address proofs", () => {
  it("config remains disabled with only the general flag", async () => {
    expect((await dispatch(router(), "get", "/config")).body).toMatchObject({ enabled: false, privatePilot: true, preview: false });
    expect(send).not.toHaveBeenCalled();
  });
  it.each(["/address", "/requests", "/confirm"])("%s rejects before session/database/provider without complete pilot policy", async path => {
    const resolveSession = vi.fn(async () => null), lookupAddress = vi.fn(async () => [doc]);
    const database = vi.fn(async () => db);
    const result = await dispatch(router({ db: database, resolveSession, lookupAddress }), "post", path, { ...base, token: "a".repeat(96) });
    expect(result.status).toBe(503); expect(result.body.code).toBe("QUICK_ACTIVATE_DISABLED");
    expect(resolveSession).not.toHaveBeenCalled(); expect(database).not.toHaveBeenCalled(); expect(lookupAddress).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled(); expect(db.rowsOf(T.requests)).toHaveLength(0);
  });
  it("standalone historical address proof is distinct and rejects tampering", async () => {
    const token = await signQuickActivateAddress(address);
    expect(await verifyQuickActivateAddress(token)).toEqual(address);
    await expect(verifyQuickActivateAddress(token + "tamper")).rejects.toMatchObject({ code: "ADDRESS_TOKEN_INVALID" });
  });
  it("requires exact suffix/postcode and rejects ambiguous matching BAG identities", () => {
    expect(() => selectExactQuickActivateAddress([doc], { postalCode: "1234AB", houseNumber: "1", addition: "A" })).toThrow();
    expect(() => selectExactQuickActivateAddress([doc], { postalCode: "1234AC", houseNumber: "1", addition: "" })).toThrow();
    expect(() => selectExactQuickActivateAddress([doc, { ...doc, nummeraanduiding_id: "other" }], { postalCode: "1234AB", houseNumber: "1", addition: "" })).toThrow();
    expect(selectExactQuickActivateAddress([{ ...doc, huisletter: "A", huisnummertoevoeging: "2" }], { postalCode: "1234AB", houseNumber: "1", addition: "a-2" })).toMatchObject({ houseLetter: "A", addition: "2" });
  });
  it("refuses weak historical address signing secrets", async () => {
    process.env.QUICK_ACTIVATE_SIGNING_SECRET = "short";
    await expect(signQuickActivateAddress(address)).rejects.toMatchObject({ code: "CONFIG_UNAVAILABLE" });
  });
  it("signed staff session and forged body actor cannot reopen incomplete pilot policy", async () => {
    db.rowsOf(T.users).push({ ...staff }); const cookie = await createSessionToken(staff.id);
    const result = await dispatch(router(), "post", "/requests", { ...base, mode: "assisted", residentConsent: true, actor: staff }, { mc_session: cookie });
    expect(result.status).toBe(503); expect(send).not.toHaveBeenCalled(); expect(db.rowsOf(T.requests)).toHaveLength(0);
  });
  it("GET confirm never consumes token and closed POST leaves request unconsumed", async () => {
    await request();
    expect((await dispatch(router(), "get", "/confirm", { token: rawToken })).status).toBe(404);
    expect((await dispatch(router(), "post", "/confirm", { token: rawToken })).status).toBe(503);
    expect(db.rowsOf(T.users)).toHaveLength(0); expect(db.rowsOf(T.requests)[0].confirmedAt).toBeNull();
  });
});

// Non-production direct-service fixtures preserve prior domain behavior; they do not demonstrate an open HTTP/production route.
describe("Quick Activate atomic domain service", () => {
  it("stores SHA256 only, creates no account before email confirmation and keeps followup separate", async () => {
    await request({ email: " Anna@synthetisch.invalid ", followupConsent: true });
    const row = db.rowsOf(T.requests)[0];
    expect(row.tokenHash).toBe(hashQuickActivateToken(rawToken)); expect(JSON.stringify(db.tables)).not.toContain(rawToken);
    expect(row.email).toBe("anna@synthetisch.invalid"); expect(db.rowsOf(T.users)).toHaveLength(0);
    const result = await confirmQuickActivation(db, rawToken);
    expect(result.sessionUserId).toBe(1);
    expect(db.rowsOf(T.users)[0]).toMatchObject({ role: "user", passwordHash: null, loginMethod: "email_link", isActive: true });
    expect(db.rowsOf(T.properties)[0]).toMatchObject({ subscriptionType: "free", status: "wacht_op_validatie", addressSource: "bag" });
    expect(db.rowsOf(T.properties)[0].customerId).toBeUndefined();
    expect(db.rowsOf(T.members)[0]).toMatchObject({ userId: 1, status: "active", role: "owner" });
    expect(db.rowsOf(T.consents).find(row => row.consentType === "quick_activate_followup")?.granted).toBe(true);
    expect(db.rowsOf(T.consents).some(row => row.consentType === "marketing")).toBe(false);
  });
  it("reissues an expired unconsumed mail on the same key without another request", async () => {
    await request(); const previousToken = rawToken;
    db.rowsOf(T.requests)[0].expiresAt = new Date(Date.now() - 1000);
    await request(); expect(send).toHaveBeenCalledTimes(2); expect(db.rowsOf(T.requests)).toHaveLength(1);
    await expect(confirmQuickActivation(db, previousToken)).rejects.toMatchObject({ code: "TOKEN_INVALID" });
    expect((await confirmQuickActivation(db, rawToken)).status).toBe("confirmed");
  });
  it("same key/payload does not resend and a key collision is 409", async () => {
    await request(); await request(); expect(send).toHaveBeenCalledTimes(1); expect(db.rowsOf(T.requests)).toHaveLength(1);
    await expect(request({ firstName: "Bob" })).rejects.toMatchObject({ status: 409 });
  });
  it("mail failure retries same request with a fresh token and no accounts/duplicates", async () => {
    send.mockImplementationOnce(async () => ({ success: false }));
    await expect(request()).rejects.toMatchObject({ code: "EMAIL_UNAVAILABLE" });
    expect(db.rowsOf(T.users)).toHaveLength(0); const firstHash = db.rowsOf(T.requests)[0].tokenHash;
    await request(); expect(db.rowsOf(T.requests)).toHaveLength(1); expect(db.rowsOf(T.requests)[0].tokenHash).not.toBe(firstHash);
    expect(db.rowsOf(T.requests)[0].deliveryStatus).toBe("sent");
  });
  it("confirmation replay is idempotent and does not create another session", async () => {
    await request(); await confirmQuickActivation(db, rawToken);
    expect(await confirmQuickActivation(db, rawToken)).toMatchObject({ status: "confirmed", requiresLogin: true, sessionUserId: null });
    expect(db.rowsOf(T.users)).toHaveLength(1); expect(db.rowsOf(T.properties)).toHaveLength(1); expect(db.rowsOf(T.members)).toHaveLength(1);
  });
  it("rejects expiry, wrong hashes and unsent tokens", async () => {
    await request();
    await expect(confirmQuickActivation(db, "a".repeat(96))).rejects.toMatchObject({ code: "TOKEN_INVALID" });
    db.rowsOf(T.requests)[0].expiresAt = new Date(Date.now() - 1);
    await expect(confirmQuickActivation(db, rawToken)).rejects.toMatchObject({ code: "TOKEN_INVALID" });
    db.rowsOf(T.requests)[0].expiresAt = new Date(Date.now() + 10000); db.rowsOf(T.requests)[0].deliveryStatus = "failed";
    await expect(confirmQuickActivation(db, rawToken)).rejects.toMatchObject({ code: "TOKEN_INVALID" });
  });
  it("existing user/admin account is reused untouched with no issued session", async () => {
    const original = { id: 9, name: "Admin existing", email: base.email, role: "admin", isActive: true, passwordHash: "existing-hash", emailVerifiedAt: new Date(0), loginMethod: "email" };
    db.rowsOf(T.users).push({ ...original }); await request();
    const result = await confirmQuickActivation(db, rawToken);
    expect(result.requiresLogin).toBe(true); expect(result.sessionUserId).toBeNull();
    expect(db.rowsOf(T.users)).toEqual([original]);
  });
  it("existing inactive account fails closed without reactivation or consuming token", async () => {
    db.rowsOf(T.users).push({ id: 9, email: base.email, isActive: false }); await request();
    await expect(confirmQuickActivation(db, rawToken)).rejects.toMatchObject({ code: "ACCOUNT_UNAVAILABLE" });
    expect(db.rowsOf(T.users)[0].isActive).toBe(false); expect(db.rowsOf(T.requests)[0].confirmedAt).toBeNull();
    expect(db.rowsOf(T.properties)).toHaveLength(0);
  });
  it("existing address only gains pending claim: no dossier data and no legacy customer linking", async () => {
    db.rowsOf(T.properties).push({ id: 7, normalizedAddressKey: "1234AB-1", isActive: true, customerId: 4, notes: "PRIVATE" });
    db.rowsOf(T.customers).push({ id: 4, userId: null, email: base.email }); await request();
    const result = await confirmQuickActivation(db, rawToken);
    expect(result.status).toBe("claim_pending"); expect(JSON.stringify(result)).not.toContain("PRIVATE");
    expect(db.rowsOf(T.members)[0]).toMatchObject({ role: "pending_applicant", status: "pending", propertyId: 7 });
    expect(await canUserAccessProperty(db as any, { id: 1, role: "user" }, 7)).toBe(false);
    expect(db.rowsOf(T.customers)[0].userId).toBeNull();
  });
  it("preserves an own active membership and never upgrades revoked membership", async () => {
    db.rowsOf(T.users).push({ id: 9, email: base.email, isActive: true });
    db.rowsOf(T.properties).push({ id: 7, normalizedAddressKey: "1234AB-1", isActive: true });
    const member = { id: 4, propertyId: 7, userId: 9, role: "tenant", status: "active" };
    db.rowsOf(T.members).push({ ...member }); await request();
    expect((await confirmQuickActivation(db, rawToken)).status).toBe("confirmed"); expect(db.rowsOf(T.members)).toEqual([member]);
    db.rowsOf(T.members)[0].status = "revoked";
    await request({ requestKey: "synthetic-request-0002" });
    expect((await confirmQuickActivation(db, rawToken)).status).toBe("claim_pending"); expect(db.rowsOf(T.members)[0].status).toBe("revoked");
  });
  it("inactive addresses remain inactive and all new identity writes roll back", async () => {
    db.rowsOf(T.properties).push({ id: 7, normalizedAddressKey: "1234AB-1", isActive: false }); await request();
    await expect(confirmQuickActivation(db, rawToken)).rejects.toMatchObject({ code: "ADDRESS_UNAVAILABLE" });
    expect(db.rowsOf(T.users)).toHaveLength(0); expect(db.rowsOf(T.consents)).toHaveLength(0);
    expect(db.rowsOf(T.properties)[0].isActive).toBe(false);
  });
  it("preserves legacy owner rights without inserting a blocking pending membership", async () => {
    db.rowsOf(T.users).push({ id: 9, email: base.email, isActive: true });
    db.rowsOf(T.customers).push({ id: 4, email: base.email, userId: 9, isActive: true });
    db.rowsOf(T.properties).push({ id: 7, normalizedAddressKey: "1234AB-1", isActive: true, customerId: 4 });
    await request(); expect((await confirmQuickActivation(db, rawToken)).status).toBe("confirmed");
    expect(db.rowsOf(T.members)).toHaveLength(0);
    expect(await canUserAccessProperty(db as any, { id: 9, role: "user" }, 7)).toBe(true);
  });
  it("recovers an expired pending delivery lease but never resends a fresh pending lease", async () => {
    await request(); const row = db.rowsOf(T.requests)[0]; row.deliveryStatus = "pending";
    await request(); expect(send).toHaveBeenCalledTimes(1);
    row.updatedAt = new Date(Date.now() - 3 * 60 * 1000);
    await request(); expect(send).toHaveBeenCalledTimes(2); expect(db.rowsOf(T.requests)).toHaveLength(1);
  });
  it("caps durable requests per mailbox and validates analytics ids separately", async () => {
    for (let i = 0; i < 5; i++) await request({ requestKey: `synthetic-request-mail-${i}` });
    await expect(request({ requestKey: "synthetic-request-mail-6" })).rejects.toMatchObject({ code: "REQUEST_LIMIT" });
    expect(quickActivateRequestSchema.safeParse({ ...base, analyticsConsent: true, funnelId: "forged" }).success).toBe(false);
  });
  it("critical audit failure rolls back token, account, property and membership", async () => {
    await request(); const insert = db.insert.bind(db);
    vi.spyOn(db, "insert").mockImplementation((table: any) => getTableName(table) === T.audit
      ? { values: () => Promise.reject(Error("audit unavailable")) } as any : insert(table));
    await expect(confirmQuickActivation(db, rawToken)).rejects.toThrow("audit unavailable");
    expect(db.rowsOf(T.users)).toHaveLength(0); expect(db.rowsOf(T.properties)).toHaveLength(0); expect(db.rowsOf(T.members)).toHaveLength(0);
    expect(db.rowsOf(T.requests)[0].confirmedAt).toBeNull();
  });
  it("analytics only follows real mailed/committed events when separately consented", async () => {
    const callback = vi.fn(async () => undefined);
    await requestQuickActivation(db, quickActivateRequestSchema.parse(base), address, { ...options, onAcquisitionEvent: callback });
    await confirmQuickActivation(db, rawToken, { onAcquisitionEvent: callback }); expect(callback).not.toHaveBeenCalled();
    await requestQuickActivation(db, quickActivateRequestSchema.parse({ ...base, requestKey: "synthetic-request-0002", analyticsConsent: true, funnelId: "00000000-0000-4000-8000-000000000001" }), address,
      { ...options, onAcquisitionEvent: callback });
    await confirmQuickActivation(db, rawToken, { onAcquisitionEvent: callback }); await confirmQuickActivation(db, rawToken, { onAcquisitionEvent: callback });
    // Callback attempts replay durable facts; funnel+stage uniqueness belongs
    // to the real acquisition projection (covered by guarded MySQL regressions).
    expect(callback.mock.calls.map(call => (call as any)[0].eventType)).toEqual([
      "registration_submitted", "verification_email_sent",
      "registration_submitted", "verification_email_sent", "activation_confirmed",
      "registration_submitted", "verification_email_sent", "activation_confirmed",
    ]);
  });
});
