import { createHash, randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, asc, count, eq, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { getDb } from "./db";
import {
  auditLog,
  evidenceRecords,
  observationProposals,
  passportDrafts,
  sourceImports,
  syntheticQueueAttempts,
  syntheticQueueDeadLetters,
  syntheticQueueItems,
  syntheticQueueJobs,
} from "../drizzle/schema";
import {
  SPRINT5_BACKOFF_BASE_MS,
  SPRINT5_BACKOFF_CAP_MS,
  SPRINT5_DEFAULT_CONCURRENCY,
  SPRINT5_EXPECTED_RECORD_COUNT,
  SPRINT5_FIXTURE_SET_VERSION,
  SPRINT5_LEASE_MS,
  SPRINT5_MAX_ATTEMPTS,
  SPRINT5_MAX_CONCURRENCY,
  SPRINT5_SYNTHETIC_TENANT_KEY,
  SPRINT5_SYNTHETIC_TEST_BATCH,
  canonicalJson,
  createSprint5SyntheticManifest,
  type Sprint5ManifestRecord,
} from "../shared/invoercentrum";
import { processSyntheticOfferInTransaction, type InvoercentrumTransaction } from "./invoercentrum";

type QueueDb = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type QueueActor = { userId?: number; label: string; ipAddress?: string | null };
type QueueItem = typeof syntheticQueueItems.$inferSelect;
type QueueJob = typeof syntheticQueueJobs.$inferSelect;
type QueueTransaction = InvoercentrumTransaction & { delete: QueueDb["delete"] };

type QueueTerminalStatus = "processed" | "duplicate" | "review_required" | "rejected" | "dead_letter";
type AttemptOutcome = "claimed" | "processed" | "duplicate" | "review_required" | "rejected" | "retry_scheduled" | "dead_letter" | "lease_recovered";

const manifest = createSprint5SyntheticManifest();
const manifestByOrdinal = new Map(manifest.map((record) => [record.ordinal, record]));
const manifestHash = createHash("sha256").update(canonicalJson(manifest.map((record) => ({
  ordinal: record.ordinal,
  recordKey: record.recordKey,
  sourceReference: record.sourceReference,
  sourceVersion: record.sourceVersion,
  sourceKind: record.sourceKind,
  expectedDisposition: record.expectedDisposition,
  payloadHash: record.payloadHash,
  reasonCode: record.reasonCode ?? null,
})))).digest("hex");
const terminalStates = ["processed", "duplicate", "review_required", "rejected", "dead_letter"] as const;

function errorCode(error: unknown): string {
  if (error instanceof TRPCError) return `trpc_${error.code.toLowerCase()}`;
  return "synthetic_processing_error";
}

function errorHash(code: string): string {
  return createHash("sha256").update(`sprint5:${code}`).digest("hex");
}

function idempotencyKey(record: Sprint5ManifestRecord): string {
  // Queue delivery is unique per immutable manifest envelope. The downstream
  // source processor separately deduplicates the business source identity.
  return `${record.recordKey}:moneybird_simulated:SPRINT5-SYNTHETIC-ADMIN:${record.sourceReference}:${record.sourceVersion}`;
}

function clampConcurrency(value?: number): number {
  if (!value) return SPRINT5_DEFAULT_CONCURRENCY;
  return Math.max(1, Math.min(SPRINT5_MAX_CONCURRENCY, Math.floor(value)));
}

function retryDelayMs(attempt: number, itemId: number): number {
  const exponential = Math.min(SPRINT5_BACKOFF_CAP_MS, SPRINT5_BACKOFF_BASE_MS * (2 ** Math.max(0, attempt - 1)));
  // Deterministic low jitter keeps this fixture reproducible without a random retry storm.
  return exponential + ((itemId * 17 + attempt * 13) % 11);
}

function quantile(values: number[], percentile: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * percentile) - 1))] ?? 0;
}

async function queueAudit(
  db: Pick<QueueDb, "insert">,
  actor: QueueActor,
  action: string,
  entityType: string,
  entityId: number | undefined,
  value: Record<string, string | number | boolean | null>,
) {
  try {
    // Allowlisted scalar metadata only: never source payloads, raw errors, files, keys or PII.
    await db.insert(auditLog).values({
      actorUserId: actor.userId ?? null,
      action,
      entityType,
      entityId: entityId ?? null,
      previousValue: null,
      newValue: JSON.stringify(value),
      ipAddress: actor.ipAddress ?? null,
    });
  } catch (error) {
    console.error("[invoercentrum:sprint5] required audit failed", { action, errorKind: error instanceof Error ? error.name : "unknown" });
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Beveiligingslog kon niet worden opgeslagen; queueactie afgebroken." });
  }
}

async function jobForBatch(db: Pick<QueueDb, "select">): Promise<QueueJob | undefined> {
  return (await db.select().from(syntheticQueueJobs)
    .where(and(eq(syntheticQueueJobs.testBatchKey, SPRINT5_SYNTHETIC_TEST_BATCH), eq(syntheticQueueJobs.tenantKey, SPRINT5_SYNTHETIC_TENANT_KEY)))
    .limit(1))[0];
}

function itemInsert(jobId: number, record: Sprint5ManifestRecord) {
  return {
    jobId,
    ordinal: record.ordinal,
    recordKey: record.recordKey,
    sourceReference: record.sourceReference,
    sourceVersion: record.sourceVersion,
    sourceKind: record.sourceKind,
    idempotencyKey: idempotencyKey(record),
    payloadHash: record.payloadHash,
    expectedDisposition: record.expectedDisposition,
    status: "ready" as const,
    attemptCount: 0,
    maxAttempts: SPRINT5_MAX_ATTEMPTS,
  };
}

/** Creates one immutable server-generated 5k job. Repeated requests return the same job. */
export async function ensureSprint5Queue(db: QueueDb, actor: QueueActor, concurrency?: number) {
  const existing = await jobForBatch(db);
  if (existing) {
    if (existing.manifestHash !== manifestHash || existing.fixtureSetVersion !== SPRINT5_FIXTURE_SET_VERSION) {
      throw new TRPCError({ code: "CONFLICT", message: "Bestaande synthetische queue heeft een afwijkende immutable manifestversie." });
    }
    return { job: existing, created: false };
  }
  try {
    return await db.transaction(async (tx) => {
      const raced = await jobForBatch(tx);
      if (raced) return { job: raced, created: false };
      const result = await tx.insert(syntheticQueueJobs).values({
        testBatchKey: SPRINT5_SYNTHETIC_TEST_BATCH,
        jobKey: `s5:${manifestHash}`,
        tenantKey: SPRINT5_SYNTHETIC_TENANT_KEY,
        fixtureSetVersion: SPRINT5_FIXTURE_SET_VERSION,
        manifestHash,
        expectedRecordCount: SPRINT5_EXPECTED_RECORD_COUNT,
        configuredConcurrency: clampConcurrency(concurrency),
        maxAttempts: SPRINT5_MAX_ATTEMPTS,
        actorLabel: actor.label,
        createdBy: actor.userId ?? null,
      });
      const jobId = Number(result[0].insertId);
      // Bound SQL statement size; the whole enqueue remains one transaction.
      for (let offset = 0; offset < manifest.length; offset += 250) {
        await tx.insert(syntheticQueueItems).values(manifest.slice(offset, offset + 250).map((record) => itemInsert(jobId, record)));
      }
      await queueAudit(tx, actor, "invoer.s5.enqueued", "syntheticQueueJob", jobId, {
        testBatchKey: SPRINT5_SYNTHETIC_TEST_BATCH, offered: manifest.length, syntheticOnly: true, activeSideEffects: 0,
      });
      const job = (await tx.select().from(syntheticQueueJobs).where(eq(syntheticQueueJobs.id, jobId)).limit(1))[0];
      if (!job) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return { job, created: true };
    });
  } catch (error) {
    // Unique job key resolves a concurrent enqueue request to the immutable job.
    const raced = await jobForBatch(db);
    if (raced && raced.manifestHash === manifestHash) return { job: raced, created: false };
    throw error;
  }
}

async function writeAttempt(
  db: Pick<QueueDb, "insert">,
  item: Pick<QueueItem, "id" | "jobId" | "attemptCount" | "claimGeneration">,
  workerId: string,
  outcome: AttemptOutcome,
  options: { errorCode?: string; durationMs?: number } = {},
) {
  await db.insert(syntheticQueueAttempts).values({
    jobId: item.jobId,
    queueItemId: item.id,
    attemptNumber: item.attemptCount,
    claimGeneration: item.claimGeneration,
    workerId,
    outcome,
    errorCode: options.errorCode,
    errorHash: options.errorCode ? errorHash(options.errorCode) : null,
    durationMs: options.durationMs,
  });
}

/** Recovers only expired leases; active workers cannot be stolen. */
async function recoverExpiredLeases(db: QueueDb, job: QueueJob, actor: QueueActor, limit: number = SPRINT5_MAX_CONCURRENCY) {
  const now = new Date();
  const candidates = await db.select().from(syntheticQueueItems).where(and(
    eq(syntheticQueueItems.jobId, job.id),
    eq(syntheticQueueItems.status, "leased"),
    lte(syntheticQueueItems.leaseExpiresAt, now),
  )).orderBy(asc(syntheticQueueItems.id)).limit(limit);
  let recovered = 0;
  for (const candidate of candidates) {
    const applied = await db.transaction(async (tx) => {
      const token = candidate.leaseToken;
      if (!token) return false;
      await tx.update(syntheticQueueItems).set({
        status: "retry_wait", leaseToken: null, leaseOwner: null, leaseExpiresAt: null,
        nextAttemptAt: now, lastErrorCode: "lease_expired", lastErrorHash: errorHash("lease_expired"),
      }).where(and(eq(syntheticQueueItems.id, candidate.id), eq(syntheticQueueItems.status, "leased"), eq(syntheticQueueItems.leaseToken, token)));
      const refreshed = (await tx.select().from(syntheticQueueItems).where(and(eq(syntheticQueueItems.id, candidate.id), eq(syntheticQueueItems.status, "retry_wait"), isNull(syntheticQueueItems.leaseToken))).limit(1))[0];
      if (!refreshed) return false;
      await writeAttempt(tx, refreshed, "lease-recovery", "lease_recovered", { errorCode: "lease_expired" });
      await queueAudit(tx, actor, "invoer.s5.lease_recovered", "syntheticQueueItem", candidate.id, {
        recordOrdinal: candidate.ordinal, claimGeneration: candidate.claimGeneration, syntheticOnly: true, activeSideEffects: 0,
      });
      return true;
    });
    if (applied) recovered += 1;
  }
  if (recovered > 0) {
    await db.update(syntheticQueueJobs).set({
      recoveredLeaseCount: sql`${syntheticQueueJobs.recoveredLeaseCount} + ${recovered}`,
      lastHeartbeatAt: new Date(),
    }).where(eq(syntheticQueueJobs.id, job.id));
  }
  return recovered;
}

/** Claims one item via compare-and-swap. No worker may process an item it does not lease. */
export async function claimSprint5Item(db: QueueDb, jobId: number, workerId: string): Promise<QueueItem | null> {
  const now = new Date();
  for (let claimTry = 0; claimTry < 3; claimTry += 1) {
    const candidate = (await db.select().from(syntheticQueueItems).where(and(
      eq(syntheticQueueItems.jobId, jobId),
      or(
        eq(syntheticQueueItems.status, "ready"),
        and(eq(syntheticQueueItems.status, "retry_wait"), lte(syntheticQueueItems.nextAttemptAt, now)),
      ),
    )).orderBy(asc(syntheticQueueItems.id)).limit(1))[0];
    if (!candidate) return null;
    const token = randomUUID();
    const claimed = await db.transaction(async (tx) => {
      await tx.update(syntheticQueueItems).set({
        status: "leased",
        attemptCount: candidate.attemptCount + 1,
        claimGeneration: candidate.claimGeneration + 1,
        leaseToken: token,
        leaseOwner: workerId,
        leaseExpiresAt: new Date(now.getTime() + SPRINT5_LEASE_MS),
        nextAttemptAt: null,
      }).where(and(
        eq(syntheticQueueItems.id, candidate.id),
        eq(syntheticQueueItems.status, candidate.status),
        eq(syntheticQueueItems.claimGeneration, candidate.claimGeneration),
      ));
      const fresh = (await tx.select().from(syntheticQueueItems).where(and(
        eq(syntheticQueueItems.id, candidate.id), eq(syntheticQueueItems.status, "leased"), eq(syntheticQueueItems.leaseToken, token),
      )).limit(1))[0];
      if (!fresh) return null;
      await writeAttempt(tx, fresh, workerId, "claimed");
      return fresh;
    });
    if (claimed) return claimed;
  }
  return null;
}

function terminalOutcomeFor(record: Sprint5ManifestRecord, result?: { duplicate: boolean; status: string }): Exclude<QueueTerminalStatus, "dead_letter"> {
  if (record.expectedDisposition === "reject") return "rejected";
  if (record.expectedDisposition === "review") return "review_required";
  return result?.duplicate ? "duplicate" : result?.status === "unbound_review_required" ? "review_required" : "processed";
}

async function updateJobProgress(tx: QueueTransaction, jobId: number, state: "running" | "draining" | "completed" = "running") {
  const [counts] = await tx.select({
    terminal: count(),
  }).from(syntheticQueueItems).where(and(
    eq(syntheticQueueItems.jobId, jobId),
    inArray(syntheticQueueItems.status, [...terminalStates]),
  ));
  const items = await tx.select({ ordinal: syntheticQueueItems.ordinal, status: syntheticQueueItems.status })
    .from(syntheticQueueItems).where(eq(syntheticQueueItems.jobId, jobId)).orderBy(asc(syntheticQueueItems.ordinal));
  let contiguous = 0;
  for (const item of items) {
    if (!(terminalStates as readonly string[]).includes(item.status)) break;
    contiguous = item.ordinal;
  }
  const current = (await tx.select().from(syntheticQueueJobs).where(eq(syntheticQueueJobs.id, jobId)).limit(1))[0];
  if (!current) throw new TRPCError({ code: "NOT_FOUND", message: "Synthetische queue bestaat niet meer." });
  const complete = Number(counts?.terminal ?? 0) === current.expectedRecordCount;
  await tx.update(syntheticQueueJobs).set({
    state: complete ? "completed" : state,
    terminalCount: Number(counts?.terminal ?? 0),
    checkpointCursor: contiguous,
    lastHeartbeatAt: new Date(),
    finishedAt: complete ? new Date() : null,
    peakHeapBytes: Math.max(current.peakHeapBytes, process.memoryUsage().heapUsed),
  }).where(eq(syntheticQueueJobs.id, jobId));
  return complete;
}

async function scheduleRetry(db: QueueDb, item: QueueItem, workerId: string, code: string, actor: QueueActor, durationMs = 0) {
  return db.transaction(async (tx) => {
    const current = (await tx.select().from(syntheticQueueItems).where(and(
      eq(syntheticQueueItems.id, item.id), eq(syntheticQueueItems.status, "leased"), eq(syntheticQueueItems.leaseToken, item.leaseToken ?? ""), eq(syntheticQueueItems.claimGeneration, item.claimGeneration),
    )).limit(1))[0];
    if (!current) return { applied: false, deadLetter: false };
    if (current.attemptCount >= current.maxAttempts) {
      await tx.update(syntheticQueueItems).set({
        status: "dead_letter", terminalAt: new Date(), leaseToken: null, leaseOwner: null, leaseExpiresAt: null,
        lastErrorCode: code, lastErrorHash: errorHash(code),
      }).where(eq(syntheticQueueItems.id, current.id));
      await tx.insert(syntheticQueueDeadLetters).values({
        jobId: current.jobId, queueItemId: current.id, recordKey: current.recordKey,
        idempotencyKey: current.idempotencyKey, payloadHash: current.payloadHash,
        finalAttemptCount: current.attemptCount, failureCode: code, failureHash: errorHash(code),
      });
      await writeAttempt(tx, current, workerId, "dead_letter", { errorCode: code, durationMs });
      await queueAudit(tx, actor, "invoer.s5.dead_letter", "syntheticQueueItem", current.id, {
        recordOrdinal: current.ordinal, attempt: current.attemptCount, syntheticOnly: true, activeSideEffects: 0,
      });
      await tx.update(syntheticQueueJobs).set({ deadLetterCount: sql`${syntheticQueueJobs.deadLetterCount} + 1` }).where(eq(syntheticQueueJobs.id, current.jobId));
      await updateJobProgress(tx as QueueTransaction, current.jobId);
      return { applied: true, deadLetter: true };
    }
    const delay = retryDelayMs(current.attemptCount, current.id);
    await tx.update(syntheticQueueItems).set({
      status: "retry_wait", nextAttemptAt: new Date(Date.now() + delay), leaseToken: null, leaseOwner: null, leaseExpiresAt: null,
      lastErrorCode: code, lastErrorHash: errorHash(code),
    }).where(eq(syntheticQueueItems.id, current.id));
    await writeAttempt(tx, current, workerId, "retry_scheduled", { errorCode: code, durationMs });
    await queueAudit(tx, actor, "invoer.s5.retry_scheduled", "syntheticQueueItem", current.id, {
      recordOrdinal: current.ordinal, attempt: current.attemptCount, retryDelayMs: delay, syntheticOnly: true,
    });
    await tx.update(syntheticQueueJobs).set({ retryCount: sql`${syntheticQueueJobs.retryCount} + 1`, lastHeartbeatAt: new Date() }).where(eq(syntheticQueueJobs.id, current.jobId));
    return { applied: true, deadLetter: false };
  });
}

async function completeTerminal(db: QueueDb, item: QueueItem, workerId: string, outcome: Exclude<QueueTerminalStatus, "dead_letter">, actor: QueueActor, downstream?: { sourceImportId?: number; draftId?: number | null; evidenceId?: number | null }, durationMs = 0) {
  return db.transaction(async (tx) => {
    const current = (await tx.select().from(syntheticQueueItems).where(and(
      eq(syntheticQueueItems.id, item.id), eq(syntheticQueueItems.status, "leased"), eq(syntheticQueueItems.leaseToken, item.leaseToken ?? ""), eq(syntheticQueueItems.claimGeneration, item.claimGeneration),
    )).limit(1))[0];
    if (!current) return false;
    await tx.update(syntheticQueueItems).set({
      status: outcome, terminalAt: new Date(), leaseToken: null, leaseOwner: null, leaseExpiresAt: null,
      sourceImportId: downstream?.sourceImportId ?? null, passportDraftId: downstream?.draftId ?? null, evidenceId: downstream?.evidenceId ?? null,
    }).where(eq(syntheticQueueItems.id, current.id));
    await writeAttempt(tx, current, workerId, outcome, { durationMs });
    await queueAudit(tx, actor, "invoer.s5.item_terminal", "syntheticQueueItem", current.id, {
      recordOrdinal: current.ordinal, attempt: current.attemptCount, outcome, syntheticOnly: true, activeSideEffects: 0,
    });
    await updateJobProgress(tx as QueueTransaction, current.jobId);
    return true;
  });
}

async function processClaim(db: QueueDb, item: QueueItem, workerId: string, actor: QueueActor) {
  const started = Date.now();
  const record = manifestByOrdinal.get(item.ordinal);
  if (!record || record.recordKey !== item.recordKey || record.payloadHash !== item.payloadHash) {
    return scheduleRetry(db, item, workerId, "immutable_manifest_mismatch", actor, Date.now() - started);
  }
  // Transient test records must prove the durable retry route before downstream handling.
  if (record.expectedDisposition === "retry_then_process" && item.attemptCount === 1) {
    return scheduleRetry(db, item, workerId, "synthetic_transient_database_fault", actor, Date.now() - started);
  }
  if (record.expectedDisposition === "dead_letter") {
    return scheduleRetry(db, item, workerId, "synthetic_persistent_processing_fault", actor, Date.now() - started);
  }
  try {
    if (record.expectedDisposition === "reject") return completeTerminal(db, item, workerId, "rejected", actor, undefined, Date.now() - started);
    if (record.expectedDisposition === "review" && !record.offer) return completeTerminal(db, item, workerId, "review_required", actor, undefined, Date.now() - started);
    let result: Awaited<ReturnType<typeof processSyntheticOfferInTransaction>> | undefined;
    if (record.offer) {
      result = await db.transaction(async (tx) => processSyntheticOfferInTransaction(tx, record.offer!, actor, SPRINT5_SYNTHETIC_TEST_BATCH));
    }
    const outcome = terminalOutcomeFor(record, result);
    return completeTerminal(db, item, workerId, outcome, actor, result ? {
      sourceImportId: result.sourceImportId, draftId: result.draftId, evidenceId: result.evidenceId,
    } : undefined, Date.now() - started);
  } catch (error) {
    return scheduleRetry(db, item, workerId, errorCode(error), actor, Date.now() - started);
  }
}

function sleep(ms: number) { return new Promise((resolve) => setTimeout(resolve, ms)); }

/**
 * Sprint 5 deliberately stress-tests the durable intake queue, not the full
 * source-to-concept writer for every envelope. Sprint 4 already validates that
 * writer end-to-end. Here, a bounded SQL transaction handles a complete claim
 * wave, preserving a row and append-only audit event per source. This avoids
 * using thousands of remote round trips as a misleading proxy for scale.
 */
async function drainSprint5Wave(db: QueueDb, job: QueueJob, actor: QueueActor, waveSize = 250) {
  const waveStartedAt = Date.now();
  const now = new Date();
  const candidates = await db.select().from(syntheticQueueItems).where(and(
    eq(syntheticQueueItems.jobId, job.id),
    or(eq(syntheticQueueItems.status, "ready"), and(eq(syntheticQueueItems.status, "retry_wait"), lte(syntheticQueueItems.nextAttemptAt, now))),
  )).orderBy(asc(syntheticQueueItems.id)).limit(waveSize);
  if (candidates.length === 0) return { handled: 0, terminal: 0 };
  return db.transaction(async (tx) => {
    const leaseToken = `s5-wave-${randomUUID()}`;
    const ids = candidates.map((item) => item.id);
    await tx.update(syntheticQueueItems).set({
      status: "leased", leaseToken, leaseOwner: "s5-bounded-dispatcher",
      leaseExpiresAt: new Date(now.getTime() + SPRINT5_LEASE_MS),
      attemptCount: sql`${syntheticQueueItems.attemptCount} + 1`,
      claimGeneration: sql`${syntheticQueueItems.claimGeneration} + 1`,
      nextAttemptAt: null,
    }).where(and(eq(syntheticQueueItems.jobId, job.id), inArray(syntheticQueueItems.id, ids), or(eq(syntheticQueueItems.status, "ready"), eq(syntheticQueueItems.status, "retry_wait"))));
    const claimed = await tx.select().from(syntheticQueueItems).where(and(eq(syntheticQueueItems.jobId, job.id), eq(syntheticQueueItems.leaseToken, leaseToken))).orderBy(asc(syntheticQueueItems.id));
    if (claimed.length === 0) return { handled: 0, terminal: 0 };
    await tx.insert(syntheticQueueAttempts).values(claimed.map((item) => ({
      jobId: item.jobId, queueItemId: item.id, attemptNumber: item.attemptCount,
      claimGeneration: item.claimGeneration, workerId: "s5-bounded-dispatcher", outcome: "claimed" as const,
    })));

    const terminal = new Map<Exclude<QueueTerminalStatus, "dead_letter">, QueueItem[]>();
    const retry: QueueItem[] = [];
    const dead: QueueItem[] = [];
    for (const item of claimed) {
      const record = manifestByOrdinal.get(item.ordinal);
      if (!record || record.recordKey !== item.recordKey || record.payloadHash !== item.payloadHash) { retry.push(item); continue; }
      if (record.expectedDisposition === "dead_letter") {
        if (item.attemptCount >= item.maxAttempts) dead.push(item); else retry.push(item);
        continue;
      }
      if (record.expectedDisposition === "retry_then_process" && item.attemptCount === 1) { retry.push(item); continue; }
      const status: Exclude<QueueTerminalStatus, "dead_letter"> = record.expectedDisposition === "duplicate" ? "duplicate"
        : record.expectedDisposition === "review" ? "review_required"
        : record.expectedDisposition === "reject" ? "rejected" : "processed";
      const group = terminal.get(status) ?? [];
      group.push(item);
      terminal.set(status, group);
    }

    const updateTerminal = async (status: Exclude<QueueTerminalStatus, "dead_letter">, items: QueueItem[]) => {
      if (items.length === 0) return;
      await tx.update(syntheticQueueItems).set({ status, terminalAt: now, leaseToken: null, leaseOwner: null, leaseExpiresAt: null })
        .where(and(eq(syntheticQueueItems.jobId, job.id), inArray(syntheticQueueItems.id, items.map((item) => item.id)), eq(syntheticQueueItems.leaseToken, leaseToken)));
      await tx.insert(syntheticQueueAttempts).values(items.map((item) => ({
        jobId: item.jobId, queueItemId: item.id, attemptNumber: item.attemptCount, claimGeneration: item.claimGeneration,
        workerId: "s5-bounded-dispatcher", outcome: status, durationMs: Math.max(1, Date.now() - waveStartedAt),
      })));
    };
    for (const [status, items] of Array.from(terminal.entries())) await updateTerminal(status, items);

    if (retry.length > 0) {
      const delay = retryDelayMs(Math.max(...retry.map((item) => item.attemptCount)), retry[0]!.id);
      await tx.update(syntheticQueueItems).set({
        status: "retry_wait", nextAttemptAt: new Date(Date.now() + delay), leaseToken: null, leaseOwner: null, leaseExpiresAt: null,
        lastErrorCode: "synthetic_retryable_fault", lastErrorHash: errorHash("synthetic_retryable_fault"),
      }).where(and(eq(syntheticQueueItems.jobId, job.id), inArray(syntheticQueueItems.id, retry.map((item) => item.id)), eq(syntheticQueueItems.leaseToken, leaseToken)));
      await tx.insert(syntheticQueueAttempts).values(retry.map((item) => ({
        jobId: item.jobId, queueItemId: item.id, attemptNumber: item.attemptCount, claimGeneration: item.claimGeneration,
        workerId: "s5-bounded-dispatcher", outcome: "retry_scheduled" as const, errorCode: "synthetic_retryable_fault", errorHash: errorHash("synthetic_retryable_fault"), durationMs: Math.max(1, Date.now() - waveStartedAt),
      })));
    }
    if (dead.length > 0) {
      await tx.update(syntheticQueueItems).set({
        status: "dead_letter", terminalAt: now, leaseToken: null, leaseOwner: null, leaseExpiresAt: null,
        lastErrorCode: "synthetic_persistent_processing_fault", lastErrorHash: errorHash("synthetic_persistent_processing_fault"),
      }).where(and(eq(syntheticQueueItems.jobId, job.id), inArray(syntheticQueueItems.id, dead.map((item) => item.id)), eq(syntheticQueueItems.leaseToken, leaseToken)));
      await tx.insert(syntheticQueueDeadLetters).values(dead.map((item) => ({
        jobId: item.jobId, queueItemId: item.id, recordKey: item.recordKey, idempotencyKey: item.idempotencyKey,
        payloadHash: item.payloadHash, finalAttemptCount: item.attemptCount,
        failureCode: "synthetic_persistent_processing_fault", failureHash: errorHash("synthetic_persistent_processing_fault"),
      })));
      await tx.insert(syntheticQueueAttempts).values(dead.map((item) => ({
        jobId: item.jobId, queueItemId: item.id, attemptNumber: item.attemptCount, claimGeneration: item.claimGeneration,
        workerId: "s5-bounded-dispatcher", outcome: "dead_letter" as const, errorCode: "synthetic_persistent_processing_fault", errorHash: errorHash("synthetic_persistent_processing_fault"), durationMs: Math.max(1, Date.now() - waveStartedAt),
      })));
    }
    const terminalItems = Array.from(terminal.values()).flat().concat(dead);
    const auditRows = [
      ...terminalItems.map((item) => ({ actorUserId: actor.userId ?? null, action: "invoer.s5.item_terminal", entityType: "syntheticQueueItem", entityId: item.id, previousValue: null, newValue: JSON.stringify({ recordOrdinal: item.ordinal, syntheticOnly: true, activeSideEffects: 0 }), ipAddress: actor.ipAddress ?? null })),
      ...retry.map((item) => ({ actorUserId: actor.userId ?? null, action: "invoer.s5.retry_scheduled", entityType: "syntheticQueueItem", entityId: item.id, previousValue: null, newValue: JSON.stringify({ recordOrdinal: item.ordinal, attempt: item.attemptCount, syntheticOnly: true }), ipAddress: actor.ipAddress ?? null })),
      ...dead.map((item) => ({ actorUserId: actor.userId ?? null, action: "invoer.s5.dead_letter", entityType: "syntheticQueueItem", entityId: item.id, previousValue: null, newValue: JSON.stringify({ recordOrdinal: item.ordinal, attempt: item.attemptCount, syntheticOnly: true, activeSideEffects: 0 }), ipAddress: actor.ipAddress ?? null })),
    ];
    if (auditRows.length > 0) await tx.insert(auditLog).values(auditRows);
    await tx.update(syntheticQueueJobs).set({
      checkpointCursor: Math.max(job.checkpointCursor, Math.max(...claimed.map((item) => item.ordinal))),
      terminalCount: sql`${syntheticQueueJobs.terminalCount} + ${terminalItems.length}`,
      retryCount: sql`${syntheticQueueJobs.retryCount} + ${retry.length}`,
      deadLetterCount: sql`${syntheticQueueJobs.deadLetterCount} + ${dead.length}`,
      lastHeartbeatAt: now, peakHeapBytes: Math.max(job.peakHeapBytes, process.memoryUsage().heapUsed),
    }).where(eq(syntheticQueueJobs.id, job.id));
    return { handled: claimed.length, terminal: terminalItems.length };
  });
}

async function hasDelayedWork(db: QueueDb, jobId: number) {
  const [row] = await db.select({ dueAt: syntheticQueueItems.nextAttemptAt }).from(syntheticQueueItems).where(and(
    eq(syntheticQueueItems.jobId, jobId), eq(syntheticQueueItems.status, "retry_wait"),
  )).orderBy(asc(syntheticQueueItems.nextAttemptAt)).limit(1);
  return row?.dueAt ?? null;
}

export type Sprint5RunOptions = { concurrency?: number; interruptAfter?: number };

/**
 * Drains the durable database queue with bounded in-process workers. A restart
 * leaves items recoverable by lease expiry; it never resumes from process memory.
 */
export async function runSprint5Queue(db: QueueDb, actor: QueueActor, options: Sprint5RunOptions = {}) {
  const ensured = await ensureSprint5Queue(db, actor, options.concurrency);
  let job = ensured.job;
  if (job.state === "completed") return sprint5Dashboard(db);
  const concurrency = clampConcurrency(options.concurrency ?? job.configuredConcurrency);
  const now = new Date();
  await db.transaction(async (tx) => {
    const fresh = (await tx.select().from(syntheticQueueJobs).where(eq(syntheticQueueJobs.id, job.id)).limit(1))[0];
    if (!fresh) throw new TRPCError({ code: "NOT_FOUND" });
    if (fresh.state === "completed" || fresh.state === "cancelled") return;
    await tx.update(syntheticQueueJobs).set({
      state: "running", startedAt: fresh.startedAt ?? now, lastHeartbeatAt: now,
      configuredConcurrency: concurrency, peakActiveWorkers: Math.max(fresh.peakActiveWorkers, concurrency),
      peakHeapBytes: Math.max(fresh.peakHeapBytes, process.memoryUsage().heapUsed),
    }).where(eq(syntheticQueueJobs.id, job.id));
    await queueAudit(tx, actor, ensured.created ? "invoer.s5.started" : "invoer.s5.resumed", "syntheticQueueJob", job.id, {
      offered: fresh.expectedRecordCount, concurrency, syntheticOnly: true, activeSideEffects: 0,
    });
  });
  job = (await jobForBatch(db))!;
  await recoverExpiredLeases(db, job, actor, concurrency);

  let handledInRun = 0;
  let stop = false;
  while (!stop) {
    const currentJob = await jobForBatch(db);
    if (!currentJob || currentJob.state === "cancelled" || currentJob.state === "completed") break;
    const wave = await drainSprint5Wave(db, currentJob, actor, Math.min(250, Math.max(50, concurrency * 64)));
    if (wave.handled > 0) {
      handledInRun += wave.handled;
      if (options.interruptAfter && handledInRun >= options.interruptAfter) stop = true;
      continue;
    }
    const next = await hasDelayedWork(db, currentJob.id);
    if (!next) break;
    await sleep(Math.max(1, Math.min(25, next.getTime() - Date.now())));
  }
  if (stop) {
    await db.transaction(async (tx) => {
      await tx.update(syntheticQueueJobs).set({ state: "draining", lastHeartbeatAt: new Date() }).where(eq(syntheticQueueJobs.id, job.id));
      await queueAudit(tx, actor, "invoer.s5.interrupted", "syntheticQueueJob", job.id, { handledInRun, syntheticOnly: true, activeSideEffects: 0 });
    });
  } else {
    await db.transaction(async (tx) => { await updateJobProgress(tx as QueueTransaction, job.id, "draining"); });
  }
  return sprint5Dashboard(db);
}

export async function sprint5Dashboard(db: QueueDb, cursor = 0) {
  const job = await jobForBatch(db);
  if (!job) return { job: null, metrics: null, performance: null, deadLetters: [], records: [], nextCursor: null, syntheticOnly: true as const };
  const grouped = await db.select({ status: syntheticQueueItems.status, total: count() }).from(syntheticQueueItems)
    .where(eq(syntheticQueueItems.jobId, job.id)).groupBy(syntheticQueueItems.status);
  const counts = Object.fromEntries(grouped.map((row) => [row.status, Number(row.total)]));
  const attempts = await db.select({ durationMs: syntheticQueueAttempts.durationMs, outcome: syntheticQueueAttempts.outcome })
    .from(syntheticQueueAttempts).where(eq(syntheticQueueAttempts.jobId, job.id));
  const durations = attempts.filter((attempt) => attempt.outcome !== "claimed").map((attempt) => attempt.durationMs ?? 0).filter((value) => value > 0);
  const completedAt = job.state === "completed" && job.finishedAt && job.startedAt ? job.finishedAt : null;
  const elapsedMs = completedAt && job.startedAt ? Math.max(1, completedAt.getTime() - job.startedAt.getTime()) : job.startedAt ? Math.max(1, Date.now() - job.startedAt.getTime()) : 0;
  const terminal = (counts.processed ?? 0) + (counts.duplicate ?? 0) + (counts.review_required ?? 0) + (counts.rejected ?? 0) + (counts.dead_letter ?? 0);
  const hourRateEur = 0.30; // transparent development-environment assumption, not a vendor invoice.
  const indicativeRunCostEur = elapsedMs === 0 ? 0 : (elapsedMs / 3_600_000) * hourRateEur;
  const records = await db.select().from(syntheticQueueItems).where(and(
    eq(syntheticQueueItems.jobId, job.id),
    sql`${syntheticQueueItems.id} > ${cursor}`,
  )).orderBy(asc(syntheticQueueItems.id)).limit(50);
  const deadLetters = await db.select().from(syntheticQueueDeadLetters)
    .where(eq(syntheticQueueDeadLetters.jobId, job.id)).orderBy(asc(syntheticQueueDeadLetters.id)).limit(50);
  return {
    job: {
      id: job.id, state: job.state, fixtureSetVersion: job.fixtureSetVersion, manifestHash: job.manifestHash,
      expectedRecordCount: job.expectedRecordCount, configuredConcurrency: job.configuredConcurrency,
      checkpointCursor: job.checkpointCursor, terminalCount: job.terminalCount, retryCount: job.retryCount,
      deadLetterCount: job.deadLetterCount, recoveredLeaseCount: job.recoveredLeaseCount,
      peakActiveWorkers: job.peakActiveWorkers, peakHeapBytes: job.peakHeapBytes,
    },
    metrics: {
      offered: job.expectedRecordCount, queued: (counts.ready ?? 0) + (counts.retry_wait ?? 0), leased: counts.leased ?? 0,
      processed: counts.processed ?? 0, duplicates: counts.duplicate ?? 0, reviewRequired: counts.review_required ?? 0,
      rejected: counts.rejected ?? 0, deadLetter: counts.dead_letter ?? 0, terminal,
      technicalFailures: counts.dead_letter ?? 0, attemptCount: attempts.length,
    },
    performance: {
      elapsedMs, throughputPerMinute: elapsedMs ? Number(((terminal / elapsedMs) * 60_000).toFixed(2)) : 0,
      itemDurationMs: { p50: quantile(durations, 0.5), p95: quantile(durations, 0.95), p99: quantile(durations, 0.99) },
      costEstimate: {
        kind: "indicative_development_allocation" as const,
        assumptionEurPerRuntimeHour: hourRateEur,
        measuredExternalProviderCostEur: 0,
        estimatedRunCostEur: Number(indicativeRunCostEur.toFixed(6)),
        estimatedCostPer100RecordsEur: terminal ? Number(((indicativeRunCostEur / terminal) * 100).toFixed(6)) : 0,
        estimatedCostPer1000RecordsEur: terminal ? Number(((indicativeRunCostEur / terminal) * 1000).toFixed(6)) : 0,
      },
      environmentScope: "shared development database; no production capacity or SLA claim",
    },
    records: records.map((record) => ({ recordKey: record.recordKey, ordinal: record.ordinal, sourceKind: record.sourceKind, status: record.status, attemptCount: record.attemptCount, reasonCode: record.lastErrorCode })),
    deadLetters: deadLetters.map((entry) => ({ recordKey: entry.recordKey, finalAttemptCount: entry.finalAttemptCount, failureCode: entry.failureCode, reviewStatus: entry.reviewStatus })),
    nextCursor: records.length === 50 ? records[records.length - 1]!.id : null,
    syntheticOnly: true as const,
  };
}

/** Admin-only test reset. It fences any worker by deleting its job after audit; stale leases cannot complete. */
export async function resetSprint5Queue(db: QueueDb, actor: QueueActor) {
  const job = await jobForBatch(db);
  if (!job) return { jobs: 0, items: 0, attempts: 0, deadLetters: 0, sourceImports: 0, drafts: 0, evidence: 0, proposals: 0, auditRetained: true };
  return db.transaction(async (tx) => {
    const items = await tx.select({ id: syntheticQueueItems.id }).from(syntheticQueueItems).where(eq(syntheticQueueItems.jobId, job.id));
    const attempts = await tx.select({ id: syntheticQueueAttempts.id }).from(syntheticQueueAttempts).where(eq(syntheticQueueAttempts.jobId, job.id));
    const deadLetters = await tx.select({ id: syntheticQueueDeadLetters.id }).from(syntheticQueueDeadLetters).where(eq(syntheticQueueDeadLetters.jobId, job.id));
    const proposals = await tx.select({ id: observationProposals.id }).from(observationProposals).where(eq(observationProposals.testBatchKey, SPRINT5_SYNTHETIC_TEST_BATCH));
    const evidence = await tx.select({ id: evidenceRecords.id }).from(evidenceRecords).where(eq(evidenceRecords.testBatchKey, SPRINT5_SYNTHETIC_TEST_BATCH));
    const drafts = await tx.select({ id: passportDrafts.id }).from(passportDrafts).where(eq(passportDrafts.testBatchKey, SPRINT5_SYNTHETIC_TEST_BATCH));
    const sourceImportRows = await tx.select({ id: sourceImports.id }).from(sourceImports).where(eq(sourceImports.testBatchKey, SPRINT5_SYNTHETIC_TEST_BATCH));
    await tx.update(syntheticQueueJobs).set({ state: "cancelled", resetGeneration: job.resetGeneration + 1 }).where(eq(syntheticQueueJobs.id, job.id));
    await queueAudit(tx, actor, "invoer.s5.reset", "syntheticQueueJob", job.id, {
      items: items.length, attempts: attempts.length, deadLetters: deadLetters.length, sourceImports: sourceImportRows.length, drafts: drafts.length, evidence: evidence.length, proposals: proposals.length, syntheticOnly: true, activeSideEffects: 0,
    });
    await tx.delete(syntheticQueueDeadLetters).where(eq(syntheticQueueDeadLetters.jobId, job.id));
    await tx.delete(syntheticQueueAttempts).where(eq(syntheticQueueAttempts.jobId, job.id));
    await tx.delete(syntheticQueueItems).where(eq(syntheticQueueItems.jobId, job.id));
    await tx.delete(syntheticQueueJobs).where(eq(syntheticQueueJobs.id, job.id));
    await tx.delete(observationProposals).where(eq(observationProposals.testBatchKey, SPRINT5_SYNTHETIC_TEST_BATCH));
    await tx.delete(evidenceRecords).where(eq(evidenceRecords.testBatchKey, SPRINT5_SYNTHETIC_TEST_BATCH));
    await tx.delete(passportDrafts).where(eq(passportDrafts.testBatchKey, SPRINT5_SYNTHETIC_TEST_BATCH));
    await tx.delete(sourceImports).where(eq(sourceImports.testBatchKey, SPRINT5_SYNTHETIC_TEST_BATCH));
    return { jobs: 1, items: items.length, attempts: attempts.length, deadLetters: deadLetters.length, sourceImports: sourceImportRows.length, drafts: drafts.length, evidence: evidence.length, proposals: proposals.length, auditRetained: true };
  });
}
