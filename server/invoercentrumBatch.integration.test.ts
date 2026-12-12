import { and, count, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  auditLog,
  customers,
  documents,
  emailLogs,
  evidenceRecords,
  invitations,
  observationProposals,
  passportDrafts,
  properties,
  propertyMembers,
  sourceImports,
  syntheticImportBatches,
  syntheticImportExceptions,
  syntheticImportRecords,
  users,
} from "../drizzle/schema";
import { SPRINT4_SYNTHETIC_TEST_BATCH, canonicalJson, createSprint4SyntheticManifest } from "../shared/invoercentrum";
import { getDb } from "./db";
import { resetSyntheticTestBatch } from "./invoercentrum";
import { reviewSprint4Exception, runSprint4Batch, sprint4Dashboard } from "./invoercentrumBatch";

const actor = { label: "sprint4_synthetic_verification_runner" };
const activeTables = { users, customers, properties, propertyMembers, invitations, emailLogs, documents };
let db: NonNullable<Awaited<ReturnType<typeof getDb>>>;
let baseline: Record<keyof typeof activeTables, number>;

async function countRows(table: (typeof activeTables)[keyof typeof activeTables]) {
  const result = await db.select({ total: count() }).from(table);
  return Number(result[0]?.total ?? 0);
}

async function activeCounts() {
  return Object.fromEntries(await Promise.all(Object.entries(activeTables).map(async ([key, table]) => [key, await countRows(table)]))) as Record<keyof typeof activeTables, number>;
}

async function sprint4BatchId() {
  return (await db.select({ id: syntheticImportBatches.id }).from(syntheticImportBatches)
    .where(eq(syntheticImportBatches.testBatchKey, SPRINT4_SYNTHETIC_TEST_BATCH)).limit(1))[0]?.id ?? 0;
}

describe("Sprint 4 — 100 synthetische bronrecords", () => {
  beforeAll(async () => {
    db = await getDb() as NonNullable<Awaited<ReturnType<typeof getDb>>>;
    if (!db) throw new Error("Database required for Sprint 4 verification");
    await resetSyntheticTestBatch(db, actor, SPRINT4_SYNTHETIC_TEST_BATCH);
    baseline = await activeCounts();
  });

  afterAll(async () => {
    await resetSyntheticTestBatch(db, actor, SPRINT4_SYNTHETIC_TEST_BATCH);
  });

  it("B01 creates an immutable server-generated manifest of exactly 100 synthetic records", () => {
    const manifest = createSprint4SyntheticManifest();
    const dispositionCounts = manifest.reduce<Record<string, number>>((counts, record) => ({ ...counts, [record.expectedDisposition]: (counts[record.expectedDisposition] ?? 0) + 1 }), {});
    expect(manifest).toHaveLength(100);
    expect(manifest.map((record) => record.ordinal)).toEqual(Array.from({ length: 100 }, (_, index) => index + 1));
    expect(dispositionCounts).toMatchObject({ process: 60, retry_then_process: 5, duplicate: 10, review: 13, reject: 12 });
    expect(manifest.every((record) => record.sourceReference.startsWith("S4-") && !record.offer?.personalDataEnabled && !record.offer?.userAccessEnabled)).toBe(true);
    expect(canonicalJson({ b: 2, a: { y: 2, x: 1 } })).toBe(canonicalJson({ a: { x: 1, y: 2 }, b: 2 }));
  });

  it("B02/B03 interrupts after 50 terminal records without partial downstream writes", async () => {
    const interrupted = await runSprint4Batch(db, actor, { interruptAfter: 50 });
    const batchId = await sprint4BatchId();
    const rows = await db.select().from(syntheticImportRecords).where(eq(syntheticImportRecords.batchId, batchId));
    expect(interrupted.batch).toMatchObject({ state: "interrupted", checkpointCursor: 50, expectedRecordCount: 100 });
    expect(rows.filter((row) => row.outcome === "processed")).toHaveLength(50);
    expect(rows.filter((row) => row.outcome === "pending")).toHaveLength(50);
    expect(rows.filter((row) => row.outcome === "technical_failed")).toHaveLength(0);
    expect(await activeCounts()).toEqual(baseline);
  }, 30_000);

  it("B04/B05 resumes exactly the remaining records with explainable terminal metrics", async () => {
    const result = await runSprint4Batch(db, actor);
    const batchId = await sprint4BatchId();
    const imports = await db.select().from(sourceImports).where(eq(sourceImports.testBatchKey, SPRINT4_SYNTHETIC_TEST_BATCH));
    const drafts = await db.select().from(passportDrafts).where(eq(passportDrafts.testBatchKey, SPRINT4_SYNTHETIC_TEST_BATCH));
    const evidence = await db.select().from(evidenceRecords).where(eq(evidenceRecords.testBatchKey, SPRINT4_SYNTHETIC_TEST_BATCH));
    const proposals = await db.select().from(observationProposals).where(eq(observationProposals.testBatchKey, SPRINT4_SYNTHETIC_TEST_BATCH));
    const records = await db.select().from(syntheticImportRecords).where(eq(syntheticImportRecords.batchId, batchId));

    expect(result.batch).toMatchObject({ state: "completed", checkpointCursor: 100, resumeCount: 1 });
    expect(result.metrics).toMatchObject({ offered: 100, processed: 65, duplicates: 10, reviewRequired: 13, rejected: 12, technicalFailures: 0 });
    expect(imports).toHaveLength(70);
    expect(drafts).toHaveLength(65);
    expect(evidence).toHaveLength(65);
    expect(proposals).toHaveLength(65);
    expect(proposals.every((proposal) => proposal.executionStatus === "not_confirmed")).toBe(true);
    expect(records.filter((record) => record.attemptCount === 2 && record.outcome === "processed")).toHaveLength(5);
  }, 30_000);

  it("B06 preserves five changed source versions and recognizes ten exact replays without new descendants", async () => {
    const imports = await db.select().from(sourceImports).where(eq(sourceImports.testBatchKey, SPRINT4_SYNTHETIC_TEST_BATCH));
    const records = await db.select().from(syntheticImportRecords).where(eq(syntheticImportRecords.batchId, await sprint4BatchId()));
    const versioned = imports.filter((item) => item.externalRecordId.startsWith("S4-SOURCE-") && ["1", "2"].includes(item.sourceVersion));
    const duplicateRecords = records.filter((item) => item.outcome === "duplicate");
    expect(versioned).toHaveLength(65);
    expect(duplicateRecords).toHaveLength(10);
    expect(new Set(versioned.map((item) => item.sourceLineageKey)).size).toBe(60);
  });

  it("B07/B08 records conflicts, missing addresses and invalid sources only in the exception bucket", async () => {
    const batchId = await sprint4BatchId();
    const exceptions = await db.select().from(syntheticImportExceptions).where(eq(syntheticImportExceptions.batchId, batchId));
    const records = await db.select().from(syntheticImportRecords).where(eq(syntheticImportRecords.batchId, batchId));
    expect(exceptions).toHaveLength(25);
    expect(exceptions.filter((item) => item.category === "address_conflict" && item.status === "open_review")).toHaveLength(8);
    expect(exceptions.filter((item) => item.category === "missing_address" && item.status === "open_review")).toHaveLength(5);
    expect(exceptions.filter((item) => item.category === "invalid_source" && item.status === "rejected")).toHaveLength(12);
    expect(records.filter((item) => item.outcome === "review_required" && item.passportDraftId === null)).toHaveLength(13);
  });

  it("B09 permits a human exception disposition without publishing or changing active tables", async () => {
    const exception = (await db.select().from(syntheticImportExceptions).where(eq(syntheticImportExceptions.status, "open_review")).limit(1))[0];
    if (!exception) throw new Error("Expected synthetic open exception");
    const result = await reviewSprint4Exception(db, { id: exception.id, decision: "resolved", reviewerNote: "synthetic review only" }, actor);
    expect(result).toMatchObject({ success: true, published: false, activePropertyChanged: false, status: "resolved" });
    expect(await activeCounts()).toEqual(baseline);
  });

  it("B10 is idempotent after completion and records no technical errors", async () => {
    const before = await sprint4Dashboard(db);
    const repeat = await runSprint4Batch(db, actor);
    const after = await sprint4Dashboard(db);
    expect(repeat.metrics).toEqual(before.metrics);
    expect(after.metrics).toEqual(before.metrics);
    expect(after.metrics?.technicalFailures).toBe(0);
  });

  it("B11 has an append-only audit trail for all terminal records and lifecycle events", async () => {
    const batchId = await sprint4BatchId();
    const recordIds = (await db.select({ id: syntheticImportRecords.id }).from(syntheticImportRecords).where(eq(syntheticImportRecords.batchId, batchId))).map((record) => record.id);
    const audit = await db.select().from(auditLog).where(and(
      eq(auditLog.entityType, "syntheticImportRecord"),
      eq(auditLog.action, "invoercentrum.sprint4_record_terminal"),
      inArray(auditLog.entityId, recordIds),
    ));
    expect(audit).toHaveLength(100);
    const lifecycle = await db.select().from(auditLog).where(and(
      eq(auditLog.entityType, "syntheticImportBatch"),
      eq(auditLog.entityId, batchId),
    ));
    expect(lifecycle.some((entry) => entry.action === "invoercentrum.sprint4_batch_interrupted")).toBe(true);
    expect(lifecycle.some((entry) => entry.action === "invoercentrum.sprint4_batch_resumed")).toBe(true);
    expect(lifecycle.some((entry) => entry.action === "invoercentrum.sprint4_batch_completed")).toBe(true);
  });

  it("B12 resets only the Sprint 4-batch in foreign-key-safe order and preserves active tables", async () => {
    const reset = await resetSyntheticTestBatch(db, actor, SPRINT4_SYNTHETIC_TEST_BATCH);
    expect(reset.removed).toMatchObject({ batches: 1, batchRecords: 100, batchExceptions: 25 });
    expect((await db.select().from(syntheticImportBatches).where(eq(syntheticImportBatches.testBatchKey, SPRINT4_SYNTHETIC_TEST_BATCH)))).toHaveLength(0);
    expect(await activeCounts()).toEqual(baseline);
  });
});
