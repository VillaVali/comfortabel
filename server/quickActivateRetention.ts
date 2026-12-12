import { createHash } from "node:crypto";
import { and, eq, gt, inArray, lte, asc, desc } from "drizzle-orm";
import { jwtVerify } from "jose";
import { auditLog, consents } from "../drizzle/schema";
import { quickActivateRequests } from "../drizzle/quickActivateSchema";
import { acquisitionEvents } from "../drizzle/acquisitionSchema";
import { writeCriticalAudit } from "./lib/audit";
import { fail } from "./privacyRestoreJournal";

/** Design proposal, not a declaration of legal approval. No timer or DB factory. */
export const QUICK_ACTIVATE_RETENTION_POLICY = Object.freeze({
  id: "quick-activate-retention-proposed-v1", status: "PROPOSED" as const,
  unboundRequestDays: 90, eventDays: 90, replayDays: 90,
  maxBatch: 100, maxSubjectRequests: 100, maxEventsPerRequest: 100,
});
const DAY = 86_400_000;
type RequestRow = typeof quickActivateRequests.$inferSelect;
type EventRow = typeof acquisitionEvents.$inferSelect;
export type QuickActivateRetentionExecution = { execution?: "synthetic"; now?: Date };
export type QuickActivateRetentionSummary = {
  status: "disabled" | "dry_run" | "completed"; policy: string;
  examinedRequests: number; examinedEvents: number; deletedRequests: number;
  minimizedRequests: number; deletedEvents: number; held: number;
  nextRequestId: number; nextEventId: number;
};
const authorized = new WeakSet<object>();
export type QuickActivatePrivacyAuthorization = Readonly<
  { kind: "subject"; userId: number } | { kind: "request_token"; tokenHash: string }
>;
export type QuickActivateHoldAuthorization = Readonly<{ kind: "admin"; userId: number }>;
function validId(id: unknown): id is number {
  return Number.isSafeInteger(id) && Number(id) > 0 && Number(id) <= 2147483647;
}
/** ONLY call with the application's resolved active session, never request JSON. */
export function authorizeQuickActivateSubjectFromResolvedSession(session: { id: number; isActive: boolean } | null): QuickActivatePrivacyAuthorization {
  if (!session?.isActive || !validId(session.id)) fail("QUICK_ACTIVATE_SUBJECT_REQUIRED");
  const auth = Object.freeze({ kind: "subject" as const, userId: session.id }); authorized.add(auth); return auth;
}
/** Token is proof for an unbound request ONLY, not an account or property. */
export function authorizeQuickActivateRequestToken(token: string): QuickActivatePrivacyAuthorization {
  if (!/^[a-f0-9]{96}$/.test(token)) fail("QUICK_ACTIVATE_WITHDRAWAL_TOKEN_INVALID");
  const auth = Object.freeze({ kind: "request_token" as const, tokenHash: createHash("sha256").update(token).digest("hex") });
  authorized.add(auth); return auth;
}
export function authorizeQuickActivateHoldAdminFromResolvedSession(session: { id: number; role: string; isActive: boolean } | null): QuickActivateHoldAuthorization {
  if (!session?.isActive || session.role !== "admin" || !validId(session.id)) fail("QUICK_ACTIVATE_HOLD_ADMIN_REQUIRED");
  const auth = Object.freeze({ kind: "admin" as const, userId: session.id }); authorized.add(auth); return auth;
}
function assertAuthorization(auth: object) { if (!authorized.has(auth)) fail("QUICK_ACTIVATE_AUTHORIZATION_REQUIRED"); }
function nowFor(options: QuickActivateRetentionExecution): Date {
  const now = options.now ?? new Date();
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) fail("QUICK_ACTIVATE_INVALID_CLOCK");
  return now;
}
/** Explicit test override cannot enable real work in development/production. */
export function quickActivateRetentionExecutionEnabled(options: QuickActivateRetentionExecution = {}): boolean {
  if (options.execution === "synthetic") {
    if (process.env.NODE_ENV !== "test" || process.env.TEST_ISOLATED !== "true" ||
        process.env.DATABASE_URL || process.env.DRIZZLE_DATABASE_URL || process.env.RESEND_API_KEY) fail("QUICK_ACTIVATE_SYNTHETIC_ONLY");
    // The injected DB is still the caller's responsibility. Real DB tests must
    // independently enforce isolatedDatabaseGuard BEFORE creating a connection.
    return true;
  }
  return process.env.QUICK_ACTIVATE_RETENTION_ENABLED === "true" &&
    process.env.QUICK_ACTIVATE_RETENTION_APPROVED_POLICY === QUICK_ACTIVATE_RETENTION_POLICY.id;
}
function batchSize(value = 50) {
  if (!Number.isInteger(value) || value < 1 || value > QUICK_ACTIVATE_RETENTION_POLICY.maxBatch) fail("QUICK_ACTIVATE_INVALID_BATCH");
  return value;
}
function cursor(value = 0) { if (!Number.isSafeInteger(value) || value < 0 || value > 2147483647) fail("QUICK_ACTIVATE_INVALID_CURSOR"); return value; }
function expired(date: Date | null | undefined, now: Date, days = 0) {
  return date instanceof Date && Number.isFinite(date.getTime()) && date.getTime() + days * DAY <= now.getTime();
}
/** Never silently claim a lock when an adapter cannot provide it. */
function locked(query: any): any {
  if (typeof query.for !== "function") fail("QUICK_ACTIVATE_ROW_LOCK_REQUIRED");
  return query.for("update");
}
const holdAction = "quick_activate.retention_hold";
const releaseAction = "quick_activate.retention_release";
type RetentionEntity = "quickActivateRequest" | "acquisitionEvent";
async function isHeld(tx: any, entityType: RetentionEntity, entityId: number): Promise<boolean> {
  const rows = await tx.select().from(auditLog).where(and(eq(auditLog.entityType, entityType),
    eq(auditLog.entityId, entityId), inArray(auditLog.action, [holdAction, releaseAction]))).orderBy(desc(auditLog.id)).limit(1);
  if (!rows.length) return false;
  let data: any; try { data = JSON.parse(rows[0].newValue); } catch { fail("QUICK_ACTIVATE_HOLD_UNRESOLVED"); }
  if (data?.policy !== QUICK_ACTIVATE_RETENTION_POLICY.id || typeof data?.active !== "boolean" ||
      data.active !== (rows[0].action === holdAction)) fail("QUICK_ACTIVATE_HOLD_UNRESOLVED");
  return data.active;
}
/** Append-only legal hold receipt; row lock serializes hold and cleanup writers.
 * No free-text reason, PII snapshot, credential, email, address or token in audit. */
export async function setQuickActivateRetentionHold(db: any, input: {
  authorization: QuickActivateHoldAuthorization; entityType: RetentionEntity; entityId: number;
  active: boolean; reason: "legal" | "financial" | "dispute" | "restriction";
}, options: QuickActivateRetentionExecution = {}) {
  assertAuthorization(input.authorization);
  if (input.authorization.kind !== "admin" || !validId(input.entityId) || typeof input.active !== "boolean" ||
      !["legal", "financial", "dispute", "restriction"].includes(input.reason)) fail("QUICK_ACTIVATE_INVALID_HOLD");
  if (!quickActivateRetentionExecutionEnabled(options)) return { status: "disabled" as const };
  const table = input.entityType === "quickActivateRequest" ? quickActivateRequests :
    input.entityType === "acquisitionEvent" ? acquisitionEvents : null;
  if (!table) fail("QUICK_ACTIVATE_INVALID_HOLD");
  return db.transaction(async (tx: any) => {
    const [row] = await locked(tx.select({ id: table.id }).from(table).where(eq(table.id, input.entityId))).limit(1);
    if (!row) fail("QUICK_ACTIVATE_HOLD_ENTITY_NOT_FOUND");
    if (await isHeld(tx, input.entityType, input.entityId) === input.active) return { status: "unchanged" as const };
    await writeCriticalAudit(tx, { actorUserId: input.authorization.userId, action: input.active ? holdAction : releaseAction,
      entityType: input.entityType, entityId: input.entityId,
      newValue: { policy: QUICK_ACTIVATE_RETENTION_POLICY.id, active: input.active, reason: input.reason } });
    return { status: "recorded" as const };
  });
}
async function receipt(tx: any, rowId: number | null, operation: string, counts: Record<string, number>, actorUserId: number | null = null,
  actionOperation = operation) {
  await writeCriticalAudit(tx, { actorUserId, action: `quick_activate.${actionOperation}`, entityType: "quickActivateRequest", entityId: rowId,
    newValue: { policy: QUICK_ACTIVATE_RETENTION_POLICY.id, operation, ...counts } });
}
const PRIVATE_FIELDS = ["email", "firstName", "lastName", "addressJson", "normalizedAddressKey", "payloadHash", "tokenHash", "campaignId", "funnelId", "sentAt"] as const;
export function quickActivatePrivateFieldsAbsent(row: RequestRow): boolean {
  return PRIVATE_FIELDS.every(field => row[field] === null) &&
    [row.pilotParticipantHash, row.pilotInviteHash, row.pilotCapabilityHash, row.pilotRequestKey].every(value => value === null) &&
    row.analyticsConsent === false && row.followupConsent === false;
}
/** Nullable representation required; original consent/audit and genuine FK
 * bindings are preserved. No fake hash/name/address or fabricated subject ID. */
function privatePatch(row: RequestRow, now: Date, erase: boolean) {
  const replayExpired = expired(row.createdAt, now, QUICK_ACTIVATE_RETENTION_POLICY.replayDays);
  const clearMeasurement = erase || replayExpired || !row.analyticsConsent;
  return { email: null, firstName: null, lastName: null, addressJson: null, normalizedAddressKey: null,
    payloadHash: null, tokenHash: null, campaignId: clearMeasurement ? null : row.campaignId,
    funnelId: clearMeasurement ? null : row.funnelId, sentAt: null,
    pilotParticipantHash: null, pilotInviteHash: null, pilotCapabilityHash: null, pilotRequestKey: null,
    analyticsConsent: clearMeasurement ? false : row.analyticsConsent, followupConsent: erase ? false : row.followupConsent,
    deliveryStatus: "failed" as const, requestKey: replayExpired ? null : row.requestKey };
}
/** A client funnel ID is NOT subject provenance. Delete only a uniquely
 * request-scoped funnel; a shared/oversized/held scope blocks erasure. */
async function requestEvents(tx: any, row: RequestRow, strict: boolean): Promise<EventRow[] | null> {
  if (!row.funnelId) return [];
  const peers = await locked(tx.select({ id: quickActivateRequests.id }).from(quickActivateRequests)
    .where(eq(quickActivateRequests.funnelId, row.funnelId)).orderBy(asc(quickActivateRequests.id))).limit(2);
  if (peers.length !== 1 || peers[0].id !== row.id) {
    if (strict) fail("QUICK_ACTIVATE_EVENT_SCOPE_AMBIGUOUS"); return null;
  }
  const rows = await locked(tx.select().from(acquisitionEvents).where(eq(acquisitionEvents.funnelId, row.funnelId))
    .orderBy(asc(acquisitionEvents.id))).limit(QUICK_ACTIVATE_RETENTION_POLICY.maxEventsPerRequest + 1);
  if (rows.length > QUICK_ACTIVATE_RETENTION_POLICY.maxEventsPerRequest) {
    if (strict) fail("QUICK_ACTIVATE_EVENT_BATCH_EXCEEDED"); return null;
  }
  for (const event of rows) if (await isHeld(tx, "acquisitionEvent", event.id)) {
    if (strict) fail("QUICK_ACTIVATE_RETENTION_HELD"); return null;
  }
  return rows;
}
async function removeEvents(tx: any, rows: EventRow[]) {
  for (const row of rows) await tx.delete(acquisitionEvents).where(eq(acquisitionEvents.id, row.id));
  return rows.length;
}
async function eventEvidenceHeld(tx: any, event: EventRow) {
  if (await isHeld(tx, "acquisitionEvent", event.id)) return true;
  // Conservative preservation, NOT resident provenance: a legal request hold
  // also protects potentially associated first-party evidence. Too many peers
  // means unresolved scope, never permission to delete.
  const peers = await locked(tx.select({ id: quickActivateRequests.id }).from(quickActivateRequests)
    .where(eq(quickActivateRequests.funnelId, event.funnelId)).orderBy(asc(quickActivateRequests.id)))
    .limit(QUICK_ACTIVATE_RETENTION_POLICY.maxSubjectRequests + 1);
  if (peers.length > QUICK_ACTIVATE_RETENTION_POLICY.maxSubjectRequests) return true;
  for (const row of peers) if (await isHeld(tx, "quickActivateRequest", row.id)) return true;
  return false;
}
/** Called INSIDE the existing authorized erasure transaction. Does not create
 * an account intent, delete an account, mutate membership or open quarantine. */
export async function eraseQuickActivatePrivateForSubject(tx: any, userId: number,
  options: QuickActivateRetentionExecution = {}): Promise<{ requests: number; events: number }> {
  if (!validId(userId)) fail("QUICK_ACTIVATE_SUBJECT_REQUIRED");
  const rows: RequestRow[] = await locked(tx.select().from(quickActivateRequests).where(eq(quickActivateRequests.userId, userId))
    .orderBy(asc(quickActivateRequests.id))).limit(QUICK_ACTIVATE_RETENTION_POLICY.maxSubjectRequests + 1);
  if (!rows.length) return { requests: 0, events: 0 };
  if (!quickActivateRetentionExecutionEnabled(options)) fail("QUICK_ACTIVATE_RETENTION_DISABLED");
  if (rows.length > QUICK_ACTIVATE_RETENTION_POLICY.maxSubjectRequests) fail("QUICK_ACTIVATE_SUBJECT_BATCH_EXCEEDED");
  const now = nowFor(options); let requests = 0; let events = 0;
  for (const row of rows) {
    if (row.pilotLedger) fail("QUICK_ACTIVATE_LEDGER_NOT_RESIDENT_SCOPE");
    if (await isHeld(tx, "quickActivateRequest", row.id)) fail("QUICK_ACTIVATE_RETENTION_HELD");
    const dueKey = row.requestKey !== null && expired(row.createdAt, now, QUICK_ACTIVATE_RETENTION_POLICY.replayDays);
    if (quickActivatePrivateFieldsAbsent(row) && !dueKey) continue;
    events += await removeEvents(tx, (await requestEvents(tx, row, true))!);
    await tx.update(quickActivateRequests).set(privatePatch(row, now, true)).where(and(eq(quickActivateRequests.id, row.id), eq(quickActivateRequests.userId, userId)));
    requests++;
    await receipt(tx, row.id, "privacy_scrub", { requests: 1, events });
  }
  return { requests, events };
}
export async function verifyQuickActivatePrivateAbsentForSubject(db: any, userId: number): Promise<boolean> {
  if (!validId(userId)) fail("QUICK_ACTIVATE_SUBJECT_REQUIRED");
  const rows: RequestRow[] = await db.select().from(quickActivateRequests).where(eq(quickActivateRequests.userId, userId))
    .orderBy(asc(quickActivateRequests.id)).limit(QUICK_ACTIVATE_RETENTION_POLICY.maxSubjectRequests + 1);
  if (rows.length > QUICK_ACTIVATE_RETENTION_POLICY.maxSubjectRequests) return false;
  return rows.every(row => !row.pilotLedger && quickActivatePrivateFieldsAbsent(row));
}
/** Finite keyset scan: at most batchSize requests AND batchSize events per call.
 * Caller stores cursors and starts a new sweep at zero; held rows are not lost.
 * All writes + required evidence commit together. Dry-run writes nothing. */
type RetentionBatchInput = QuickActivateRetentionExecution & {
  batchSize?: number; afterRequestId?: number; afterEventId?: number; dryRun?: boolean;
};
export async function runQuickActivateRetentionBatch(db: any, input: RetentionBatchInput = {}) {
  return runRetentionBatch(db, input);
}
async function runRetentionBatch(db: any, input: RetentionBatchInput,
  scheduleOperation?: string): Promise<QuickActivateRetentionSummary> {
  const limit = batchSize(input.batchSize); const afterRequestId = cursor(input.afterRequestId); const afterEventId = cursor(input.afterEventId);
  const now = nowFor(input);
  const result: QuickActivateRetentionSummary = { status: "disabled", policy: QUICK_ACTIVATE_RETENTION_POLICY.id,
    examinedRequests: 0, examinedEvents: 0, deletedRequests: 0, minimizedRequests: 0, deletedEvents: 0, held: 0,
    nextRequestId: afterRequestId, nextEventId: afterEventId };
  if (!input.dryRun && !quickActivateRetentionExecutionEnabled(input)) return result;
  result.status = input.dryRun ? "dry_run" : "completed";
  return db.transaction(async (tx: any) => {
    const rows: RequestRow[] = await locked(tx.select().from(quickActivateRequests).where(gt(quickActivateRequests.id, afterRequestId))
      .orderBy(asc(quickActivateRequests.id))).limit(limit);
    for (const row of rows) {
      result.examinedRequests++; result.nextRequestId = row.id;
      // Internal hash-only quota rows are NOT resident requests, even though
      // userId is NULL. Keep the full active window, then remove pseudonyms.
      // Minimal window/counter/time evidence gets another proposed 90d; holds
      // preserve it, and the policy never fabricates an account binding.
      if (row.pilotLedger) {
        if (!expired(row.expiresAt, now)) continue;
        if (await isHeld(tx, "quickActivateRequest", row.id)) { result.held++; continue; }
        if (expired(row.expiresAt, now, QUICK_ACTIVATE_RETENTION_POLICY.replayDays)) {
          if (!input.dryRun) await tx.delete(quickActivateRequests).where(eq(quickActivateRequests.id, row.id));
          result.deletedRequests++;
        } else {
          const patch = { ...privatePatch(row, now, true), requestKey: null };
          if (Object.entries(patch).every(([key, value]) => (row as any)[key] === value)) continue;
          if (!input.dryRun) await tx.update(quickActivateRequests).set(patch).where(eq(quickActivateRequests.id, row.id));
          result.minimizedRequests++;
        }
        continue;
      }
      const unboundDue = row.userId === null && row.propertyId === null && row.confirmedAt === null && row.status === "requested" &&
        expired(row.createdAt, now, QUICK_ACTIVATE_RETENTION_POLICY.unboundRequestDays);
      const confirmedDue = row.userId !== null && row.confirmedAt !== null && expired(row.expiresAt, now);
      if (!unboundDue && !confirmedDue) continue;
      if (await isHeld(tx, "quickActivateRequest", row.id)) { result.held++; continue; }
      // Marketing events have their own 90d policy; normal minimization never
      // erases young events. Their anonymous TTL does not create a user binding.
      if (unboundDue) {
        if (!input.dryRun) await tx.delete(quickActivateRequests).where(eq(quickActivateRequests.id, row.id));
        result.deletedRequests++;
      } else {
        const patch = privatePatch(row, now, false);
        if (Object.entries(patch).every(([key, value]) => (row as any)[key] === value)) continue;
        if (!input.dryRun) await tx.update(quickActivateRequests).set(patch).where(eq(quickActivateRequests.id, row.id));
        result.minimizedRequests++;
      }
    }
    const events: EventRow[] = await locked(tx.select().from(acquisitionEvents).where(and(gt(acquisitionEvents.id, afterEventId),
      lte(acquisitionEvents.createdAt, new Date(now.getTime() - QUICK_ACTIVATE_RETENTION_POLICY.eventDays * DAY))))
      .orderBy(asc(acquisitionEvents.id))).limit(limit);
    for (const event of events) {
      result.examinedEvents++; result.nextEventId = event.id;
      if (await eventEvidenceHeld(tx, event)) { result.held++; continue; }
      if (!input.dryRun) await tx.delete(acquisitionEvents).where(eq(acquisitionEvents.id, event.id));
      result.deletedEvents++;
    }
    if (!input.dryRun) {
      await receipt(tx, null, "retention_batch", { requestsDeleted: result.deletedRequests,
        requestsMinimized: result.minimizedRequests, eventsDeleted: result.deletedEvents,
        // End-of-page resets start a future sweep; held and young rows are
        // reconsidered. Cursor is committed WITH writes, never supplied by HTTP.
        nextRequestId: rows.length < limit ? 0 : result.nextRequestId,
        nextEventId: events.length < limit ? 0 : result.nextEventId }, null, scheduleOperation);
    }
    return result;
  });
}
/** Native callback continuation comes from a minimal committed appDB receipt.
 * Concurrent callbacks may reread a page: FOR UPDATE, NULL tombstones and
 * idempotent deletions make that safe. Missing/corrupt cursor fails closed.
 * Audit is a restoreable projection, not the external erasure journal. */
export async function runScheduledQuickActivateRetentionBatch(db: any,
  input: QuickActivateRetentionExecution & { batchSize?: number; taskUid: string }) {
  if (!quickActivateRetentionExecutionEnabled(input)) return runQuickActivateRetentionBatch(db, input);
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(input.taskUid)) fail("QUICK_ACTIVATE_CALLBACK_UNCONFIGURED");
  // A genuine hash of the authenticated schedule ID is a control key, NOT a
  // resident hash, recipient identity or fabricated request provenance.
  const operation = `sweep_${createHash("sha256").update(input.taskUid).digest("hex").slice(0, 32)}`;
  const rows = await db.select().from(auditLog).where(and(eq(auditLog.entityType, "quickActivateRequest"),
    eq(auditLog.action, `quick_activate.${operation}`))).orderBy(desc(auditLog.id)).limit(1);
  let afterRequestId = 0; let afterEventId = 0;
  if (rows.length) {
    let value: any; try { value = JSON.parse(rows[0].newValue); } catch { fail("QUICK_ACTIVATE_CURSOR_UNRESOLVED"); }
    if (value?.policy !== QUICK_ACTIVATE_RETENTION_POLICY.id || value.nextRequestId === undefined || value.nextEventId === undefined)
      fail("QUICK_ACTIVATE_CURSOR_UNRESOLVED");
    afterRequestId = cursor(value.nextRequestId); afterEventId = cursor(value.nextEventId);
  }
  return runRetentionBatch(db, { ...input, afterRequestId, afterEventId }, operation);
}
/** Optional consent withdrawal is separate from withdrawing an unconfirmed
 * request. Genuine resident userId is the ONLY account scope selector. */
export async function withdrawQuickActivation(db: any, input: {
  authorization: QuickActivatePrivacyAuthorization; followup?: boolean; analytics?: boolean; cancelUnconfirmed?: boolean;
  requestId?: number;
}, options: QuickActivateRetentionExecution = {}) {
  assertAuthorization(input.authorization);
  if (!input.followup && !input.analytics && !input.cancelUnconfirmed) fail("QUICK_ACTIVATE_WITHDRAWAL_EMPTY");
  if (input.requestId !== undefined && !validId(input.requestId)) fail("QUICK_ACTIVATE_INVALID_REQUEST_ID");
  if (!quickActivateRetentionExecutionEnabled(options)) return { status: "disabled" as const, requests: 0, events: 0 };
  const now = nowFor(options); const auth = input.authorization;
  return db.transaction(async (tx: any) => {
    const scope = auth.kind === "subject" ? eq(quickActivateRequests.userId, auth.userId) : eq(quickActivateRequests.tokenHash, auth.tokenHash);
    const rows: RequestRow[] = await locked(tx.select().from(quickActivateRequests).where(input.requestId === undefined ? scope :
      and(scope, eq(quickActivateRequests.id, input.requestId))).orderBy(asc(quickActivateRequests.id)))
      .limit(QUICK_ACTIVATE_RETENTION_POLICY.maxSubjectRequests + 1);
    if (!rows.length) fail("QUICK_ACTIVATE_WITHDRAWAL_SCOPE_NOT_FOUND");
    if (rows.length > QUICK_ACTIVATE_RETENTION_POLICY.maxSubjectRequests) fail("QUICK_ACTIVATE_SUBJECT_BATCH_EXCEEDED");
    let changed = 0; let events = 0; let eventScopeBlocked = false;
    for (const row of rows) {
      if (row.pilotLedger) fail("QUICK_ACTIVATE_WITHDRAWAL_SCOPE_NOT_FOUND");
      const unbound = row.userId === null && row.propertyId === null && row.confirmedAt === null && row.status === "requested";
      if (auth.kind === "request_token" && (!unbound || row.deliveryStatus !== "sent" || expired(row.expiresAt, now)))
        fail("QUICK_ACTIVATE_WITHDRAWAL_TOKEN_INVALID");
      if (input.cancelUnconfirmed && !unbound) fail("QUICK_ACTIVATE_WITHDRAWAL_CONFIRMED");
      let patch: Record<string, unknown> = {};
      if (input.followup) patch.followupConsent = false;
      if (input.analytics) {
        patch.analyticsConsent = false;
        const scoped = await isHeld(tx, "quickActivateRequest", row.id) ? null : await requestEvents(tx, row, false);
        if (scoped === null) eventScopeBlocked = true;
        else { events += await removeEvents(tx, scoped); patch.funnelId = null; patch.campaignId = null; }
      }
      // Holds preserve legal/private evidence, not permission for optional use.
      // Withdrawal flags and its receipt are still recorded under a hold.
      if (input.cancelUnconfirmed) {
        if (await isHeld(tx, "quickActivateRequest", row.id)) fail("QUICK_ACTIVATE_RETENTION_HELD");
        events += await removeEvents(tx, (await requestEvents(tx, row, true))!);
        patch = { ...patch, ...privatePatch(row, now, true) };
      }
      if (Object.entries(patch).every(([key, value]) => (row as any)[key] === value)) continue;
      await tx.update(quickActivateRequests).set(patch).where(and(eq(quickActivateRequests.id, row.id), scope)); changed++;
      await receipt(tx, row.id, "withdrawal", { followup: Number(!!input.followup), analytics: Number(!!input.analytics),
        cancelled: Number(!!input.cancelUnconfirmed) }, auth.kind === "subject" ? auth.userId : null);
    }
    if (input.followup && auth.kind === "subject") {
      // Stop operational contact permission while retaining grantedAt and all
      // privacy_notice/terms_acceptance history. No e-mail/staff identity join.
      const consentRows = await locked(tx.select().from(consents).where(and(eq(consents.userId, auth.userId),
        eq(consents.consentType, "quick_activate_followup"), eq(consents.granted, true))))
        .limit(QUICK_ACTIVATE_RETENTION_POLICY.maxSubjectRequests + 1);
      if (consentRows.length > QUICK_ACTIVATE_RETENTION_POLICY.maxSubjectRequests) fail("QUICK_ACTIVATE_SUBJECT_BATCH_EXCEEDED");
      for (const row of consentRows) await tx.update(consents).set({ granted: false, revokedAt: now }).where(eq(consents.id, row.id));
      if (consentRows.length) await receipt(tx, null, "withdrawal_consent", { revoked: consentRows.length }, auth.userId);
    }
    return { status: "completed" as const, requests: changed, events, eventScopeBlocked };
  });
}

/** Native scheduler identity is NOT an application session or a body taskUid.
 * Parent mounts POST /api/scheduled/quick-activate-retention; no registration. */
export async function authenticateQuickActivateRetentionCallback(cookieHeader: string | undefined, options: {
  secret?: string; projectId?: string; oauthApiUrl?: string; expectedTaskUid?: string;
  fetch?: typeof fetch; now?: Date;
} = {}): Promise<{ taskUid: string }> {
  const secret = options.secret ?? process.env.MANUS_JWT_SECRET;
  const projectId = options.projectId ?? process.env.MANUS_PROJECT_ID;
  const api = options.oauthApiUrl ?? process.env.MANUS_OAUTH_API_URL;
  const expected = options.expectedTaskUid ?? process.env.QUICK_ACTIVATE_RETENTION_TASK_UID;
  if (!secret || secret.length < 32 || !projectId || !api || !expected) fail("QUICK_ACTIVATE_CALLBACK_UNCONFIGURED");
  let url: URL; try { url = new URL(api); } catch { fail("QUICK_ACTIVATE_CALLBACK_UNCONFIGURED"); }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) fail("QUICK_ACTIVATE_CALLBACK_UNCONFIGURED");
  const tokens = (cookieHeader ?? "").split(";").map(value => value.trim()).filter(value => value.startsWith("app_session_id="));
  if (tokens.length !== 1) fail("QUICK_ACTIVATE_CALLBACK_UNAUTHORIZED");
  const token = tokens[0].slice("app_session_id=".length);
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), { algorithms: ["HS256"], currentDate: options.now });
    if (typeof payload.openId !== "string" || !payload.openId.startsWith("cron_") || payload.appId !== projectId ||
        typeof payload.exp !== "number") fail("QUICK_ACTIVATE_CALLBACK_UNAUTHORIZED");
    const response = await (options.fetch ?? fetch)(`${url.href.replace(/\/$/, "")}/webdev.v1.WebDevAuthPublicService/GetUserInfoWithJwt`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jwt_token: token, project_id: projectId }), signal: AbortSignal.timeout(5000), redirect: "error",
    });
    if (!response.ok) fail("QUICK_ACTIVATE_CALLBACK_UNAUTHORIZED");
    const identity = await response.json() as Record<string, unknown>;
    if (identity.openId !== payload.openId || identity.projectId !== projectId || identity.taskUid !== expected)
      fail("QUICK_ACTIVATE_CALLBACK_UNAUTHORIZED");
    return { taskUid: expected };
  } catch { fail("QUICK_ACTIVATE_CALLBACK_UNAUTHORIZED"); }
}
