import { randomBytes, randomUUID, createHash } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/mysql2";
import { and, eq, inArray } from "drizzle-orm";
import type mysql from "mysql2/promise";
import { users, auditLog } from "../drizzle/schema";
import { quickActivateRequests } from "../drizzle/quickActivateSchema";
import { createIsolatedTestPool } from "./test/isolatedDatabaseGuard";
import { QUICK_ACTIVATE_PILOT_ORIGIN, QUICK_ACTIVATE_PILOT_COOKIE, hashPilotIdentity, signQuickActivatePilotTestInvite,
  exchangeQuickActivatePilotInvite, exchangeQuickActivatePilotConfirmation, verifyQuickActivatePilotCookie, authorizeQuickActivatePilotReset } from "./quickActivatePilot";
import { requestQuickActivation, quickActivateRequestSchema, confirmQuickActivation } from "./quickActivateService";
import { REGISTRATION_PRIVACY_VERSION, REGISTRATION_TERMS_VERSION } from "../shared/registrationContract";

// Never inherits DATABASE_URL/provider keys; uses only human-selected, guarded loopback TEST_DATABASE_URL.
const suite = process.env.QUICK_ACTIVATE_DB_TEST === "true" ? describe : describe.skip;
let schemaReady = false;
let pool: mysql.Pool, db: ReturnType<typeof drizzle>, operatorId: number, existingId: number, windowId: string, email: string, existing: string;
const windows: string[] = [], ownUsers: number[] = [];
const prefix = `pilot-${randomUUID()}`;
const jti = "a".repeat(64), otherJti = "b".repeat(64);
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const req = (cookie?: string): any => ({ secure: true, protocol: "https", hostname: "mijncomfortabel.nl",
  headers: { origin: QUICK_ACTIVATE_PILOT_ORIGIN }, query: {}, cookies: cookie ? { [QUICK_ACTIVATE_PILOT_COOKIE]: cookie } : {} });
const resolveSession = async () => null;
const address = { street: "Synthetische Pilotstraat", city: "Teststad", postalCode: "9999 ZZ", houseNumber: "991",
  houseLetter: null, addition: null, bagObjectId: `${prefix}-object`, bagNumberDesignationId: `${prefix}-number`, source: "bag" as const };
function input(requestKey = `${prefix}-${randomUUID()}`, recipient = email) {
  return quickActivateRequestSchema.parse({ requestKey, email: recipient, firstName: "Synthetic", lastName: "Resident", addressToken: "trusted-test-service",
    termsAccepted: true, privacyVersion: REGISTRATION_PRIVACY_VERSION, termsVersion: REGISTRATION_TERMS_VERSION, mode: "self_service" });
}
async function capability(recipient = email, nonce = jti) {
  const invite = await signQuickActivatePilotTestInvite(recipient, nonce);
  const result = await exchangeQuickActivatePilotInvite(db, req(), invite, resolveSession);
  return { ...result, proof: await verifyQuickActivatePilotCookie(req(result.cookie)), invite };
}
const options = (proof: any, sendVerification: any) => ({ actor: null, appOrigin: QUICK_ACTIVATE_PILOT_ORIGIN, pilot: proof, sendVerification });
suite("private pilot actual MySQL row-lock/unique/durable budget (opt-in)", () => {
  beforeAll(async () => {
    expect(process.env.DATABASE_URL).toBeUndefined(); expect(process.env.DRIZZLE_DATABASE_URL).toBeUndefined();
    expect(process.env.RESEND_API_KEY).toBeUndefined();
    pool = createIsolatedTestPool(); db = drizzle(pool);
    const [columns]: any = await pool.query("SHOW COLUMNS FROM quickActivateRequests");
    if (!["pilotLedger", "pilotWindowId", "pilotParticipantHash", "pilotCapabilityHash", "pilotActivationCount", "pilotResetCount"].every(name => columns.some((c: any) => c.Field === name))
      || !["tokenHash", "email", "addressJson", "payloadHash"].every(name => columns.some((c: any) => c.Field === name && c.Null === "YES")))
      throw Error("PILOT_SCHEMA_MIGRATION_REQUIRED_BEFORE_FIXTURES");
    schemaReady = true;
    const inserted = await db.insert(users).values({ name: "Synthetic Pilot Operator", email: `${prefix}-operator@synthetisch.invalid`, role: "comfortabel_employee", isActive: true });
    operatorId = Number(inserted[0].insertId); ownUsers.push(operatorId);
    const resident = await db.insert(users).values({ name: "Synthetic Existing Resident", email: `${prefix}-existing@synthetisch.invalid`, role: "user", isActive: true });
    existingId = Number(resident[0].insertId); ownUsers.push(existingId);
  });
  beforeEach(() => {
    windowId = randomUUID(); windows.push(windowId); email = `${prefix}-${windowId}@synthetisch.invalid`; existing = `${prefix}-existing@synthetisch.invalid`;
    vi.stubEnv("QUICK_ACTIVATE_ENABLED", "true"); vi.stubEnv("QUICK_ACTIVATE_PILOT_AUTHORIZED", "true");
    vi.stubEnv("QUICK_ACTIVATE_PILOT_MAIL_CONTRACT_ACCEPTED", "true"); vi.stubEnv("QUICK_ACTIVATE_PILOT_ADDRESS_CONTRACT_ACCEPTED", "true");
    vi.stubEnv("QUICK_ACTIVATE_PILOT_TEST_SIGNING", "true"); vi.stubEnv("QUICK_ACTIVATE_APP_ORIGIN", QUICK_ACTIVATE_PILOT_ORIGIN);
    vi.stubEnv("QUICK_ACTIVATE_PILOT_SECRET", randomBytes(48).toString("base64url"));
    vi.stubEnv("QUICK_ACTIVATE_PILOT_POLICY", JSON.stringify({ windowId, startsAt: new Date(Date.now()-60_000).toISOString(),
      endsAt: new Date(Date.now()+30*60_000).toISOString(), maxParticipants: 5, operatorId, participants: [
        { emailHash: hashPilotIdentity(email), inviteHash: digest(jti), account: "new" },
        { emailHash: hashPilotIdentity(existing), inviteHash: digest(otherJti), account: "existing", userId: existingId }] }));
  });
  afterEach(() => vi.unstubAllEnvs());
  afterAll(async () => {
    if (!db) return;
    if (!schemaReady) { await pool.end(); return; }
    const ownRequests = await db.select({ id: quickActivateRequests.id }).from(quickActivateRequests).where(inArray(quickActivateRequests.pilotWindowId, windows));
    for (const row of ownRequests) await db.delete(auditLog).where(and(eq(auditLog.entityType, "quickActivateRequest"), eq(auditLog.entityId, row.id)));
    if (windows.length) await db.delete(quickActivateRequests).where(inArray(quickActivateRequests.pilotWindowId, windows));
    for (const id of ownUsers) await db.delete(users).where(eq(users.id, id));
    await pool.end();
  });
  it("same invite concurrent redemption wins once through UNIQUE requestKey, fresh connection refuses replay", async () => {
    const invite = await signQuickActivatePilotTestInvite(email, jti);
    const outcomes = await Promise.allSettled([exchangeQuickActivatePilotInvite(db, req(), invite, resolveSession), exchangeQuickActivatePilotInvite(drizzle(pool), req(), invite, resolveSession)]);
    expect(outcomes.filter(o => o.status === "fulfilled")).toHaveLength(1);
    await expect(exchangeQuickActivatePilotInvite(drizzle(pool), req(), invite, resolveSession)).rejects.toMatchObject({ code: "PILOT_INVITE_REPLAY" });
    const rows = await db.select().from(quickActivateRequests).where(eq(quickActivateRequests.pilotWindowId, windowId));
    expect(rows).toHaveLength(1); expect(rows[0]).toMatchObject({ pilotLedger: true, email: null, tokenHash: null, addressJson: null });
    expect(JSON.stringify(rows)).not.toContain(jti);
  });
  it("two different parallel requests reserve only one activation attempt durably", async () => {
    const { proof } = await capability(); let mails = 0; const send = async () => { mails++; return { success: true }; };
    const outcomes = await Promise.allSettled([requestQuickActivation(db, input(), address, options(proof, send)), requestQuickActivation(drizzle(pool), input(), address, options(proof, send))]);
    expect(outcomes.filter(o => o.status === "fulfilled")).toHaveLength(1); expect(mails).toBe(1);
    await expect(requestQuickActivation(drizzle(pool), input(), address, options(proof, send))).rejects.toMatchObject({ code: "PILOT_ACTIVATION_BUDGET_EXHAUSTED" });
    expect(mails).toBe(1);
    const rows = await db.select().from(quickActivateRequests).where(eq(quickActivateRequests.pilotWindowId, windowId));
    expect(rows.filter(r => !r.pilotLedger)).toHaveLength(1); expect(rows.find(r => r.pilotLedger)?.pilotActivationCount).toBe(1);
  });
  it("same key parallel/idempotent request sends once without token rotation", async () => {
    const { proof } = await capability(); const body = input(); let mails = 0;
    const send = async () => { mails++; return { success: true }; };
    await Promise.all([requestQuickActivation(db, body, address, options(proof, send)), requestQuickActivation(drizzle(pool), body, address, options(proof, send))]);
    const [before] = await db.select().from(quickActivateRequests).where(eq(quickActivateRequests.requestKey, body.requestKey));
    await requestQuickActivation(drizzle(pool), body, address, options(proof, send));
    const [after] = await db.select().from(quickActivateRequests).where(eq(quickActivateRequests.requestKey, body.requestKey));
    expect(mails).toBe(1); expect(after).toEqual(before);
  });
  it("uncertain/failed delivery cannot recover/resend after fresh connection", async () => {
    const { proof } = await capability(); const body = input(); let mails = 0;
    const send = async () => { mails++; throw Error("Synthetic uncertain provider receipt"); };
    await expect(requestQuickActivation(db, body, address, options(proof, send))).rejects.toMatchObject({ code: "EMAIL_UNAVAILABLE" });
    await expect(requestQuickActivation(drizzle(pool), body, address, options(proof, send))).rejects.toMatchObject({ code: "PILOT_ACTIVATION_BUDGET_EXHAUSTED" });
    await expect(requestQuickActivation(drizzle(pool), input(), address, options(proof, send))).rejects.toMatchObject({ code: "PILOT_ACTIVATION_BUDGET_EXHAUSTED" });
    expect(mails).toBe(1);
  });
  it("two parallel resets reserve one; reconnect cannot reset budget and activation budget remains one", async () => {
    const { cookie, proof } = await capability(existing, otherJti);
    const outcomes = await Promise.allSettled([authorizeQuickActivatePilotReset(req(cookie), existing, { db: async () => db, resolveSession }),
      authorizeQuickActivatePilotReset(req(cookie), existing, { db: async () => drizzle(pool), resolveSession })]);
    expect(outcomes.filter(o => o.status === "fulfilled")).toHaveLength(1);
    await expect(authorizeQuickActivatePilotReset(req(cookie), existing, { db: async () => drizzle(pool), resolveSession })).rejects.toMatchObject({ code: "PILOT_RESET_BUDGET_EXHAUSTED" });
    let mails = 0; await requestQuickActivation(db, input(undefined, existing), address, options(proof, async () => { mails++; return { success: true }; })); expect(mails).toBe(1);
    const rows = await db.select().from(quickActivateRequests).where(eq(quickActivateRequests.pilotWindowId, windowId));
    expect(rows.find(r => r.pilotLedger)).toMatchObject({ pilotResetCount: 1, pilotActivationCount: 1 });
  });
  it("separate recipient browser confirmation exchange rotates once durably across two connections", async () => {
    const first = await capability(); let token = "";
    await requestQuickActivation(db, input(), address, options(first.proof, async (mail: any) => { token = mail.verifyUrl.split("#token=")[1]; return { success: true }; }));
    const outcomes = await Promise.allSettled([exchangeQuickActivatePilotConfirmation(db, req(), token, resolveSession),
      exchangeQuickActivatePilotConfirmation(drizzle(pool), req(), token, resolveSession)]);
    expect(outcomes.filter(o => o.status === "fulfilled")).toHaveLength(1);
    const winner: any = outcomes.find(o => o.status === "fulfilled");
    const recipient = await verifyQuickActivatePilotCookie(req(winner.value.cookie));
    expect(recipient.capabilityHash).not.toBe(first.proof.capabilityHash);
    await expect(exchangeQuickActivatePilotConfirmation(drizzle(pool), req(), token, resolveSession)).rejects.toMatchObject({ code: "PILOT_CONFIRMATION_EXCHANGE_REPLAY" });
    await expect(confirmQuickActivation(drizzle(pool), token, { pilot: first.proof })).rejects.toMatchObject({ code: "PILOT_ACCESS_REQUIRED" });
    const unchanged = await exchangeQuickActivatePilotConfirmation(drizzle(pool), req(winner.value.cookie), token, resolveSession);
    expect(unchanged.cookie).toBeNull();
    const rows = await db.select().from(quickActivateRequests).where(eq(quickActivateRequests.pilotWindowId, windowId));
    expect(rows.find(r => r.pilotLedger)).toMatchObject({ pilotActivationCount: 1, pilotResetCount: 0, deliveryStatus: "sent", pilotCapabilityHash: recipient.capabilityHash });
  });
  it("confirmation exchange wrong signed account cannot rotate capability or consume durable marker", async () => {
    const { proof } = await capability(); let token = "";
    await requestQuickActivation(db, input(), address, options(proof, async (mail: any) => { token = mail.verifyUrl.split("#token=")[1]; return { success: true }; }));
    await expect(exchangeQuickActivatePilotConfirmation(drizzle(pool), req(), token, async () => ({ id: existingId, email: existing, role: "user", isActive: true } as any))).rejects.toMatchObject({ code: "PILOT_SESSION_MISMATCH" });
    const rows = await db.select().from(quickActivateRequests).where(eq(quickActivateRequests.pilotWindowId, windowId));
    expect(rows.find(r => r.pilotLedger)).toMatchObject({ pilotCapabilityHash: proof.capabilityHash, deliveryStatus: "failed", pilotActivationCount: 1 });
  });
  it("wrong participant confirmation cannot mutate identity; revoked operator prevents further use", async () => {
    const first = await capability(), second = await capability(existing, otherJti); let token = "";
    await requestQuickActivation(db, input(), address, options(first.proof, async (mail: any) => { token = mail.verifyUrl.split("#token=")[1]; return { success: true }; }));
    await expect(confirmQuickActivation(drizzle(pool), token, { pilot: second.proof })).rejects.toMatchObject({ code: "PILOT_ACCESS_REQUIRED" });
    expect(await db.select({ id: users.id }).from(users).where(eq(users.email, email))).toHaveLength(0);
    await db.update(users).set({ isActive: false }).where(eq(users.id, operatorId));
    try { await expect(confirmQuickActivation(drizzle(pool), token, { pilot: first.proof })).rejects.toMatchObject({ code: "PILOT_OPERATOR_REVOKED" }); }
    finally { await db.update(users).set({ isActive: true }).where(eq(users.id, operatorId)); }
  });
});
