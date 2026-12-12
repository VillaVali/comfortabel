import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("drizzle-orm", async original => {
  const actual: any = await original();
  const pred = (kind: string, op: any) => (col: any, value: any) => Object.assign(op(col, value), { kind, col, value });
  return { ...actual, eq: pred("eq", actual.eq), gt: pred("gt", actual.gt), lte: pred("lte", actual.lte),
    inArray: (col: any, values: any[]) => Object.assign(actual.inArray(col, values), { kind: "in", col, values }),
    and: (...parts: any[]) => Object.assign(actual.and(...parts), { kind: "and", parts }),
    asc: (col: any) => Object.assign(actual.asc(col), { col, dir: "asc" }),
    desc: (col: any) => Object.assign(actual.desc(col), { col, dir: "desc" }) };
});
import { drizzle } from "drizzle-orm/mysql-proxy";
import { SignJWT } from "jose";
import { createHash } from "node:crypto";
import { FakeDb, type Row } from "./test/fakeDb";
import { RetentionTestDb } from "./test/quickRetentionDb";
import {
  runQuickActivateRetentionBatch, runScheduledQuickActivateRetentionBatch, withdrawQuickActivation, eraseQuickActivatePrivateForSubject,
  verifyQuickActivatePrivateAbsentForSubject, authorizeQuickActivateSubjectFromResolvedSession,
  authorizeQuickActivateRequestToken, authorizeQuickActivateHoldAdminFromResolvedSession,
  setQuickActivateRetentionHold, authenticateQuickActivateRetentionCallback, QUICK_ACTIVATE_RETENTION_POLICY,
} from "./quickActivateRetention";
import { createQuickActivateRetentionCallbackHandler, createQuickActivateWithdrawalHandler } from "./quickActivateRetentionHttp";

const NOW = new Date("2026-12-12T12:00:00Z");
const options = { taskUid: "synthetic-task", execution: "synthetic" as const, now: NOW };
const token = "c".repeat(96);
const tokenAuth = () => authorizeQuickActivateRequestToken(token);
const subjectAuth = (id = 101) => authorizeQuickActivateSubjectFromResolvedSession({ id, isActive: true });
const adminAuth = () => authorizeQuickActivateHoldAdminFromResolvedSession({ id: 201, isActive: true, role: "admin" });
function request(overrides: Row = {}): Row {
  return { id: 1, requestKey: "synthetic-unique-request", pilotLedger: false, pilotParticipantHash: null, pilotInviteHash: null, pilotCapabilityHash: null, pilotRequestKey: null, payloadHash: "a".repeat(64),
    tokenHash: tokenAuth().kind === "request_token" ? (tokenAuth() as any).tokenHash : null,
    email: "synthetic@synthetisch.invalid", firstName: "Synthetic", lastName: "Resident",
    addressJson: JSON.stringify({ source: "synthetic", street: "Synthetic" }), normalizedAddressKey: "0000XX-1",
    privacyVersion: "v1.7", termsVersion: "v1.3", termsAcceptedAt: new Date("2026-09-01T00:00:00Z"),
    followupConsent: true, analyticsConsent: true, campaignId: "organic", funnelId: "synthetic-funnel", pageSlug: "free-passport",
    mode: "self_service", initiatedByUserId: null, residentConsentAt: null, status: "requested", deliveryStatus: "sent",
    sentAt: new Date("2026-09-01T00:00:00Z"), expiresAt: new Date("2026-09-02T00:00:00Z"), confirmedAt: null,
    userId: null, propertyId: null, createdNewUser: false, createdAt: new Date("2026-09-01T00:00:00Z"), updatedAt: NOW, ...overrides };
}
function event(overrides: Row = {}): Row {
  return { id: 1, eventId: "synthetic-event", funnelId: "synthetic-funnel", event: "registration_submitted",
    pageSlug: "free-passport", campaignId: "organic", staffId: null, createdAt: new Date("2026-09-01T00:00:00Z"), ...overrides };
}
function fixture(requests: Row[] = [request()], events: Row[] = [event()]) {
  return new RetentionTestDb({ quickActivateRequests: requests, acquisitionEvents: events, auditLog: [],
    users: [{ id: 101, name: "Synthetic" }], properties: [{ id: 301 }], propertyMembers: [{ id: 401, userId: 101 }],
    subscriptions: [{ id: 501 }], paymentTransactions: [{ id: 601 }], legalAcceptances: [{ id: 701 }] });
}
beforeEach(() => {
  if (process.env.NODE_ENV !== "test" || process.env.TEST_ISOLATED !== "true" || process.env.DATABASE_URL ||
      process.env.TEST_DATABASE_URL || process.env.DRIZZLE_DATABASE_URL || process.env.RESEND_API_KEY) throw Error("env-i non-DB test required");
  delete process.env.QUICK_ACTIVATE_RETENTION_ENABLED; delete process.env.QUICK_ACTIVATE_RETENTION_APPROVED_POLICY;
});

describe("Quick Activate bounded retention and private scrub", () => {
  it("PROPOSED defaults to disabled without even selecting or opening a transaction", async () => {
    const db = fixture(); const select = vi.spyOn(db, "select"); const tx = vi.spyOn(db, "transaction");
    expect((await runQuickActivateRetentionBatch(db)).status).toBe("disabled"); expect(select).not.toHaveBeenCalled(); expect(tx).not.toHaveBeenCalled();
  });
  it("enabled flag without exact content approval cannot execute", async () => {
    process.env.QUICK_ACTIVATE_RETENTION_ENABLED = "true";
    expect((await runQuickActivateRetentionBatch(fixture())).status).toBe("disabled");
  });
  it("synthetic execution rejects production and inherited mail/database capabilities", async () => {
    process.env.NODE_ENV = "production";
    try { await expect(runQuickActivateRetentionBatch(fixture(), options)).rejects.toMatchObject({ code: "QUICK_ACTIVATE_SYNTHETIC_ONLY" }); }
    finally { process.env.NODE_ENV = "test"; }
    process.env.RESEND_API_KEY = "synthetic-not-credential";
    try { await expect(runQuickActivateRetentionBatch(fixture(), options)).rejects.toMatchObject({ code: "QUICK_ACTIVATE_SYNTHETIC_ONLY" }); }
    finally { delete process.env.RESEND_API_KEY; }
  });
  it("deletes only old unbound unconfirmed request and old anonymous events", async () => {
    const db = fixture([request(), request({ id: 2, createdAt: NOW }), request({ id: 3, userId: 102 }),
      request({ id: 4, propertyId: 302 }), request({ id: 5, confirmedAt: NOW })], [event(), event({ id: 2, createdAt: NOW })]);
    const original = structuredClone(db.tables);
    expect(await runQuickActivateRetentionBatch(db, options)).toMatchObject({ status: "completed", deletedRequests: 1, deletedEvents: 1 });
    expect(db.rowsOf("quickActivateRequests").map(row => row.id)).toEqual([2, 3, 4, 5]);
    expect(db.rowsOf("acquisitionEvents").map(row => row.id)).toEqual([2]);
    for (const table of ["users", "properties", "propertyMembers", "subscriptions", "paymentTransactions", "legalAcceptances"])
      expect(db.rowsOf(table)).toEqual(original[table]);
    const text = JSON.stringify(db.rowsOf("auditLog"));
    for (const privateValue of ["synthetic@", "Synthetic", "synthetic-funnel", "payloadHash", "tokenHash", "addressJson"]) expect(text).not.toContain(privateValue);
  });
  it("90 day boundary is inclusive, based on original createdAt not retry updatedAt", async () => {
    const boundary = new Date(NOW.getTime() - 90 * 86_400_000);
    const db = fixture([request({ createdAt: boundary }), request({ id: 2, createdAt: new Date(boundary.getTime() + 1) })], []);
    expect((await runQuickActivateRetentionBatch(db, options)).deletedRequests).toBe(1);
    expect(db.rowsOf("quickActivateRequests")[0].id).toBe(2);
  });
  it("confirmed and claim_pending minimize actual nullable PII but preserve evidence and real bindings", async () => {
    const db = fixture([request({ status: "confirmed", userId: 101, propertyId: 301, confirmedAt: NOW }),
      request({ id: 2, status: "claim_pending", userId: 102, propertyId: 302, confirmedAt: NOW })], []);
    const before = structuredClone(db.rowsOf("quickActivateRequests"));
    expect((await runQuickActivateRetentionBatch(db, options)).minimizedRequests).toBe(2);
    for (let index = 0; index < db.rowsOf("quickActivateRequests").length; index++) {
      const row = db.rowsOf("quickActivateRequests")[index];
      for (const field of ["email", "firstName", "lastName", "addressJson", "normalizedAddressKey", "payloadHash", "tokenHash", "requestKey"]) expect(row[field], field).toBeNull();
      for (const field of ["userId", "propertyId", "privacyVersion", "termsVersion", "termsAcceptedAt", "confirmedAt", "status", "initiatedByUserId", "followupConsent"]) expect(row[field], field).toEqual(before[index][field]);
    }
    const snapshot = structuredClone(db.tables); expect((await runQuickActivateRetentionBatch(db, options)).minimizedRequests).toBe(0); expect(db.rowsOf("quickActivateRequests")).toEqual(snapshot.quickActivateRequests);
  });
  it("token replay has separate expiry; young confirmed requests retain key until 90d", async () => {
    const db = fixture([request({ userId: 101, propertyId: 301, confirmedAt: NOW, createdAt: new Date("2026-12-01"), expiresAt: new Date("2026-12-02") }),
      request({ id: 2, userId: 102, confirmedAt: NOW, createdAt: NOW, expiresAt: new Date("2026-12-13") })], []);
    expect((await runQuickActivateRetentionBatch(db, options)).minimizedRequests).toBe(1);
    expect(db.rowsOf("quickActivateRequests")[0]).toMatchObject({ tokenHash: null, payloadHash: null, requestKey: "synthetic-unique-request" });
    expect(db.rowsOf("quickActivateRequests")[1].email).toBe("synthetic@synthetisch.invalid");
  });
  it("keyset cursor and batch limit bound work and second page processes remaining rows", async () => {
    const db = fixture(Array.from({ length: 4 }, (_, i) => request({ id: i + 1 })), Array.from({ length: 4 }, (_, i) => event({ id: i + 1 })));
    const first = await runQuickActivateRetentionBatch(db, { ...options, batchSize: 2 });
    expect(first).toMatchObject({ examinedRequests: 2, examinedEvents: 2, nextRequestId: 2, nextEventId: 2 });
    const second = await runQuickActivateRetentionBatch(db, { ...options, batchSize: 2, afterRequestId: first.nextRequestId, afterEventId: first.nextEventId });
    expect(second).toMatchObject({ deletedRequests: 2, deletedEvents: 2 });
    expect(db.rowsOf("quickActivateRequests")).toHaveLength(0);
    expect(db.locks).toContain("quickActivateRequests"); expect(db.locks).toContain("acquisitionEvents");
  });
  it.each([0, -1, 101, 1.5, NaN])("rejects unsafe batch size %s", async batchSize => {
    await expect(runQuickActivateRetentionBatch(fixture(), { ...options, batchSize })).rejects.toMatchObject({ code: "QUICK_ACTIVATE_INVALID_BATCH" });
  });
  it("dry-run previews counts without mutation or receipts", async () => {
    const db = fixture(); const before = structuredClone(db.tables);
    expect(await runQuickActivateRetentionBatch(db, { now: NOW, dryRun: true })).toMatchObject({ status: "dry_run", deletedRequests: 1, deletedEvents: 1 });
    expect(db.tables).toEqual(before);
  });
  it("required audit failure rolls back every mutation atomically", async () => {
    const db = fixture(); const before = structuredClone(db.tables);
    vi.spyOn(db, "insert").mockImplementation(() => { throw Error("synthetic audit unavailable"); });
    await expect(runQuickActivateRetentionBatch(db, options)).rejects.toThrow("audit unavailable"); expect(db.tables).toEqual(before);
  });
  it("adapter without FOR UPDATE fails rather than silently degrading", async () => {
    await expect(runQuickActivateRetentionBatch(new FakeDb(), options)).rejects.toMatchObject({ code: "QUICK_ACTIVATE_ROW_LOCK_REQUIRED" });
  });
  it("real SQL compiles bounded parameterized keysets, expiry and FOR UPDATE", async () => {
    const queries: { sql: string; params: unknown[] }[] = [];
    const db: any = drizzle(async (sql, params) => { queries.push({ sql, params }); return { rows: sql.startsWith("insert") ? [{ insertId: 1 }] : [] }; });
    db.transaction = async (callback: any) => callback(db);
    await runQuickActivateRetentionBatch(db, { ...options, batchSize: 3, afterRequestId: 17, afterEventId: 19 });
    expect(queries).toHaveLength(3);
    expect(queries[0].sql).toContain("where `quickActivateRequests`.`id` > ? order by `quickActivateRequests`.`id` asc limit ? for update");
    expect(queries[0].params).toEqual([17, 3]);
    expect(queries[1].sql).toContain("`acquisitionEvents`.`createdAt` <= ?"); expect(queries[1].sql).toContain("limit ? for update");
    expect(queries[1].params[0]).toBe(19); expect(queries[1].params.at(-1)).toBe(3);
  });
});

describe("pilot privacy, durable sweep and consent regressions", () => {
  it("active pilot ledger stays byte-for-byte preserved regardless of createdAt", async () => {
    const db = fixture([request({ pilotLedger: true, expiresAt: new Date("2026-12-13"), pilotParticipantHash: "synthetic-recipient-hash",
      pilotInviteHash: "synthetic-invite-hash", pilotCapabilityHash: "synthetic-capability-hash", pilotRequestKey: "synthetic-pilot-request" })], []);
    const before = structuredClone(db.rowsOf("quickActivateRequests"));
    expect((await runQuickActivateRetentionBatch(db, options)).deletedRequests).toBe(0);
    expect(db.rowsOf("quickActivateRequests")).toEqual(before);
  });
  it("expired pilot ledger scrubs all pseudonyms and replay keys, then deletes after window plus90d", async () => {
    const db = fixture([request({ pilotLedger: true, expiresAt: new Date("2026-12-11"), pilotParticipantHash: "recipient-hash",
      pilotInviteHash: "invite-hash", pilotCapabilityHash: "capability-hash", pilotRequestKey: "request-key" }),
      request({ id: 2, pilotLedger: true, expiresAt: new Date("2026-09-01") })], []);
    expect(await runQuickActivateRetentionBatch(db, options)).toMatchObject({ minimizedRequests: 1, deletedRequests: 1 });
    expect(db.rowsOf("quickActivateRequests")[0]).toMatchObject({ pilotParticipantHash: null, pilotInviteHash: null,
      pilotCapabilityHash: null, pilotRequestKey: null, requestKey: null, userId: null, pilotLedger: true });
  });
  it("actual resident request erasure cannot hide participant/invite/capability/replay hashes", async () => {
    const db = fixture([request({ userId: 101, pilotParticipantHash: "recipient-hash", pilotInviteHash: "invite-hash",
      pilotCapabilityHash: "capability-hash", pilotRequestKey: "pilot-key" })]);
    await db.transaction(tx => eraseQuickActivatePrivateForSubject(tx, 101, options));
    expect(await verifyQuickActivatePrivateAbsentForSubject(db, 101)).toBe(true);
    for (const field of ["pilotParticipantHash", "pilotInviteHash", "pilotCapabilityHash", "pilotRequestKey"]) expect(db.rowsOf("quickActivateRequests")[0][field]).toBeNull();
  });
  it("native scheduler continues past a young first page using only committed audit cursors", async () => {
    const db = fixture([request({ createdAt: NOW }), request({ id: 2 })], []);
    expect(await runScheduledQuickActivateRetentionBatch(db, { ...options, batchSize: 1 })).toMatchObject({ examinedRequests: 1, deletedRequests: 0 });
    expect(await runScheduledQuickActivateRetentionBatch(db, { ...options, batchSize: 1 })).toMatchObject({ examinedRequests: 1, deletedRequests: 1 });
    expect(db.rowsOf("quickActivateRequests").map(row => row.id)).toEqual([1]);
    await runScheduledQuickActivateRetentionBatch(db, { ...options, batchSize: 1 });
    expect(JSON.parse(db.rowsOf("auditLog").at(-1)!.newValue).nextRequestId).toBe(0);
  });
  it("scheduled receipt failure rolls back deletion and cursor; retry processes same bounded page", async () => {
    const db = fixture([request(), request({ id: 2 })], []); const before = structuredClone(db.tables);
    const insert = vi.spyOn(db, "insert").mockImplementation(() => { throw Error("synthetic receipt outage"); });
    await expect(runScheduledQuickActivateRetentionBatch(db, { ...options, batchSize: 1 })).rejects.toThrow("receipt outage");
    expect(db.tables).toEqual(before); insert.mockRestore();
    expect((await runScheduledQuickActivateRetentionBatch(db, { ...options, batchSize: 1 })).deletedRequests).toBe(1);
    expect((await runScheduledQuickActivateRetentionBatch(db, { ...options, batchSize: 1 })).deletedRequests).toBe(1);
  });
  it("duplicate concurrent scheduled callbacks and response retry never resurrect records or lose future progress", async () => {
    // Adapter does not simulate locks; the real SQL tests prove requested locks.
    // This interleaving verifies duplicate reads/writes stay idempotent.
    const db = fixture([request({ createdAt: NOW }), request({ id: 2 }), request({ id: 3 })], []);
    await Promise.all([runScheduledQuickActivateRetentionBatch(db, { ...options, batchSize: 1 }),
      runScheduledQuickActivateRetentionBatch(db, { ...options, batchSize: 1 })]);
    for (let i = 0; i < 5; i++) await runScheduledQuickActivateRetentionBatch(db, { ...options, batchSize: 1 });
    expect(db.rowsOf("quickActivateRequests").map(row => row.id)).toEqual([1]);
    expect(db.rowsOf("auditLog").every(row => !row.newValue.includes("synthetic-task"))).toBe(true);
  });
  it("cursor receipt corruption cannot silently scan another page", async () => {
    const db = fixture(); db.rowsOf("auditLog").push({ id: 1, entityType: "quickActivateRequest", action: "quick_activate.sweep_" + createHash("sha256").update(options.taskUid).digest("hex").slice(0, 32), newValue: "bad-json" });
    await expect(runScheduledQuickActivateRetentionBatch(db, options)).rejects.toMatchObject({ code: "QUICK_ACTIVATE_CURSOR_UNRESOLVED" });
  });
  it("followup revocation keeps original grant timestamp and terms/privacy legal consents", async () => {
    const db = fixture([request({ userId: 101 })], []); const grantedAt = new Date("2026-12-01");
    db.rowsOf("consents").push({ id: 1, userId: 101, consentType: "quick_activate_followup", granted: true, grantedAt, revokedAt: null },
      { id: 2, userId: 101, consentType: "terms_acceptance", granted: true, grantedAt });
    await withdrawQuickActivation(db, { authorization: subjectAuth(), followup: true }, options);
    expect(db.rowsOf("consents")[0]).toMatchObject({ granted: false, grantedAt, revokedAt: NOW });
    expect(db.rowsOf("consents")[1]).toMatchObject({ granted: true, grantedAt });
  });
});

describe("holds, withdrawal and authorized restore allowlist", () => {
  it("holds survive TTL and release is append-only and idempotent", async () => {
    const db = fixture(); const authorization = adminAuth();
    const input = { authorization, entityType: "quickActivateRequest" as const, entityId: 1, active: true, reason: "legal" as const };
    expect((await setQuickActivateRetentionHold(db, input, options)).status).toBe("recorded");
    expect((await setQuickActivateRetentionHold(db, input, options)).status).toBe("unchanged");
    expect((await runQuickActivateRetentionBatch(db, options)).held).toBe(2);
    expect(db.rowsOf("quickActivateRequests")).toHaveLength(1);
    expect((await setQuickActivateRetentionHold(db, { ...input, active: false }, options)).status).toBe("recorded");
    expect((await runQuickActivateRetentionBatch(db, options)).deletedRequests).toBe(1);
    expect(db.rowsOf("auditLog").filter(row => row.action.includes("retention_hold"))).toHaveLength(1);
  });
  it("malformed hold receipt fails closed with rollback", async () => {
    const db = fixture(); db.rowsOf("auditLog").push({ id: 1, entityType: "quickActivateRequest", entityId: 1,
      action: "quick_activate.retention_hold", newValue: "malformed" }); const before = structuredClone(db.tables);
    await expect(runQuickActivateRetentionBatch(db, options)).rejects.toMatchObject({ code: "QUICK_ACTIVATE_HOLD_UNRESOLVED" }); expect(db.tables).toEqual(before);
  });
  it("held event prevents strict subject erase, keeping request and event unchanged", async () => {
    const db = fixture([request({ userId: 101, confirmedAt: NOW })]);
    await setQuickActivateRetentionHold(db, { authorization: adminAuth(), entityType: "acquisitionEvent", entityId: 1, active: true, reason: "dispute" }, options);
    const before = structuredClone(db.tables);
    await expect(db.transaction(tx => eraseQuickActivatePrivateForSubject(tx, 101, options))).rejects.toMatchObject({ code: "QUICK_ACTIVATE_RETENTION_HELD" }); expect(db.tables).toEqual(before);
  });
  it("subject erasure scrubs only genuine userId records including restored requests and is idempotent", async () => {
    const own = request({ userId: 101, propertyId: 301, confirmedAt: NOW, status: "confirmed" });
    const db = fixture([own, request({ id: 2, userId: 102, initiatedByUserId: 101, funnelId: "other" }), request({ id: 3, funnelId: "unbound" })], [event(), event({ id: 2, funnelId: "other" })]);
    const preserved = structuredClone(db.rowsOf("quickActivateRequests").slice(1));
    expect(await db.transaction(tx => eraseQuickActivatePrivateForSubject(tx, 101, options))).toEqual({ requests: 1, events: 1 });
    expect(await verifyQuickActivatePrivateAbsentForSubject(db, 101)).toBe(true);
    expect(db.rowsOf("quickActivateRequests").slice(1)).toEqual(preserved);
    expect(await db.transaction(tx => eraseQuickActivatePrivateForSubject(tx, 101, options))).toEqual({ requests: 0, events: 0 });
    Object.assign(db.rowsOf("quickActivateRequests")[0], own); db.rowsOf("acquisitionEvents").push(event());
    expect(await verifyQuickActivatePrivateAbsentForSubject(db, 101)).toBe(false);
    expect(await db.transaction(tx => eraseQuickActivatePrivateForSubject(tx, 101, options))).toEqual({ requests: 1, events: 1 });
    expect(await verifyQuickActivatePrivateAbsentForSubject(db, 101)).toBe(true);
  });
  it("shared funnel never becomes resident provenance; strict erase blocks and optional withdrawal stops collection", async () => {
    const db = fixture([request({ userId: 101 }), request({ id: 2, userId: 102 })]); const before = structuredClone(db.tables);
    await expect(db.transaction(tx => eraseQuickActivatePrivateForSubject(tx, 101, options))).rejects.toMatchObject({ code: "QUICK_ACTIVATE_EVENT_SCOPE_AMBIGUOUS" }); expect(db.tables).toEqual(before);
    expect(await withdrawQuickActivation(db, { authorization: subjectAuth(), analytics: true }, options)).toMatchObject({ status: "completed", eventScopeBlocked: true });
    expect(db.rowsOf("quickActivateRequests")[0].analyticsConsent).toBe(false); expect(db.rowsOf("acquisitionEvents")).toHaveLength(1);
  });
  it("subject request limit fails before any write", async () => {
    const db = fixture(Array.from({ length: 101 }, (_, i) => request({ id: i + 1, userId: 101 })), []); const before = structuredClone(db.tables);
    await expect(db.transaction(tx => eraseQuickActivatePrivateForSubject(tx, 101, options))).rejects.toMatchObject({ code: "QUICK_ACTIVATE_SUBJECT_BATCH_EXCEEDED" }); expect(db.tables).toEqual(before);
  });
  it("request-only unconfirmed withdrawal uses genuine token and no synthetic user binding", async () => {
    const db = fixture([request({ expiresAt: new Date("2026-12-13") })]);
    expect(await withdrawQuickActivation(db, { authorization: tokenAuth(), cancelUnconfirmed: true }, options)).toMatchObject({ status: "completed", requests: 1, events: 1 });
    expect(db.rowsOf("quickActivateRequests")[0]).toMatchObject({ userId: null, propertyId: null, tokenHash: null, email: null, deliveryStatus: "failed" });
  });
  it.each([{ expiresAt: new Date("2026-12-11") }, { userId: 101 }, { propertyId: 301 }, { confirmedAt: NOW }, { deliveryStatus: "failed" }])("token does not authorize expired/bound/confirmed/undelivered request %s", async override => {
    const db = fixture([request({ expiresAt: new Date("2026-12-13"), ...override })]); const before = structuredClone(db.tables);
    await expect(withdrawQuickActivation(db, { authorization: tokenAuth(), followup: true }, options)).rejects.toMatchObject({ code: "QUICK_ACTIVATE_WITHDRAWAL_TOKEN_INVALID" }); expect(db.tables).toEqual(before);
  });
  it("resident optional withdrawal preserves legal versions, holds and original audit while preventing replay analytics", async () => {
    const db = fixture([request({ userId: 101, propertyId: 301, status: "confirmed", confirmedAt: NOW })]);
    await setQuickActivateRetentionHold(db, { authorization: adminAuth(), entityType: "quickActivateRequest", entityId: 1, active: true, reason: "financial" }, options);
    const authorization = subjectAuth();
    expect(await withdrawQuickActivation(db, { authorization, followup: true, analytics: true }, options)).toMatchObject({ requests: 1, events: 0, eventScopeBlocked: true });
    expect(db.rowsOf("quickActivateRequests")[0]).toMatchObject({ userId: 101, propertyId: 301, privacyVersion: "v1.7", termsVersion: "v1.3", followupConsent: false, analyticsConsent: false });
    const auditCount = db.rowsOf("auditLog").length;
    expect((await withdrawQuickActivation(db, { authorization, followup: true, analytics: true }, options)).requests).toBe(0);
    expect(db.rowsOf("auditLog")).toHaveLength(auditCount);
  });
  it("staff, same email and request JSON cannot forge subject authorization", async () => {
    const db = fixture([request({ userId: 102, initiatedByUserId: 101 })]);
    await expect(withdrawQuickActivation(db, { authorization: subjectAuth(), followup: true }, options)).rejects.toMatchObject({ code: "QUICK_ACTIVATE_WITHDRAWAL_SCOPE_NOT_FOUND" });
    await expect(withdrawQuickActivation(db, { authorization: { kind: "subject", userId: 102 }, followup: true }, options)).rejects.toMatchObject({ code: "QUICK_ACTIVATE_AUTHORIZATION_REQUIRED" });
    expect(() => authorizeQuickActivateSubjectFromResolvedSession({ id: 101, isActive: false })).toThrow("QUICK_ACTIVATE_SUBJECT_REQUIRED");
    expect(() => authorizeQuickActivateHoldAdminFromResolvedSession({ id: 101, role: "user", isActive: true })).toThrow("QUICK_ACTIVATE_HOLD_ADMIN_REQUIRED");
  });
});

describe("native scheduler callback and HTTP privacy handlers", () => {
  const secret = "synthetic-native-scheduler-secret-32-characters";
  async function jwt(claims: Record<string, unknown> = {}, exp = "1h", signingSecret = secret) {
    return new SignJWT({ openId: "cron_synthetic", appId: "synthetic-project", ...claims }).setProtectedHeader({ alg: "HS256" })
      .setExpirationTime(exp).sign(new TextEncoder().encode(signingSecret));
  }
  const authOptions = (fetcher: typeof fetch) => ({ secret, projectId: "synthetic-project", oauthApiUrl: "https://oauth.synthetisch.invalid",
    expectedTaskUid: "synthetic-task", fetch: fetcher });
  const identityFetch = () => vi.fn(async () => new Response(JSON.stringify({ openId: "cron_synthetic", projectId: "synthetic-project", taskUid: "synthetic-task" }), { status: 200 }));
  it("verifies HS256+project+expiry, then remote returned taskUid not sub/body identity", async () => {
    const fetcher = identityFetch(); const token = await jwt({ sub: "not-the-task" });
    expect(await authenticateQuickActivateRetentionCallback(`app_session_id=${token}`, authOptions(fetcher as any))).toEqual({ taskUid: "synthetic-task" });
    const [url, init]: any = fetcher.mock.calls[0]; expect(url).toContain("/GetUserInfoWithJwt");
    expect(init.headers["Content-Type"]).toBe("application/json"); expect(JSON.parse(init.body)).toEqual({ jwt_token: token, project_id: "synthetic-project" });
  });
  it.each(["wrong_project", "non_cron", "expired", "signature", "duplicate", "missing"])("rejects %s before identity lookup", async failure => {
    const fetcher = identityFetch(); let cookie: string | undefined = `app_session_id=${await jwt()}`;
    if (failure === "wrong_project") cookie = `app_session_id=${await jwt({ appId: "other" })}`;
    if (failure === "non_cron") cookie = `app_session_id=${await jwt({ openId: "resident" })}`;
    if (failure === "expired") cookie = `app_session_id=${await jwt({}, "-1h")}`;
    if (failure === "signature") cookie = `app_session_id=${await jwt({}, "1h", "other-synthetic-secret-that-is-long-enough")}`;
    if (failure === "duplicate") cookie += `; ${cookie}`;
    if (failure === "missing") cookie = undefined;
    await expect(authenticateQuickActivateRetentionCallback(cookie, authOptions(fetcher as any))).rejects.toMatchObject({ code: "QUICK_ACTIVATE_CALLBACK_UNAUTHORIZED" }); expect(fetcher).not.toHaveBeenCalled();
  });
  it("remote schedule mismatch and lookup outage cannot fall back to JWT/body identity", async () => {
    const cookie = `app_session_id=${await jwt()}`;
    const mismatch = vi.fn(async () => new Response(JSON.stringify({ openId: "cron_synthetic", projectId: "synthetic-project", taskUid: "other-task" })));
    await expect(authenticateQuickActivateRetentionCallback(cookie, authOptions(mismatch as any))).rejects.toMatchObject({ code: "QUICK_ACTIVATE_CALLBACK_UNAUTHORIZED" });
    await expect(authenticateQuickActivateRetentionCallback(cookie, authOptions(vi.fn(async () => { throw Error("synthetic outage"); }) as any))).rejects.toMatchObject({ code: "QUICK_ACTIVATE_CALLBACK_UNAUTHORIZED" });
  });
  function response() { const res: any = { statusCode: 0, body: null, setHeader: vi.fn(), status(code: number) { this.statusCode = code; return this; }, json(body: any) { this.body = body; return this; } }; return res; }
  it("native callback defaults disabled after auth and does not open DB; body cannot enable execution", async () => {
    const db = vi.fn(); const res = response(); const handler = createQuickActivateRetentionCallbackHandler({ db, authentication: authOptions(identityFetch() as any) });
    await handler({ method: "POST", headers: { cookie: `app_session_id=${await jwt()}` }, body: { execution: "synthetic", taskUid: "other" } } as any, res, vi.fn());
    expect(res.statusCode).toBe(200); expect(res.body.status).toBe("disabled"); expect(db).not.toHaveBeenCalled();
  });
  it("two authenticated callbacks really reach later records and ignore body cursors", async () => {
    const db = fixture([request({ createdAt: NOW }), request({ id: 2 }), request({ id: 3 })], []);
    const handler = createQuickActivateRetentionCallbackHandler({ db: async () => db,
      authentication: authOptions(identityFetch() as any), execution: options, batchSize: 1 });
    const cookie = `app_session_id=${await jwt()}`;
    const first = response(); await handler({ method: "POST", headers: { cookie }, body: { afterRequestId: 9999 } } as any, first, vi.fn());
    expect(first.body).toMatchObject({ examinedRequests: 1, deletedRequests: 0 });
    const second = response(); await handler({ method: "POST", headers: { cookie }, body: { afterRequestId: 0 } } as any, second, vi.fn());
    expect(second.body).toMatchObject({ examinedRequests: 1, deletedRequests: 1 });
    expect(db.rowsOf("quickActivateRequests").map(row => row.id)).toEqual([1, 3]);
  });
  it("response failure after commit retries from durable callback cursor, not first page", async () => {
    const db = fixture([request(), request({ id: 2 })], []);
    const handler = createQuickActivateRetentionCallbackHandler({ db: async () => db,
      authentication: authOptions(identityFetch() as any), execution: options, batchSize: 1 });
    const req: any = { method: "POST", headers: { cookie: `app_session_id=${await jwt()}` } };
    const first = response(); first.json = vi.fn().mockImplementationOnce(() => { throw Error("synthetic response lost"); }).mockImplementationOnce(() => first);
    await handler(req, first, vi.fn()); expect(db.rowsOf("quickActivateRequests").map(row => row.id)).toEqual([2]);
    const retry = response(); await handler(req, retry, vi.fn()); expect(retry.body.deletedRequests).toBe(1);
    expect(db.rowsOf("quickActivateRequests")).toHaveLength(0);
  });
  it("withdrawal HTTP rejects cross-origin and forged userId fields before DB/session work", async () => {
    const db = vi.fn(); const resolveSession = vi.fn(); const handler = createQuickActivateWithdrawalHandler({ db, resolveSession, appOrigin: "https://mijncomfortabel.nl", execution: options });
    const crossOrigin = response(); await handler({ method: "POST", headers: { origin: "https://attacker.synthetisch.invalid" }, body: {} } as any, crossOrigin, vi.fn());
    expect(crossOrigin.statusCode).toBe(403); expect(db).not.toHaveBeenCalled(); expect(resolveSession).not.toHaveBeenCalled();
    const forged = response(); await handler({ method: "POST", headers: { origin: "https://mijncomfortabel.nl" }, body: { userId: 101, followup: true } } as any, forged, vi.fn());
    expect(forged.statusCode).toBe(400); expect(db).not.toHaveBeenCalled();
  });
});
