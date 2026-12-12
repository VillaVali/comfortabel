import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("drizzle-orm", async original => {
  const actual: any = await original();
  return { ...actual,
    eq: (col: any, value: any) => Object.assign(actual.eq(col, value), { kind: "eq", col, value }),
    and: (...parts: any[]) => Object.assign(actual.and(...parts), { kind: "and", parts }),
    inArray: (col: any, values: any[]) => Object.assign(actual.inArray(col, values), { kind: "in", col, values }),
    asc: (col: any) => Object.assign(actual.asc(col), { col, dir: "asc" }),
    desc: (col: any) => Object.assign(actual.desc(col), { col, dir: "desc" }) };
});
import { drizzle } from "drizzle-orm/mysql-proxy";
import { DrizzlePrivacyRestoreDb, type RestoreSubject } from "./privacyRestoreDb";
import { type EventInput, GENESIS_HEAD, type JournalEvent, PrivacyKeyCodec, RESTORE_POLICY } from "./privacyRestoreJournal";
import { PrivacyRestoreService, authorizeRestoreAdminFromResolvedSession } from "./privacyRestore";
import { RetentionTestDb } from "./test/quickRetentionDb";
import { setQuickActivateRetentionHold, authorizeQuickActivateHoldAdminFromResolvedSession } from "./quickActivateRetention";

const OWN = 990101; const OTHER = 990102;
const codec = new PrivacyKeyCodec(Buffer.alloc(32, 13), "quick-activate-privacy-test");
const subject: RestoreSubject = { id: OWN, createdAt: new Date("2026-12-01T00:00:00Z") };
const execution = { execution: "synthetic" as const, now: new Date("2026-12-12T12:00:00Z") };
const preserved = ["properties", "propertyMembers", "subscriptions", "paymentTransactions", "paymentCheckoutRequests",
  "moneybirdContactLinks", "legalAcceptances"];
function request(overrides: Record<string, unknown> = {}) {
  return { id: 1, requestKey: "synthetic-request", pilotLedger: false, pilotParticipantHash: null, pilotInviteHash: null, pilotCapabilityHash: null, pilotRequestKey: null, payloadHash: "a".repeat(64), tokenHash: "b".repeat(64),
    email: "own@synthetisch.invalid", firstName: "Synthetic", lastName: "Resident",
    addressJson: JSON.stringify({ street: "Synthetic", postalCode: "0000XX", houseNumber: "1" }), normalizedAddressKey: "0000XX-1",
    privacyVersion: "v1.7", termsVersion: "v1.3", termsAcceptedAt: new Date("2026-12-02T00:00:00Z"), followupConsent: true,
    analyticsConsent: true, campaignId: "organic", funnelId: "synthetic-own-funnel", pageSlug: "free-passport",
    mode: "self_service", initiatedByUserId: null, residentConsentAt: null, status: "confirmed", userId: OWN, propertyId: 990104,
    deliveryStatus: "sent", sentAt: new Date("2026-12-02"), expiresAt: new Date("2026-12-03"), createdAt: new Date("2026-12-02"),
    confirmedAt: new Date("2026-12-02T00:01:00Z"), createdNewUser: false, ...overrides };
}
function fixture(requests: Record<string, unknown>[] = [], synthetic = true) {
  const db = new RetentionTestDb({
    users: [{ ...subject, name: "Synthetic own", email: "own@synthetisch.invalid", passwordHash: "fixture-not-credential", isActive: true },
      { id: OTHER, createdAt: subject.createdAt, name: "Synthetic other", email: "other@synthetisch.invalid", isActive: true }],
    customers: [{ id: 990103, userId: OWN, firstName: "Synthetic", lastName: "Own", email: "own@synthetisch.invalid", phone: "synthetic-private", notes: "private" }],
    userProfile: [{ id: 1, userId: OWN, phone: "private" }, { id: 2, userId: OTHER, phone: "other-private" }],
    consents: [{ id: 1, userId: OWN, consentType: "synthetic", granted: true }],
    invitations: [{ id: 1, customerId: 990103, email: "own@synthetisch.invalid", token: "synthetic" }],
    quickActivateRequests: requests, acquisitionEvents: [],
    properties: [{ id: 990104, customerId: 990103, normalizedAddressKey: "0000XX-1" }],
    propertyMembers: [{ id: 1, propertyId: 990104, userId: OWN, status: "active" }, { id: 2, propertyId: 990104, userId: OTHER, status: "active" }],
    subscriptions: [{ id: 1, customerId: 990103, propertyId: 990104, status: "active" }],
    paymentTransactions: [{ id: 1, customerId: 990103, status: "paid", amountMinor: 10000 }],
    paymentCheckoutRequests: [{ id: 1, userId: OWN, propertyId: 990104 }], moneybirdContactLinks: [{ id: 1, userId: OWN, providerContactId: "synthetic" }],
    legalAcceptances: [{ id: 1, userId: OWN, version: "v1.3" }], auditLog: [{ id: 1, actorUserId: OWN, action: "synthetic.confirm", newValue: "original" }],
    privacyRequests: [], privacyRequestEvents: [], documents: [], privacyRestoreJobs: [], privacyRestoreEpochs: [],
  });
  const original = structuredClone(db.tables);
  const adapter = new DrizzlePrivacyRestoreDb(db, codec, synthetic ? execution : {});
  return { db, original, adapter };
}
function expectPreserved(f: ReturnType<typeof fixture>) {
  for (const table of preserved) expect(f.db.rowsOf(table), table).toEqual(f.original[table]);
  expect(f.db.rowsOf("auditLog")[0]).toEqual(f.original.auditLog[0]);
  expect(f.db.rowsOf("users")[1]).toEqual(f.original.users[1]);
  expect(f.db.rowsOf("userProfile").find(row => row.userId === OTHER)).toEqual(f.original.userProfile[1]);
}
function expectScrubbed(f: ReturnType<typeof fixture>, id = 1) {
  expect(f.db.rowsOf("quickActivateRequests").find(row => row.id === id)).toMatchObject({ email: null, firstName: null, lastName: null,
    addressJson: null, normalizedAddressKey: null, payloadHash: null, tokenHash: null, funnelId: null, campaignId: null,
    followupConsent: false, analyticsConsent: false, userId: OWN, propertyId: 990104, privacyVersion: "v1.7", termsVersion: "v1.3" });
}
function syntheticJournal() {
  const events: JournalEvent[] = [];
  return { events, async verify() { return { events: structuredClone(events), anchor: {
    minSequence: events.length, expectedHead: events.at(-1)?.head ?? GENESIS_HEAD } }; },
    async append(input: EventInput): Promise<JournalEvent> {
      const sequence = events.length + 1;
      const event: JournalEvent = { ...input, sequence, previousHead: events.at(-1)?.head ?? GENESIS_HEAD,
        head: sequence.toString(16).padStart(64, "0"), policy: RESTORE_POLICY, at: "2026-12-12T00:00:00Z" };
      events.push(event); return event;
    } };
}
beforeEach(() => {
  if (process.env.NODE_ENV !== "test" || process.env.TEST_ISOLATED !== "true" || process.env.DATABASE_URL ||
      process.env.DRIZZLE_DATABASE_URL || process.env.TEST_DATABASE_URL || process.env.RESEND_API_KEY) throw Error("sanitized non-database test environment required");
});

describe("Quick Activate privacy restore; synthetic DB, real product functions", () => {
  it.each(["confirmed", "claim_pending", "requested"])("own userId-linked %s request is really scrubbed and evidence retained", async status => {
    const f = fixture([request({ status, initiatedByUserId: OTHER })]);
    await f.adapter.erasePrivate(subject); expect(await f.adapter.verifyPrivateAbsent(subject)).toBe(true); expectScrubbed(f); expectPreserved(f);
    const after = structuredClone(f.db.rowsOf("quickActivateRequests")); await f.adapter.erasePrivate(subject);
    expect(f.db.rowsOf("quickActivateRequests")).toEqual(after);
  });
  it("request appearing at transaction entry is scrubbed before account-private writes", async () => {
    const outer = fixture(); const inner = fixture([request()]);
    vi.spyOn(outer.db, "transaction").mockImplementation(async callback => callback(inner.db as any));
    await outer.adapter.erasePrivate(subject); expectScrubbed(inner); expectPreserved(inner); expect(inner.db.locks).toContain("quickActivateRequests");
  });
  it("staff-initiated request for another resident does not block or erase that resident's request", async () => {
    const f = fixture([request({ userId: OTHER, initiatedByUserId: OWN, mode: "assisted", residentConsentAt: new Date("2026-12-02"), status: "claim_pending" })]);
    await f.adapter.erasePrivate(subject); expect(await f.adapter.verifyPrivateAbsent(subject)).toBe(true);
    expect(f.db.rowsOf("quickActivateRequests")).toEqual(f.original.quickActivateRequests); expectPreserved(f);
  });
  it("same-email/address unbound or other-resident requests are preserved, not treated as subject identity", async () => {
    const f = fixture([request({ userId: null, propertyId: null, status: "requested", confirmedAt: null }),
      request({ id: 2, requestKey: "synthetic-other", userId: OTHER, funnelId: "synthetic-other-funnel" })]);
    await f.adapter.erasePrivate(subject); expect(await f.adapter.verifyPrivateAbsent(subject)).toBe(true);
    expect(f.db.rowsOf("quickActivateRequests")).toEqual(f.original.quickActivateRequests); expectPreserved(f);
  });
  it("reintroduced PII returns false verification, then actual re-erasure scrubs without deleting evidence", async () => {
    const f = fixture(); await f.adapter.erasePrivate(subject); expect(await f.adapter.verifyPrivateAbsent(subject)).toBe(true);
    f.db.rowsOf("quickActivateRequests").push(request()); expect(await f.adapter.verifyPrivateAbsent(subject)).toBe(false);
    await f.adapter.erasePrivate(subject); expect(await f.adapter.verifyPrivateAbsent(subject)).toBe(true); expectScrubbed(f); expectPreserved(f);
  });
  it("ID reuse retains createdAt guard and never erases replacement", async () => {
    const f = fixture([request()]); f.db.rowsOf("users")[0].createdAt = new Date("2026-12-10"); const before = structuredClone(f.db.tables);
    await expect(f.adapter.erasePrivate(subject)).rejects.toMatchObject({ code: "SUBJECT_IDENTITY_CHANGED" }); expect(f.db.tables).toEqual(before);
  });
  it("real Drizzle SQL verification uses bounded parameterized resident-only predicate", async () => {
    const queries: { sql: string; params: unknown[] }[] = [];
    const db = drizzle(async (sql, params) => { queries.push({ sql, params }); return { rows: [] }; });
    expect(await new DrizzlePrivacyRestoreDb(db, codec).verifyPrivateAbsent(subject)).toBe(false);
    expect(queries[0].sql).toContain("where `quickActivateRequests`.`userId` = ? order by `quickActivateRequests`.`id` asc limit ?");
    expect(queries[0].params).toEqual([OWN, 101]); expect(queries[0].sql).not.toContain("`email` =");
  });
  it("SQL query failure rejects rather than falsely verifying private absence", async () => {
    await expect(new DrizzlePrivacyRestoreDb(drizzle(async () => { throw Error("synthetic unavailable"); }), codec).verifyPrivateAbsent(subject)).rejects.toBeDefined();
  });
  it("service replay processes actual Quick rows and uniquely scoped events before verified reopening", async () => {
    const f = fixture([request()]); f.db.rowsOf("acquisitionEvents").push({ id: 1, funnelId: "synthetic-own-funnel", event: "registration_submitted" });
    const journal = syntheticJournal(); const service = new PrivacyRestoreService({ db: f.adapter, codec, journal });
    const auth = authorizeRestoreAdminFromResolvedSession({ id: 990999, role: "admin", isActive: true });
    await service.recordErasureIntent(OWN); await service.startRestore(auth);
    expect((await service.replay(auth)).status).toBe("replayed"); expectScrubbed(f); expect(f.db.rowsOf("acquisitionEvents")).toHaveLength(0);
    expect(journal.events.some(event => event.kind === "erasure_completed")).toBe(true); expect((await service.accessDecision()).open).toBe(false);
    await service.verifyRestore(auth); await service.unquarantine(auth); expect((await service.accessDecision()).open).toBe(true); expectPreserved(f);
  });
  it("PII after service verification blocks opening until a new restore actually re-erases it", async () => {
    const f = fixture(); const journal = syntheticJournal(); const service = new PrivacyRestoreService({ db: f.adapter, codec, journal });
    const auth = authorizeRestoreAdminFromResolvedSession({ id: 990999, role: "admin", isActive: true });
    await service.recordErasureIntent(OWN); await service.startRestore(auth); await service.replay(auth); await service.verifyRestore(auth);
    f.db.rowsOf("quickActivateRequests").push(request());
    await expect(service.verifyRestore(auth)).rejects.toMatchObject({ code: "PRIVATE_APPDATA_REMAINS" });
    await expect(service.unquarantine(auth)).rejects.toMatchObject({ code: "PRIVATE_APPDATA_REMAINS" }); expect((await service.accessDecision()).open).toBe(false);
    await service.startRestore(auth); expect((await service.replay(auth)).status).toBe("replayed"); expectScrubbed(f);
    await service.verifyRestore(auth); await service.unquarantine(auth); expect((await service.accessDecision()).open).toBe(true); expectPreserved(f);
  });
  it("default proposed policy blocks actual Quick erasure before any private changes", async () => {
    const f = fixture([request()], false); const before = structuredClone(f.db.tables);
    await expect(f.adapter.erasePrivate(subject)).rejects.toMatchObject({ code: "QUICK_ACTIVATE_RETENTION_DISABLED" }); expect(f.db.tables).toEqual(before);
  });
  it("legal hold keeps full restore quarantine closed and records retry rather than fake completion", async () => {
    const f = fixture([request()]); await setQuickActivateRetentionHold(f.db, {
      authorization: authorizeQuickActivateHoldAdminFromResolvedSession({ id: OTHER, role: "admin", isActive: true }),
      entityType: "quickActivateRequest", entityId: 1, active: true, reason: "legal" }, execution);
    const journal = syntheticJournal(); const service = new PrivacyRestoreService({ db: f.adapter, codec, journal });
    const auth = authorizeRestoreAdminFromResolvedSession({ id: 990999, role: "admin", isActive: true });
    await service.recordErasureIntent(OWN); await service.startRestore(auth); expect((await service.replay(auth)).status).toBe("blocked");
    expect(f.db.rowsOf("privacyRestoreJobs").find(row => row.epochId)).toMatchObject({ status: "retry", lastCode: "QUICK_ACTIVATE_RETENTION_HELD" });
    expect(journal.events.some(event => event.kind === "erasure_completed")).toBe(false);
    await expect(service.unquarantine(auth)).rejects.toMatchObject({ code: "RESTORE_NOT_VERIFIED" }); expect(f.db.rowsOf("users")).toEqual(f.original.users); expectPreserved(f);
  });
});
