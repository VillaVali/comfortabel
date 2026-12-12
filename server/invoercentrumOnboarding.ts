import { createHash } from "node:crypto";
import { and, asc, eq, inArray } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { getDb } from "./db";
import { auditLog, syntheticOnboardingAuthorizations, syntheticOnboardingCases } from "../drizzle/schema";
import {
  SPRINT7A_SYNTHETIC_TEST_BATCH,
  assertSprint7aFixture,
  createSprint7aFixtures,
  isSprint7aSyntheticBatch,
  type Sprint7aCaseKey,
} from "../shared/invoercentrum";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type Actor = { label: string };
type ReviewDecision = "approved" | "rejected" | "needs_more_evidence";

const CASE_KEYS = ["001", "002", "003", "004", "005"] as const;

function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function fail(code: "FORBIDDEN" | "NOT_FOUND" | "CONFLICT" | "BAD_REQUEST", message: string): never {
  throw new TRPCError({ code, message });
}

function assertBatch(batch: string) {
  if (!isSprint7aSyntheticBatch(batch)) fail("FORBIDDEN", "Alleen de vaste, afgeschermde Sprint 7A-testbatch is beschikbaar.");
}

function assertCaseKey(caseKey: string): asserts caseKey is Sprint7aCaseKey {
  if (!(CASE_KEYS as readonly string[]).includes(caseKey)) fail("FORBIDDEN", "Dit onboardingdossier bestaat niet in de vaste Sprint 7A-fixtures.");
}

function releaseStatus(input: {
  sourceStatus: "registered" | "rejected";
  objectVerificationStatus: "verified" | "missing" | "conflict";
  evidenceStatus: "complete" | "missing";
  reviewStatus: "pending" | "approved" | "rejected" | "needs_more_evidence";
  authorizationStatus: "not_granted" | "granted" | "revoked";
}) {
  if (input.sourceStatus !== "registered") return "blocked_source" as const;
  if (input.objectVerificationStatus !== "verified") return "blocked_object" as const;
  if (input.evidenceStatus !== "complete") return "blocked_evidence" as const;
  if (input.reviewStatus !== "approved") return "blocked_review" as const;
  if (input.authorizationStatus !== "granted") return "blocked_authorization" as const;
  return "ready_for_separate_release" as const;
}

async function criticalAudit(
  db: Pick<Db, "insert">,
  actor: Actor,
  action: string,
  caseId: number | null,
  metadata: Record<string, unknown>,
) {
  try {
    await db.insert(auditLog).values({
      actorUserId: null,
      action,
      entityType: "syntheticOnboardingCase",
      entityId: caseId,
      previousValue: null,
      newValue: JSON.stringify({
        testBatchKey: SPRINT7A_SYNTHETIC_TEST_BATCH,
        actorRole: actor.label.split("_")[0] ?? "technical",
        ...metadata,
      }),
      ipAddress: null,
    });
  } catch (error) {
    console.error("[sprint7a] critical audit failed", { action, error });
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Beveiligingslog kon niet worden opgeslagen; onboardingactie afgebroken." });
  }
}

function hashesFor(caseKey: Sprint7aCaseKey) {
  return {
    sourceManifestHash: sha256(`s7a:source:${caseKey}:historical_fixture_synthetic:v1`),
    evidenceManifestHash: sha256(`s7a:evidence:${caseKey}:synthetic_allowlist:v1`),
    conceptManifestHash: sha256(`s7a:concept:${caseKey}:inactive_only:v1`),
  };
}

export async function seedSprint7aCases(database: Db, actor: Actor) {
  const fixtures = createSprint7aFixtures();
  if (fixtures.length !== 5 || fixtures.map((fixture) => fixture.caseKey).join(",") !== CASE_KEYS.join(",")) {
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Sprint 7A-fixturemanifest is ongeldig." });
  }

  try {
    return await database.transaction(async (tx) => {
      const existing = await tx.select().from(syntheticOnboardingCases)
        .where(eq(syntheticOnboardingCases.testBatchKey, SPRINT7A_SYNTHETIC_TEST_BATCH))
        .orderBy(asc(syntheticOnboardingCases.caseKey));
      if (existing.length) {
        if (existing.length !== 5 || existing.map((row) => row.caseKey).join(",") !== CASE_KEYS.join(",")) {
          throw new TRPCError({ code: "CONFLICT", message: "De Sprint 7A-testbatch heeft geen geldige vaste dossierverdeling." });
        }
        return { seeded: false, caseCount: 5, activePropertyChanged: false, customerFacingChanges: 0, emailSent: false, providerCall: false, invitationCount: 0 };
      }

      for (const fixture of fixtures) {
        assertSprint7aFixture(fixture);
        const conceptStatus = fixture.sourceStatus === "registered" && fixture.objectVerificationStatus === "verified" && fixture.evidenceStatus === "complete"
          ? "inactive_concept" as const
          : "not_created" as const;
        const initialRelease = releaseStatus({
          sourceStatus: fixture.sourceStatus,
          objectVerificationStatus: fixture.objectVerificationStatus,
          evidenceStatus: fixture.evidenceStatus,
          reviewStatus: "pending",
          authorizationStatus: "not_granted",
        });
        const inserted = await tx.insert(syntheticOnboardingCases).values({
          testBatchKey: SPRINT7A_SYNTHETIC_TEST_BATCH,
          caseKey: fixture.caseKey,
          label: fixture.label,
          sourceReference: fixture.sourceReference,
          ...hashesFor(fixture.caseKey),
          sourceStatus: fixture.sourceStatus,
          objectVerificationStatus: fixture.objectVerificationStatus,
          evidenceStatus: fixture.evidenceStatus,
          conceptStatus,
          reviewStatus: "pending",
          authorizationStatus: "not_granted",
          releaseStatus: initialRelease,
          redactedReason: fixture.redactedReason ?? null,
        });
        await criticalAudit(tx, actor, "s7a.case_seeded", Number(inserted[0].insertId), {
          caseKey: fixture.caseKey,
          sourceStatus: fixture.sourceStatus,
          objectVerificationStatus: fixture.objectVerificationStatus,
          evidenceStatus: fixture.evidenceStatus,
          conceptStatus,
          published: false,
          activePropertyChanged: false,
        });
      }
      return { seeded: true, caseCount: 5, activePropertyChanged: false, customerFacingChanges: 0, emailSent: false, providerCall: false, invitationCount: 0 };
    });
  } catch (error) {
    if (!(error instanceof TRPCError) || error.code !== "CONFLICT") throw error;
    const existing = await database.select().from(syntheticOnboardingCases)
      .where(eq(syntheticOnboardingCases.testBatchKey, SPRINT7A_SYNTHETIC_TEST_BATCH));
    if (existing.length === 5) return { seeded: false, caseCount: 5, activePropertyChanged: false, customerFacingChanges: 0, emailSent: false, providerCall: false, invitationCount: 0 };
    throw error;
  }
}

async function getCaseForBatch(db: Pick<Db, "select">, caseKey: string) {
  assertCaseKey(caseKey);
  const current = (await db.select().from(syntheticOnboardingCases).where(and(
    eq(syntheticOnboardingCases.testBatchKey, SPRINT7A_SYNTHETIC_TEST_BATCH),
    eq(syntheticOnboardingCases.caseKey, caseKey),
  )).limit(1))[0];
  if (!current) fail("NOT_FOUND", "Synthetisch onboardingdossier is nog niet geïnitialiseerd.");
  return current;
}

export async function reviewSprint7aCase(database: Db, input: { caseKey: string; decision: ReviewDecision }, actor: Actor) {
  assertCaseKey(input.caseKey);
  return database.transaction(async (tx) => {
    const current = await getCaseForBatch(tx, input.caseKey);
    if (current.sourceStatus !== "registered" || current.objectVerificationStatus !== "verified" || current.evidenceStatus !== "complete" || current.conceptStatus !== "inactive_concept") {
      fail("CONFLICT", "Deze dossierfase kan niet worden gereviewd voordat bron, object en bewijs volledig en inactief zijn gevalideerd.");
    }
    if (current.authorizationStatus === "granted") fail("CONFLICT", "Een geautoriseerd dossier kan niet zonder intrekking opnieuw worden gereviewd.");
    const nextRelease = releaseStatus({
      sourceStatus: current.sourceStatus,
      objectVerificationStatus: current.objectVerificationStatus,
      evidenceStatus: current.evidenceStatus,
      reviewStatus: input.decision,
      authorizationStatus: current.authorizationStatus,
    });
    await tx.update(syntheticOnboardingCases).set({
      reviewStatus: input.decision,
      releaseStatus: nextRelease,
      reviewerActorLabel: actor.label,
      reviewedAt: new Date(),
      reviewerNote: `synthetic_decision:${input.decision}`,
    }).where(eq(syntheticOnboardingCases.id, current.id));
    await criticalAudit(tx, actor, "s7a.case_reviewed", current.id, {
      caseKey: current.caseKey,
      decision: input.decision,
      releaseStatus: nextRelease,
      published: false,
      activePropertyChanged: false,
    });
    return { caseKey: current.caseKey, reviewStatus: input.decision, releaseStatus: nextRelease, activePropertyChanged: false };
  });
}

export async function authorizeSprint7aSeparateRelease(database: Db, input: { caseKey: string; reason: "independent_synthetic_review" }, actor: Actor) {
  assertCaseKey(input.caseKey);
  if (input.reason !== "independent_synthetic_review") fail("BAD_REQUEST", "Alleen de vaste synthetische vrijgavereden is toegestaan.");
  return database.transaction(async (tx) => {
    const current = await getCaseForBatch(tx, input.caseKey);
    if (current.reviewStatus !== "approved" || current.sourceStatus !== "registered" || current.objectVerificationStatus !== "verified" || current.evidenceStatus !== "complete" || current.conceptStatus !== "inactive_concept") {
      fail("CONFLICT", "Vrijgave blijft geblokkeerd totdat de inactieve conceptreview volledig is goedgekeurd.");
    }
    if (!current.reviewerActorLabel || current.reviewerActorLabel === actor.label) {
      fail("FORBIDDEN", "Dezelfde actor mag Sprint 7A-conceptreview en vrijgave-autorisatie niet uitvoeren.");
    }
    const existing = (await tx.select().from(syntheticOnboardingAuthorizations)
      .where(eq(syntheticOnboardingAuthorizations.caseId, current.id)).limit(1))[0];
    if (existing?.status === "granted") fail("CONFLICT", "Dit dossier heeft al een aparte vrijgave-autorisatie.");
    if (existing) {
      await tx.update(syntheticOnboardingAuthorizations).set({ status: "granted", authorizedActorLabel: actor.label, authorizedAt: new Date(), reason: input.reason }).where(eq(syntheticOnboardingAuthorizations.id, existing.id));
    } else {
      await tx.insert(syntheticOnboardingAuthorizations).values({ caseId: current.id, status: "granted", authorizedActorLabel: actor.label, reason: input.reason });
    }
    await tx.update(syntheticOnboardingCases).set({ authorizationStatus: "granted", releaseStatus: "ready_for_separate_release" }).where(eq(syntheticOnboardingCases.id, current.id));
    await criticalAudit(tx, actor, "s7a.release_authorized", current.id, {
      caseKey: current.caseKey,
      releaseStatus: "ready_for_separate_release",
      published: false,
      activePropertyChanged: false,
      emailSent: false,
      providerCall: false,
    });
    return { caseKey: current.caseKey, authorizationStatus: "granted" as const, releaseStatus: "ready_for_separate_release" as const, activePropertyChanged: false, customerFacingChanges: 0, emailSent: false, providerCall: false, invitationCount: 0 };
  });
}

export async function checkSprint7aActivationReadiness(database: Db, caseKey: string, actor: Actor) {
  assertCaseKey(caseKey);
  return database.transaction(async (tx) => {
    const current = await getCaseForBatch(tx, caseKey);
    if (current.releaseStatus !== "ready_for_separate_release" || current.authorizationStatus !== "granted") {
      fail("FORBIDDEN", "Klantactivatie-readiness is geblokkeerd: de afzonderlijke vrijgave ontbreekt of is niet geldig.");
    }
    await criticalAudit(tx, actor, "s7a.activation_readiness_simulated", current.id, {
      caseKey: current.caseKey,
      readiness: "customer_activation_readiness_simulated",
      productionGate: "disabled",
      published: false,
      activePropertyChanged: false,
      customerFacingChanges: 0,
      emailSent: false,
      providerCall: false,
      invitationCount: 0,
    });
    return {
      caseKey: current.caseKey,
      readiness: "customer_activation_readiness_simulated" as const,
      productionGate: "disabled" as const,
      released: false,
      activePropertyChanged: false,
      customerFacingChanges: 0,
      emailSent: false,
      providerCall: false,
      invitationCount: 0,
    };
  });
}

export async function sprint7aDashboard(database: Db) {
  const cases = await database.select().from(syntheticOnboardingCases)
    .where(eq(syntheticOnboardingCases.testBatchKey, SPRINT7A_SYNTHETIC_TEST_BATCH))
    .orderBy(asc(syntheticOnboardingCases.caseKey));
  const authorizations = cases.length
    ? await database.select().from(syntheticOnboardingAuthorizations).where(inArray(syntheticOnboardingAuthorizations.caseId, cases.map((item) => item.id)))
    : [];
  const authorizationsByCase = new Map(authorizations.map((item) => [item.caseId, item.status]));
  return {
    testBatchKey: SPRINT7A_SYNTHETIC_TEST_BATCH,
    syntheticOnly: true,
    productionReleaseAvailable: false,
    cases: cases.map((item) => ({
      caseKey: item.caseKey,
      label: item.label,
      sourceStatus: item.sourceStatus,
      objectVerificationStatus: item.objectVerificationStatus,
      evidenceStatus: item.evidenceStatus,
      conceptStatus: item.conceptStatus,
      reviewStatus: item.reviewStatus,
      authorizationStatus: item.authorizationStatus,
      authorizationRecorded: authorizationsByCase.get(item.id) === "granted",
      releaseStatus: item.releaseStatus,
      redactedReason: item.redactedReason,
    })),
    metrics: {
      total: cases.length,
      blocked: cases.filter((item) => item.releaseStatus.startsWith("blocked_")).length,
      readyForSeparateRelease: cases.filter((item) => item.releaseStatus === "ready_for_separate_release").length,
    },
    activePropertyChanged: false,
    customerFacingChanges: 0,
    emailSent: false,
    providerCall: false,
    invitationCount: 0,
  };
}

export async function resetSprint7aCases(database: Db, actor: Actor) {
  return database.transaction(async (tx) => {
    const cases = await tx.select({ id: syntheticOnboardingCases.id }).from(syntheticOnboardingCases)
      .where(eq(syntheticOnboardingCases.testBatchKey, SPRINT7A_SYNTHETIC_TEST_BATCH));
    const caseIds = cases.map((item) => item.id);
    if (caseIds.length) await tx.delete(syntheticOnboardingAuthorizations).where(inArray(syntheticOnboardingAuthorizations.caseId, caseIds));
    if (caseIds.length) await tx.delete(syntheticOnboardingCases).where(inArray(syntheticOnboardingCases.id, caseIds));
    await criticalAudit(tx, actor, "s7a.synthetic_reset", null, {
      removedCaseCount: caseIds.length,
      retainedAudit: true,
      activePropertyChanged: false,
      customerFacingChanges: 0,
    });
    return { reset: true, removedCaseCount: caseIds.length, activePropertyChanged: false, customerFacingChanges: 0, emailSent: false, providerCall: false, invitationCount: 0 };
  });
}
