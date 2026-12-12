import { createHash } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, asc, count, desc, eq, gt, inArray } from "drizzle-orm";
import { getDb } from "./db";
import {
  auditLog,
  evidenceRecords,
  passportDrafts,
  sourceImports,
  syntheticImportBatches,
  syntheticImportExceptions,
  syntheticImportRecords,
} from "../drizzle/schema";
import {
  SPRINT4_BATCH_PAGE_SIZE,
  SPRINT4_EXPECTED_RECORD_COUNT,
  SPRINT4_SYNTHETIC_TEST_BATCH,
  canonicalJson,
  createSprint4SyntheticManifest,
  type Sprint4ManifestRecord,
} from "../shared/invoercentrum";
import { processSyntheticOfferInTransaction, type InvoercentrumTransaction } from "./invoercentrum";

type BatchDb = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type BatchActor = { userId?: number; label: string; ipAddress?: string | null };
type BatchRecordRow = typeof syntheticImportRecords.$inferSelect;

export type Sprint4RunOptions = { interruptAfter?: number };

function hash(value: unknown) {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function errorCode(error: unknown): string | undefined {
  return typeof error === "object" && error !== null && "code" in error ? String((error as { code?: unknown }).code) : undefined;
}

function isAuditFailure(error: unknown): boolean {
  return errorCode(error) === "INTERNAL_SERVER_ERROR" && error instanceof Error && error.message.includes("Beveiligingslog");
}

async function batchAudit(
  db: Pick<BatchDb, "insert">,
  actor: BatchActor,
  action: string,
  entityType: string,
  entityId: number | undefined,
  value: unknown,
) {
  try {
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
    console.error("[invoercentrum:sprint4] required audit failed", { action, error });
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Beveiligingslog kon niet worden opgeslagen; batchactie afgebroken." });
  }
}

async function batchByKey(db: Pick<BatchDb, "select">) {
  return (await db.select().from(syntheticImportBatches)
    .where(eq(syntheticImportBatches.testBatchKey, SPRINT4_SYNTHETIC_TEST_BATCH)).limit(1))[0];
}

function recordInsert(batchId: number, record: Sprint4ManifestRecord) {
  return {
    batchId,
    recordKey: record.recordKey,
    sourceReference: record.sourceReference,
    sourceVersion: record.sourceVersion,
    sourceKind: record.sourceKind,
    payloadHash: hash({ recordKey: record.recordKey, sourceReference: record.sourceReference, sourceVersion: record.sourceVersion, offer: record.offer, reason: record.reason }),
    expectedDisposition: record.expectedDisposition,
    outcome: "pending" as const,
    reasonCode: record.reason ?? null,
  };
}

/** Creates the immutable, server-generated manifest exactly once. */
export async function ensureSprint4Batch(db: BatchDb, actor: BatchActor) {
  const existing = await batchByKey(db);
  if (existing) return { batch: existing, created: false };
  const manifest = createSprint4SyntheticManifest();
  return db.transaction(async (tx) => {
    const raced = await batchByKey(tx);
    if (raced) return { batch: raced, created: false };
    const insert = await tx.insert(syntheticImportBatches).values({
      testBatchKey: SPRINT4_SYNTHETIC_TEST_BATCH,
      expectedRecordCount: SPRINT4_EXPECTED_RECORD_COUNT,
      checkpointCursor: 0,
      state: "created",
      actorLabel: actor.label,
      createdBy: actor.userId ?? null,
    });
    const batchId = Number(insert[0].insertId);
    await tx.insert(syntheticImportRecords).values(manifest.map((record) => recordInsert(batchId, record)));
    await batchAudit(tx, actor, "invoercentrum.sprint4_batch_created", "syntheticImportBatch", batchId, {
      testBatchKey: SPRINT4_SYNTHETIC_TEST_BATCH,
      offered: manifest.length,
      syntheticOnly: true,
      activeSideEffects: 0,
    });
    const batch = (await tx.select().from(syntheticImportBatches).where(eq(syntheticImportBatches.id, batchId)).limit(1))[0];
    if (!batch) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    return { batch, created: true };
  });
}

function classificationFor(record: BatchRecordRow): { category: "address_conflict" | "missing_address" | "invalid_source" | "technical_retry"; status: "open_review" | "retry_required" | "rejected"; retryable: boolean; reason: string } {
  if (record.expectedDisposition === "reject") return { category: "invalid_source", status: "rejected", retryable: false, reason: record.reasonCode ?? "Synthetische bron is ongeldig of incompleet." };
  if (record.sourceKind === "missing_address") return { category: "missing_address", status: "open_review", retryable: false, reason: record.reasonCode ?? "Werkadres ontbreekt." };
  if (record.sourceKind === "technical_retry") return { category: "technical_retry", status: "retry_required", retryable: true, reason: record.reasonCode ?? "Technische retry vereist." };
  return { category: "address_conflict", status: "open_review", retryable: false, reason: record.reasonCode ?? "Synthetisch bronconflict." };
}

async function writeException(
  db: InvoercentrumTransaction,
  batchId: number,
  record: BatchRecordRow,
  actor: BatchActor,
  finalOutcome: "review_required" | "rejected",
) {
  const exception = classificationFor(record);
  const result = await db.insert(syntheticImportExceptions).values({
    batchId,
    recordId: record.id,
    category: exception.category,
    status: finalOutcome === "rejected" ? "rejected" : exception.status,
    reason: exception.reason,
    retryable: exception.retryable,
  });
  const exceptionId = Number(result[0].insertId);
  await batchAudit(db, actor, "invoercentrum.sprint4_exception_recorded", "syntheticImportException", exceptionId, {
    recordKey: record.recordKey,
    outcome: finalOutcome,
    category: exception.category,
    syntheticOnly: true,
  });
}

async function processSprint4Record(db: BatchDb, batchId: number, record: BatchRecordRow, actor: BatchActor) {
  return db.transaction(async (tx) => {
    const current = (await tx.select().from(syntheticImportRecords).where(eq(syntheticImportRecords.id, record.id)).limit(1))[0];
    if (!current || current.outcome !== "pending") return { terminal: false, outcome: current?.outcome ?? "pending" };

    if (current.expectedDisposition === "reject") {
      await tx.update(syntheticImportRecords).set({ outcome: "rejected", attemptCount: 1, processedAt: new Date() }).where(eq(syntheticImportRecords.id, current.id));
      await writeException(tx, batchId, current, actor, "rejected");
      await batchAudit(tx, actor, "invoercentrum.sprint4_record_terminal", "syntheticImportRecord", current.id, { recordKey: current.recordKey, outcome: "rejected" });
      return { terminal: true, outcome: "rejected" as const };
    }

    const manifest = createSprint4SyntheticManifest()[Number(current.recordKey.slice(-3)) - 1];
    if (!manifest?.offer) {
      if (current.expectedDisposition !== "review") throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Synthetische bronfixture ontbreekt." });
      await tx.update(syntheticImportRecords).set({ outcome: "review_required", attemptCount: 1, processedAt: new Date() }).where(eq(syntheticImportRecords.id, current.id));
      await writeException(tx, batchId, current, actor, "review_required");
      await batchAudit(tx, actor, "invoercentrum.sprint4_record_terminal", "syntheticImportRecord", current.id, {
        recordKey: current.recordKey,
        outcome: "review_required",
        activeSideEffects: 0,
      });
      return { terminal: true, outcome: "review_required" as const };
    }

    if (current.expectedDisposition === "retry_then_process") {
      await tx.update(syntheticImportRecords).set({ outcome: "retry_required", attemptCount: 1, reasonCode: "synthetic_transient_retry", processedAt: new Date() }).where(eq(syntheticImportRecords.id, current.id));
      await batchAudit(tx, actor, "invoercentrum.sprint4_retry_scheduled", "syntheticImportRecord", current.id, { recordKey: current.recordKey, retryable: true });
    }

    try {
      const result = await processSyntheticOfferInTransaction(tx, manifest.offer, actor, SPRINT4_SYNTHETIC_TEST_BATCH);
      const outcome = result.duplicate ? "duplicate" : result.status === "unbound_review_required" ? "review_required" : "processed";
      await tx.update(syntheticImportRecords).set({
        outcome,
        attemptCount: current.expectedDisposition === "retry_then_process" ? 2 : 1,
        sourceImportId: result.sourceImportId,
        passportDraftId: result.draftId,
        evidenceId: result.evidenceId,
        processedAt: new Date(),
      }).where(eq(syntheticImportRecords.id, current.id));
      if (outcome === "review_required") await writeException(tx, batchId, current, actor, "review_required");
      await batchAudit(tx, actor, "invoercentrum.sprint4_record_terminal", "syntheticImportRecord", current.id, {
        recordKey: current.recordKey,
        outcome,
        sourceImportId: result.sourceImportId,
        activeSideEffects: 0,
      });
      return { terminal: true, outcome };
    } catch (error) {
      if (isAuditFailure(error)) throw error;
      if (current.expectedDisposition !== "review") throw error;
      await tx.update(syntheticImportRecords).set({ outcome: "review_required", attemptCount: 1, reasonCode: "synthetic_source_conflict", processedAt: new Date() }).where(eq(syntheticImportRecords.id, current.id));
      await writeException(tx, batchId, current, actor, "review_required");
      await batchAudit(tx, actor, "invoercentrum.sprint4_record_terminal", "syntheticImportRecord", current.id, {
        recordKey: current.recordKey,
        outcome: "review_required",
        activeSideEffects: 0,
      });
      return { terminal: true, outcome: "review_required" as const };
    }
  });
}

/** Runs or resumes the deterministic queue. An intentional interrupt commits only completed records and a durable cursor. */
export async function runSprint4Batch(db: BatchDb, actor: BatchActor, options: Sprint4RunOptions = {}) {
  const ensured = await ensureSprint4Batch(db, actor);
  let batch = ensured.batch;
  if (batch.state === "completed") return sprint4Dashboard(db);

  const resumed = batch.state === "interrupted";
  batch = (await db.transaction(async (tx) => {
    await tx.update(syntheticImportBatches).set({
      state: "running",
      startedAt: batch.startedAt ?? new Date(),
      interruptedAt: null,
      resumeCount: resumed ? batch.resumeCount + 1 : batch.resumeCount,
    }).where(eq(syntheticImportBatches.id, batch.id));
    await batchAudit(tx, actor, resumed ? "invoercentrum.sprint4_batch_resumed" : "invoercentrum.sprint4_batch_started", "syntheticImportBatch", batch.id, { checkpointCursor: batch.checkpointCursor, expectedRecordCount: batch.expectedRecordCount });
    const refreshed = (await tx.select().from(syntheticImportBatches).where(eq(syntheticImportBatches.id, batch.id)).limit(1))[0];
    if (!refreshed) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    return refreshed;
  }));

  let processedInRun = 0;
  const pending = await db.select().from(syntheticImportRecords).where(and(
    eq(syntheticImportRecords.batchId, batch.id),
    gt(syntheticImportRecords.id, 0),
  )).orderBy(asc(syntheticImportRecords.id));

  for (const record of pending) {
    if (record.outcome !== "pending") continue;
    const outcome = await processSprint4Record(db, batch.id, record, actor);
    if (!outcome.terminal) continue;
    processedInRun += 1;
    const elapsedMs = Date.now() - (batch.startedAt?.getTime() ?? Date.now());
    await db.transaction(async (tx) => {
      await tx.update(syntheticImportBatches).set({ checkpointCursor: Number(record.recordKey.slice(-3)), elapsedMs }).where(eq(syntheticImportBatches.id, batch.id));
    });
    if (options.interruptAfter && processedInRun >= options.interruptAfter) {
      await db.transaction(async (tx) => {
        await tx.update(syntheticImportBatches).set({ state: "interrupted", interruptedAt: new Date(), elapsedMs }).where(eq(syntheticImportBatches.id, batch.id));
        await batchAudit(tx, actor, "invoercentrum.sprint4_batch_interrupted", "syntheticImportBatch", batch.id, { checkpointCursor: Number(record.recordKey.slice(-3)), processedInRun });
      });
      return sprint4Dashboard(db);
    }
  }

  await db.transaction(async (tx) => {
    const elapsedMs = Date.now() - (batch.startedAt?.getTime() ?? Date.now());
    await tx.update(syntheticImportBatches).set({ state: "completed", checkpointCursor: SPRINT4_EXPECTED_RECORD_COUNT, finishedAt: new Date(), elapsedMs }).where(eq(syntheticImportBatches.id, batch.id));
    await batchAudit(tx, actor, "invoercentrum.sprint4_batch_completed", "syntheticImportBatch", batch.id, { offered: SPRINT4_EXPECTED_RECORD_COUNT, activeSideEffects: 0 });
  });
  return sprint4Dashboard(db);
}

export async function sprint4Dashboard(db: BatchDb, cursor = 0) {
  const batch = await batchByKey(db);
  if (!batch) return { batch: null, metrics: null, records: [], exceptions: [], nextCursor: null, syntheticOnly: true as const };
  const grouped = await db.select({ outcome: syntheticImportRecords.outcome, total: count() }).from(syntheticImportRecords)
    .where(eq(syntheticImportRecords.batchId, batch.id)).groupBy(syntheticImportRecords.outcome);
  const metrics = Object.fromEntries(grouped.map((row) => [row.outcome, Number(row.total)]));
  const records = await db.select().from(syntheticImportRecords).where(and(
    eq(syntheticImportRecords.batchId, batch.id),
    gt(syntheticImportRecords.id, cursor),
  )).orderBy(asc(syntheticImportRecords.id)).limit(SPRINT4_BATCH_PAGE_SIZE);
  const exceptionRows = await db.select().from(syntheticImportExceptions).where(eq(syntheticImportExceptions.batchId, batch.id))
    .orderBy(desc(syntheticImportExceptions.createdAt)).limit(100);
  const exceptionRecordIds = exceptionRows.map((item) => item.recordId);
  const exceptionRecords = exceptionRecordIds.length === 0 ? [] : await db.select({ id: syntheticImportRecords.id, recordKey: syntheticImportRecords.recordKey, sourceReference: syntheticImportRecords.sourceReference, outcome: syntheticImportRecords.outcome })
    .from(syntheticImportRecords).where(inArray(syntheticImportRecords.id, exceptionRecordIds));
  const lookup = new Map(exceptionRecords.map((record) => [record.id, record]));
  return {
    batch: { id: batch.id, state: batch.state, expectedRecordCount: batch.expectedRecordCount, checkpointCursor: batch.checkpointCursor, resumeCount: batch.resumeCount, elapsedMs: batch.elapsedMs },
    metrics: {
      offered: batch.expectedRecordCount,
      processed: metrics.processed ?? 0,
      duplicates: metrics.duplicate ?? 0,
      reviewRequired: metrics.review_required ?? 0,
      rejected: metrics.rejected ?? 0,
      retryRequired: metrics.retry_required ?? 0,
      technicalFailures: metrics.technical_failed ?? 0,
    },
    records: records.map((record) => ({ recordKey: record.recordKey, sourceReference: record.sourceReference, sourceVersion: record.sourceVersion, sourceKind: record.sourceKind, outcome: record.outcome, attemptCount: record.attemptCount, reasonCode: record.reasonCode })),
    exceptions: exceptionRows.map((exception) => ({ ...exception, record: lookup.get(exception.recordId) ?? null })),
    nextCursor: records.length === SPRINT4_BATCH_PAGE_SIZE ? records[records.length - 1]!.id : null,
    syntheticOnly: true as const,
  };
}

export async function reviewSprint4Exception(
  db: BatchDb,
  input: { id: number; decision: "resolved" | "rejected"; reviewerNote?: string },
  actor: BatchActor,
) {
  return db.transaction(async (tx) => {
    const current = (await tx.select().from(syntheticImportExceptions).where(eq(syntheticImportExceptions.id, input.id)).limit(1))[0];
    if (!current || current.batchId === 0) throw new TRPCError({ code: "NOT_FOUND", message: "Uitzondering niet gevonden in de synthetische Sprint 4-batch." });
    const batch = (await tx.select().from(syntheticImportBatches).where(and(
      eq(syntheticImportBatches.id, current.batchId),
      eq(syntheticImportBatches.testBatchKey, SPRINT4_SYNTHETIC_TEST_BATCH),
    )).limit(1))[0];
    if (!batch) throw new TRPCError({ code: "FORBIDDEN", message: "Alleen de afgeschermde Sprint 4-batch is beschikbaar." });
    await tx.update(syntheticImportExceptions).set({
      status: input.decision,
      reviewerId: actor.userId ?? null,
      reviewedAt: new Date(),
      reviewerNote: input.reviewerNote ?? `reviewed_by:${actor.label}:${input.decision}`,
    }).where(eq(syntheticImportExceptions.id, current.id));
    await batchAudit(tx, actor, "invoercentrum.sprint4_exception_reviewed", "syntheticImportException", current.id, {
      decision: input.decision,
      published: false,
      activePropertyChanged: false,
    });
    return { success: true, published: false, activePropertyChanged: false, status: input.decision };
  });
}

export async function resetSprint4BatchMetadata(db: BatchDb, actor: BatchActor) {
  const batch = await batchByKey(db);
  if (!batch) return { batches: 0, records: 0, exceptions: 0 };
  return db.transaction(async (tx) => {
    const records = await tx.select({ id: syntheticImportRecords.id }).from(syntheticImportRecords).where(eq(syntheticImportRecords.batchId, batch.id));
    const exceptions = await tx.select({ id: syntheticImportExceptions.id }).from(syntheticImportExceptions).where(eq(syntheticImportExceptions.batchId, batch.id));
    await batchAudit(tx, actor, "invoercentrum.sprint4_batch_metadata_reset", "syntheticImportBatch", batch.id, { records: records.length, exceptions: exceptions.length });
    await tx.delete(syntheticImportExceptions).where(eq(syntheticImportExceptions.batchId, batch.id));
    await tx.delete(syntheticImportRecords).where(eq(syntheticImportRecords.batchId, batch.id));
    await tx.delete(syntheticImportBatches).where(eq(syntheticImportBatches.id, batch.id));
    return { batches: 1, records: records.length, exceptions: exceptions.length };
  });
}
