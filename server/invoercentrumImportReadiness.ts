import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { getDb } from "./db";
import {
  partnerAuditEvents,
  partnerAssertions,
  partnerSubmissions,
  passportDrafts,
  sourceImports,
  syntheticImportPlans,
} from "../drizzle/schema";
import { SPRINT6_SYNTHETIC_TEST_BATCH } from "../shared/invoercentrum";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type ImportReadinessActor = { label: string };
type SourceKind = "offer" | "invoice" | "completion_report";
type PlannedWorkStatus = "offered" | "invoiced" | "completed_claimed" | "completed_verified" | "unknown";

const CASE_KEYS = ["001", "002", "003", "004", "005"] as const;
type CaseKey = (typeof CASE_KEYS)[number];

function fail(code: "BAD_REQUEST" | "CONFLICT" | "FORBIDDEN" | "NOT_FOUND", message: string): never {
  throw new TRPCError({ code, message });
}

function hash(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function caseKey(value: string): asserts value is CaseKey {
  if (!(CASE_KEYS as readonly string[]).includes(value)) {
    fail("FORBIDDEN", "Alleen de vijf vaste, synthetische Mini Pilot-dossiers zijn toegestaan.");
  }
}

function deriveWorkStatus(sourceKind: SourceKind, completionState: string): PlannedWorkStatus {
  if (completionState === "completed_verified") return "completed_verified";
  if (completionState === "completed_claimed") return "completed_claimed";
  if (sourceKind === "invoice") return "invoiced";
  if (sourceKind === "offer") return "offered";
  return "unknown";
}

/**
 * Records a prospective import plan only. It never resolves aliases to active
 * identities, nor imports into customers, users, properties or memberships.
 */
export async function recordSyntheticImportPlan(
  database: Db,
  input: { caseKey: string; draftId: number | null; sourceKind: SourceKind; testFaultAfterPlanWrite?: boolean },
  actor: ImportReadinessActor,
) {
  caseKey(input.caseKey);
  if (input.testFaultAfterPlanWrite && process.env.NODE_ENV !== "test") {
    fail("FORBIDDEN", "De synthetische rollbacktest is uitsluitend beschikbaar tijdens tests.");
  }
  return database.transaction(async (tx) => {
    const existing = (await tx.select().from(syntheticImportPlans).where(and(
      eq(syntheticImportPlans.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH),
      eq(syntheticImportPlans.caseKey, input.caseKey),
    )).limit(1))[0];
    if (existing) {
      return { planId: existing.id, caseKey: existing.caseKey, disposition: existing.disposition, replayed: true, activeWriteAttempts: existing.activeWriteAttempts };
    }

    if (input.draftId === null) {
      if (input.caseKey !== "004" && input.caseKey !== "005") fail("BAD_REQUEST", "Alleen een synthetisch bronduplicaat of parserafwijzing mag zonder concept worden vastgelegd.");
      const disposition = input.caseKey === "004" ? "duplicate" as const : "rejected" as const;
      const planHash = hash({ batch: SPRINT6_SYNTHETIC_TEST_BATCH, caseKey: input.caseKey, sourceKind: input.sourceKind, disposition });
      const inserted = await tx.insert(syntheticImportPlans).values({
        testBatchKey: SPRINT6_SYNTHETIC_TEST_BATCH,
        passportDraftId: null,
        sourceImportId: null,
        caseKey: input.caseKey,
        planHash,
        customerAlias: `mp5-customer-${input.caseKey}`,
        userAlias: `mp5-user-${input.caseKey}`,
        propertyAlias: `mp5-property-${input.caseKey}`,
        membershipAlias: `mp5-membership-${input.caseKey}`,
        disposition,
        sourceKind: input.sourceKind,
        workStatus: "unknown",
        reliabilityScore: 0,
        reliabilityBasis: "parser_rejected_before_staging",
        activeWriteAttempts: 0,
      });
      const planId = Number(inserted[0].insertId);
      if (input.testFaultAfterPlanWrite) throw new Error("SYNTHETIC_IMPORT_PLAN_TEST_ROLLBACK");
      await tx.insert(partnerAuditEvents).values({
        testBatchKey: SPRINT6_SYNTHETIC_TEST_BATCH,
        tenantKey: "s6-import-readiness",
        action: input.caseKey === "004" ? "partner.import_plan_duplicate" : "partner.import_plan_rejected",
        correlationId: `mp5-plan-${input.caseKey}`,
        payloadHash: planHash,
        redactedMetadata: JSON.stringify({ caseKey: input.caseKey, sourceKind: input.sourceKind, actor: actor.label, stagingOnly: true, activeWriteAttempts: 0 }),
      });
      return { planId, caseKey: input.caseKey, disposition, replayed: false, activeWriteAttempts: 0 };
    }

    const draft = (await tx.select({ draft: passportDrafts, sourceImport: sourceImports }).from(passportDrafts)
      .innerJoin(sourceImports, eq(passportDrafts.sourceImportId, sourceImports.id))
      .where(and(
        eq(passportDrafts.id, input.draftId),
        eq(passportDrafts.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH),
        eq(sourceImports.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH),
      )).limit(1))[0];
    if (!draft) fail("NOT_FOUND", "Inactief synthetisch concept ontbreekt.");
    if (draft.draft.privacyStatus !== "inactief" || draft.draft.customerLinkStatus !== "none" || draft.draft.candidatePropertyId !== null) {
      fail("CONFLICT", "Alleen een niet-gekoppeld, inactief concept kan een importplan ontvangen.");
    }

    const assertion = (await tx.select({ assertion: partnerAssertions }).from(partnerAssertions)
      .innerJoin(partnerSubmissions, eq(partnerAssertions.submissionId, partnerSubmissions.id))
      .where(and(
        eq(partnerAssertions.passportDraftId, draft.draft.id),
        eq(partnerSubmissions.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH),
      )).limit(1))[0]?.assertion;
    if (!assertion) fail("NOT_FOUND", "Synthetische werkregel voor importplan ontbreekt.");

    const disposition = draft.draft.status === "review_nodig" ? "review_required" as const : "ready_for_human_review" as const;
    const workStatus = deriveWorkStatus(input.sourceKind, assertion.completionState);
    const planHash = hash({
      batch: SPRINT6_SYNTHETIC_TEST_BATCH,
      caseKey: input.caseKey,
      draftKey: draft.draft.draftKey,
      sourceLineageKey: draft.sourceImport.sourceLineageKey,
      sourceKind: input.sourceKind,
      workStatus,
      reliabilityScore: assertion.reliabilityScore,
      disposition,
    });
    const inserted = await tx.insert(syntheticImportPlans).values({
      testBatchKey: SPRINT6_SYNTHETIC_TEST_BATCH,
      passportDraftId: draft.draft.id,
      sourceImportId: draft.sourceImport.id,
      caseKey: input.caseKey,
      planHash,
      customerAlias: `mp5-customer-${input.caseKey}`,
      userAlias: `mp5-user-${input.caseKey}`,
      propertyAlias: `mp5-property-${input.caseKey}`,
      membershipAlias: `mp5-membership-${input.caseKey}`,
      disposition,
      sourceKind: input.sourceKind,
      workStatus,
      reliabilityScore: assertion.reliabilityScore,
      reliabilityBasis: assertion.reliabilityBasis,
      activeWriteAttempts: 0,
    });
    const planId = Number(inserted[0].insertId);
    if (input.testFaultAfterPlanWrite) throw new Error("SYNTHETIC_IMPORT_PLAN_TEST_ROLLBACK");
    await tx.insert(partnerAuditEvents).values({
      testBatchKey: SPRINT6_SYNTHETIC_TEST_BATCH,
      tenantKey: "s6-import-readiness",
      action: "partner.import_plan_recorded",
      correlationId: `mp5-plan-${input.caseKey}`,
      payloadHash: planHash,
      redactedMetadata: JSON.stringify({ caseKey: input.caseKey, sourceKind: input.sourceKind, disposition, workStatus, actor: actor.label, stagingOnly: true, activeWriteAttempts: 0 }),
    });
    return { planId, caseKey: input.caseKey, disposition, replayed: false, activeWriteAttempts: 0 };
  });
}
