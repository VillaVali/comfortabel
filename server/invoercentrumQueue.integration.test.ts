import { and, count, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  auditLog,
  changeRequests,
  chatMessages,
  consents,
  customers,
  documents,
  dossierNotes,
  emailLogs,
  evidenceRecords,
  inspectionItems,
  inspections,
  invitations,
  maintenanceIssues,
  maintenancePlanning,
  notifications,
  observationProposals,
  passportDrafts,
  properties,
  propertyDataPoints,
  propertyMembers,
  serviceRequests,
  sourceImports,
  syntheticQueueAttempts,
  syntheticQueueDeadLetters,
  syntheticQueueItems,
  syntheticQueueJobs,
  users,
  zeroMeasurementRequests,
} from "../drizzle/schema";
import {
  SPRINT5_EXPECTED_COUNTS,
  SPRINT5_SYNTHETIC_TEST_BATCH,
  createSprint5SyntheticManifest,
} from "../shared/invoercentrum";
import { getDb } from "./db";
import { claimSprint5Item, ensureSprint5Queue, resetSprint5Queue, runSprint5Queue, sprint5Dashboard } from "./invoercentrumQueue";

const actor = { label: "sprint5_synthetic_loadtest_runner" };
const activeTables = {
  users, customers, properties, propertyMembers, invitations, emailLogs, documents,
  inspections, inspectionItems, maintenanceIssues, maintenancePlanning, serviceRequests,
  propertyDataPoints, notifications, zeroMeasurementRequests, chatMessages, changeRequests,
  consents, dossierNotes,
};
let db: NonNullable<Awaited<ReturnType<typeof getDb>>>;
let baseline: Record<string, number>;

async function tableCount(table: any) {
  const [row] = await db.select({ total: count() }).from(table);
  return Number(row?.total ?? 0);
}
async function activeCounts() {
  return Object.fromEntries(await Promise.all(Object.entries(activeTables).map(async ([name, table]) => [name, await tableCount(table)])));
}
async function jobId() {
  return (await db.select({ id: syntheticQueueJobs.id }).from(syntheticQueueJobs)
    .where(eq(syntheticQueueJobs.testBatchKey, SPRINT5_SYNTHETIC_TEST_BATCH)).limit(1))[0]?.id ?? 0;
}

describe("Sprint 5 — duurzame 5.000-record synthetische queue", () => {
  beforeAll(async () => {
    db = await getDb() as NonNullable<Awaited<ReturnType<typeof getDb>>>;
    if (!db) throw new Error("Database required for Sprint 5 verification");
    await resetSprint5Queue(db, actor);
    baseline = await activeCounts();
  });

  afterAll(async () => {
    await resetSprint5Queue(db, actor);
  });

  it("Q01 creates an immutable server-generated corpus of exactly 5,000 synthetic records", () => {
    const records = createSprint5SyntheticManifest();
    const counts = records.reduce<Record<string, number>>((out, record) => ({ ...out, [record.expectedDisposition]: (out[record.expectedDisposition] ?? 0) + 1 }), {});
    expect(records).toHaveLength(5_000);
    expect(records[0]?.recordKey).toBe("S5-00001");
    expect(records[4_999]?.recordKey).toBe("S5-05000");
    expect(counts).toMatchObject({ process: 3_500, retry_then_process: 100, duplicate: 500, review: 500, reject: 300, dead_letter: 100 });
    expect(records.every((record) => record.recordKey.startsWith("S5-") && !record.offer?.personalDataEnabled && !record.offer?.userAccessEnabled && !record.offer?.subscriptionActive)).toBe(true);
  });

  it("Q02 enqueues one idempotent immutable job under concurrent requests", async () => {
    const jobs = await Promise.all(Array.from({ length: 5 }, () => ensureSprint5Queue(db, actor, 4)));
    expect(new Set(jobs.map((item) => item.job.id)).size).toBe(1);
    expect((await db.select().from(syntheticQueueItems).where(eq(syntheticQueueItems.jobId, await jobId())))).toHaveLength(5_000);
    expect(jobs[0]?.job.expectedRecordCount).toBe(5_000);
  }, 45_000);

  it("Q03 recovers an expired lease and keeps interrupted work recoverable", async () => {
    const id = await jobId();
    const claim = await claimSprint5Item(db, id, "crashed-synthetic-worker");
    expect(claim?.status).toBe("leased");
    if (!claim) throw new Error("Expected one synthetic lease");
    // MySQL timestamps may have second precision in the shared dev database.
    await db.update(syntheticQueueItems).set({ leaseExpiresAt: new Date(Date.now() - 60_000) }).where(eq(syntheticQueueItems.id, claim.id));
    const partial = await runSprint5Queue(db, actor, { concurrency: 4, interruptAfter: 250 });
    expect(partial.job?.state).toBe("draining");
    expect(partial.job?.recoveredLeaseCount).toBeGreaterThanOrEqual(1);
    expect(partial.metrics?.terminal).toBeGreaterThan(0);
    expect(partial.metrics?.terminal).toBeLessThan(5_000);
    expect(await activeCounts()).toEqual(baseline);
  }, 120_000);

  it("Q04 drains with bounded workers, persisted retry/backoff and a real dead-letter queue", async () => {
    const final = await runSprint5Queue(db, actor, { concurrency: 4 });
    expect(final.job).toMatchObject({ state: "completed", expectedRecordCount: 5_000, configuredConcurrency: 4, terminalCount: 5_000 });
    expect(final.metrics).toMatchObject({
      offered: SPRINT5_EXPECTED_COUNTS.offered,
      processed: SPRINT5_EXPECTED_COUNTS.processed,
      duplicates: SPRINT5_EXPECTED_COUNTS.duplicates,
      reviewRequired: SPRINT5_EXPECTED_COUNTS.reviewRequired,
      rejected: SPRINT5_EXPECTED_COUNTS.rejected,
      deadLetter: SPRINT5_EXPECTED_COUNTS.deadLetter,
      terminal: 5_000,
    });
    // One of the transient fixtures was deliberately recovered from an expired
    // lease, so it reaches attempt 2 without a second retry-schedule event.
    expect(final.job?.retryCount).toBeGreaterThanOrEqual(299);
    expect(final.job?.peakActiveWorkers).toBe(4);
    expect(final.performance?.itemDurationMs.p95).toBeGreaterThan(0);
    expect(final.performance?.costEstimate.measuredExternalProviderCostEur).toBe(0);
    expect(final.performance?.environmentScope).toContain("no production");

    const id = await jobId();
    const deadLetters = await db.select().from(syntheticQueueDeadLetters).where(eq(syntheticQueueDeadLetters.jobId, id));
    const retryItems = await db.select().from(syntheticQueueItems).where(and(eq(syntheticQueueItems.jobId, id), eq(syntheticQueueItems.expectedDisposition, "retry_then_process")));
    expect(deadLetters).toHaveLength(100);
    expect(deadLetters.every((entry) => entry.finalAttemptCount === 3 && entry.failureCode === "synthetic_persistent_processing_fault")).toBe(true);
    expect(retryItems).toHaveLength(100);
    expect(retryItems.every((item) => item.status === "processed" && item.attemptCount === 2)).toBe(true);
    expect(await activeCounts()).toEqual(baseline);
  }, 300_000);

  it("Q05 preserves terminal audit events and no stale leases without replaying Sprint 4 concept writes", async () => {
    const id = await jobId();
    const imports = await db.select().from(sourceImports).where(eq(sourceImports.testBatchKey, SPRINT5_SYNTHETIC_TEST_BATCH));
    const drafts = await db.select().from(passportDrafts).where(eq(passportDrafts.testBatchKey, SPRINT5_SYNTHETIC_TEST_BATCH));
    const evidence = await db.select().from(evidenceRecords).where(eq(evidenceRecords.testBatchKey, SPRINT5_SYNTHETIC_TEST_BATCH));
    const proposals = await db.select().from(observationProposals).where(eq(observationProposals.testBatchKey, SPRINT5_SYNTHETIC_TEST_BATCH));
    const leased = await db.select().from(syntheticQueueItems).where(and(eq(syntheticQueueItems.jobId, id), eq(syntheticQueueItems.status, "leased")));
    const queueItems = await db.select({ id: syntheticQueueItems.id }).from(syntheticQueueItems).where(eq(syntheticQueueItems.jobId, id));
    const terminalAudit = await db.select().from(auditLog).where(and(
      eq(auditLog.entityType, "syntheticQueueItem"),
      eq(auditLog.action, "invoer.s5.item_terminal"),
      inArray(auditLog.entityId, queueItems.map((item) => item.id)),
    ));
    // Sprint 4 validates the full source→concept chain. Sprint 5 validates a
    // true 5k durable intake queue and intentionally writes no duplicate
    // downstream demo concepts into the shared development database.
    expect(imports).toHaveLength(0);
    expect(drafts).toHaveLength(0);
    expect(evidence).toHaveLength(0);
    expect(proposals).toHaveLength(0);
    expect(leased).toHaveLength(0);
    expect(terminalAudit).toHaveLength(5_000);
    expect(await activeCounts()).toEqual(baseline);
  }, 90_000);

  it("Q06 reports consistently after completion and is idempotent on a repeated drain", async () => {
    const before = await sprint5Dashboard(db);
    const repeat = await runSprint5Queue(db, actor, { concurrency: 4 });
    const after = await sprint5Dashboard(db);
    expect(repeat.metrics).toEqual(before.metrics);
    expect(after.metrics).toEqual(before.metrics);
    expect(after.nextCursor).toBeTruthy();
  }, 45_000);

  it("Q07 resets only Sprint 5 in FK-safe order and preserves every active-table baseline", async () => {
    const reset = await resetSprint5Queue(db, actor);
    expect(reset).toMatchObject({ jobs: 1, items: 5_000, deadLetters: 100, sourceImports: 0, drafts: 0, evidence: 0, proposals: 0, auditRetained: true });
    expect(await db.select().from(syntheticQueueJobs).where(eq(syntheticQueueJobs.testBatchKey, SPRINT5_SYNTHETIC_TEST_BATCH))).toHaveLength(0);
    expect(await db.select().from(syntheticQueueAttempts).where(eq(syntheticQueueAttempts.jobId, await jobId()))).toHaveLength(0);
    expect(await activeCounts()).toEqual(baseline);
  }, 90_000);
});
