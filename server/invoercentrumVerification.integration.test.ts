import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { and, count, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  auditLog,
  customers,
  emailLogs,
  invitations,
  observationProposals,
  passportDrafts,
  properties,
  propertyMembers,
  sourceImports,
  users,
} from "../drizzle/schema";
import { CTO_SYNTHETIC_TEST_BATCH, type SyntheticMoneybirdOffer } from "../shared/invoercentrum";
import { getDb } from "./db";
import {
  dashboardForBatch,
  processSyntheticOffer,
  resetSyntheticTestBatch,
  reviewSyntheticObservation,
} from "./invoercentrum";

const fixturePath = resolve(process.cwd(), "server/fixtures/cto-fictieve-offerte-2026-10-17.json");
const fixture = JSON.parse(readFileSync(fixturePath, "utf8")) as SyntheticMoneybirdOffer;
const technicalActor = { label: "cto_synthetic_verification_runner" };
const activeTables = { users, customers, properties, propertyMembers, invitations, emailLogs };
let db: NonNullable<Awaited<ReturnType<typeof getDb>>>;
let baseline: Record<keyof typeof activeTables, number>;
let verifiedDraftId = 0;
let verifiedProposalIds: number[] = [];

async function tableCount(table: (typeof activeTables)[keyof typeof activeTables]): Promise<number> {
  const result = await db.select({ total: count() }).from(table);
  return Number(result[0]?.total ?? 0);
}

async function activeCounts(): Promise<Record<keyof typeof activeTables, number>> {
  const entries = await Promise.all(
    (Object.keys(activeTables) as Array<keyof typeof activeTables>).map(async (key) => [key, await tableCount(activeTables[key])] as const),
  );
  return Object.fromEntries(entries) as Record<keyof typeof activeTables, number>;
}

describe("CTO synthetic verification — full source-to-concept processing", () => {
  beforeAll(async () => {
    db = await getDb() as NonNullable<Awaited<ReturnType<typeof getDb>>>;
    if (!db) throw new Error("Database required for the isolated synthetic verification test");
    await resetSyntheticTestBatch(db, technicalActor, CTO_SYNTHETIC_TEST_BATCH);
    baseline = await activeCounts();
  });

  afterAll(async () => {
    await resetSyntheticTestBatch(db, technicalActor, CTO_SYNTHETIC_TEST_BATCH);
  });

  it("T02/T03/T05 processes the supplied accepted fixture into exactly one inactive draft with unconfirmed execution", async () => {
    const result = await processSyntheticOffer(db, fixture, technicalActor);
    verifiedDraftId = result.draftId ?? 0;
    verifiedProposalIds = result.proposalIds;

    expect(result).toMatchObject({ duplicate: false, status: "processed_to_draft", customerFacingChanges: 0, liveProviderCall: false });
    expect(result.draftId).toBeTypeOf("number");
    expect(result.evidenceId).toBeTypeOf("number");
    expect(result.proposalIds).toHaveLength(2);

    const dashboard = await dashboardForBatch(db, CTO_SYNTHETIC_TEST_BATCH);
    expect(dashboard.imports).toHaveLength(1);
    expect(dashboard.drafts).toHaveLength(1);
    expect(dashboard.evidence).toHaveLength(1);
    expect(dashboard.proposals).toHaveLength(2);
    expect(dashboard.drafts[0]).toMatchObject({ status: "draft_inactive", privacyStatus: "inactief", customerLinkStatus: "none", candidatePropertyId: null, matchStatus: "unmatched" });
    expect(dashboard.imports[0]).toMatchObject({ sourceSystem: "moneybird_simulated", externalRecordId: "TEST-OFFER-0001", sourceVersion: "1", offerNumber: "TEST-2026-001", worksiteStatus: "synthetic_verified", sourceIntegrityStatus: "synthetic_only" });
    expect(dashboard.proposals.map((proposal) => proposal.executionStatus)).toEqual(["not_confirmed", "not_confirmed"]);
    expect(dashboard.proposals.map((proposal) => proposal.workStatus)).toEqual(["accepted", "accepted"]);
  });

  it("T06 makes a same-version re-import idempotent with no additional source, concept, evidence or proposal", async () => {
    const before = await dashboardForBatch(db, CTO_SYNTHETIC_TEST_BATCH);
    const repeat = await processSyntheticOffer(db, fixture, technicalActor);
    const after = await dashboardForBatch(db, CTO_SYNTHETIC_TEST_BATCH);

    expect(repeat.duplicate).toBe(true);
    expect(after.imports).toHaveLength(before.imports.length);
    expect(after.drafts).toHaveLength(before.drafts.length);
    expect(after.evidence).toHaveLength(before.evidence.length);
    expect(after.proposals).toHaveLength(before.proposals.length);
  });

  it("T07 records a changed source version as version history without overwriting version 1", async () => {
    const v2 = { ...fixture, sourceVersion: "2", offerNumber: "TEST-2026-001-V2" };
    const result = await processSyntheticOffer(db, v2, technicalActor);
    const imports = await db.select().from(sourceImports).where(eq(sourceImports.testBatchKey, CTO_SYNTHETIC_TEST_BATCH));

    expect(result.duplicate).toBe(false);
    expect(result.versionHistoryCount).toBe(2);
    expect(imports.map((record) => record.sourceVersion).sort()).toEqual(["1", "2"]);
    expect(imports.map((record) => record.offerNumber).sort()).toEqual(["TEST-2026-001", "TEST-2026-001-V2"]);
  });

  it("T04 creates only an unbound review record when the fictive worksite is not explicitly verified", async () => {
    const unbound = { ...fixture, sourceRecordId: "TEST-OFFER-UNBOUND-0001", offerNumber: "TEST-UNBOUND-001", workSite: undefined };
    const result = await processSyntheticOffer(db, unbound, technicalActor);
    const unboundImports = await db.select().from(sourceImports).where(and(
      eq(sourceImports.testBatchKey, CTO_SYNTHETIC_TEST_BATCH),
      eq(sourceImports.externalRecordId, "TEST-OFFER-UNBOUND-0001"),
    ));
    const unboundDrafts = await db.select().from(passportDrafts).where(eq(passportDrafts.sourceImportId, result.sourceImportId));

    expect(result).toMatchObject({ status: "unbound_review_required", draftId: null, evidenceId: null, proposalIds: [] });
    expect(unboundImports).toHaveLength(1);
    expect(unboundImports[0]).toMatchObject({ worksiteStatus: "unbound_review_required", status: "unbound_review_required" });
    expect(unboundDrafts).toHaveLength(0);
  });

  it("T12 stores review and source actions in the audit layer without publishing to an active property", async () => {
    const review = await reviewSyntheticObservation(db, { id: verifiedProposalIds[0], decision: "accepted", reviewerNote: "synthetic acceptance only" }, technicalActor);
    const proposal = (await db.select().from(observationProposals).where(eq(observationProposals.id, verifiedProposalIds[0])).limit(1))[0];
    const audit = await db.select().from(auditLog).where(eq(auditLog.entityId, verifiedProposalIds[0]));

    expect(review).toMatchObject({ success: true, published: false, activePropertyChanged: false, executionStatus: "not_confirmed" });
    expect(proposal).toMatchObject({ reviewStatus: "accepted", executionStatus: "not_confirmed", reviewerId: null });
    expect(audit.some((entry) => entry.action === "invoercentrum.observation_review")).toBe(true);
  });

  it("T09/T10/T14 leaves every active customer-facing table unchanged", async () => {
    expect(await activeCounts()).toEqual(baseline);
  });

  it("T13 rejects invalid source data before any partial source import is persisted", async () => {
    const invalid = { ...fixture, sourceRecordId: "TEST-OFFER-INVALID-0001", offerState: "pending" as const };
    await expect(processSyntheticOffer(db, invalid, technicalActor)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    const rejected = await db.select().from(sourceImports).where(eq(sourceImports.externalRecordId, "TEST-OFFER-INVALID-0001"));
    expect(rejected).toHaveLength(0);
  });

  it("exports verifiable batch state and resets only the synthetic batch in foreign-key-safe order", async () => {
    const beforeReset = await dashboardForBatch(db, CTO_SYNTHETIC_TEST_BATCH);
    const reset = await resetSyntheticTestBatch(db, technicalActor, CTO_SYNTHETIC_TEST_BATCH);
    const afterReset = await dashboardForBatch(db, CTO_SYNTHETIC_TEST_BATCH);

    expect(beforeReset.imports.length).toBeGreaterThanOrEqual(3);
    expect(reset).toMatchObject({ success: true, auditRetained: true });
    expect(afterReset.imports).toHaveLength(0);
    expect(afterReset.drafts).toHaveLength(0);
    expect(afterReset.evidence).toHaveLength(0);
    expect(afterReset.proposals).toHaveLength(0);
    expect(await activeCounts()).toEqual(baseline);
  });
});
