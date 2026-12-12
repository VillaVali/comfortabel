import { createHash } from "node:crypto";
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { z } from "zod";
import { and, desc, eq, inArray } from "drizzle-orm";
import { TrpcContext } from "./context";
import { getDb } from "./db";
import {
  auditLog,
  evidenceRecords,
  observationProposals,
  passportDrafts,
  sourceImports,
  syntheticImportBatches,
  syntheticImportExceptions,
  syntheticImportRecords,
  videoChunks,
  videoProcessingJobs,
  videoSessions,
  videoTimelineProposals,
} from "../drizzle/schema";
import {
  CTO_SYNTHETIC_TEST_BATCH,
  canonicalJson,
  EVIDENCE_TYPES,
  MAX_CONCEPT_DOCUMENT_BYTES,
  SPRINT3_SYNTHETIC_TEST_BATCH,
  SPRINT4_SYNTHETIC_TEST_BATCH,
  SPRINT5_MAX_CONCURRENCY,
  SPRINT5_SYNTHETIC_TEST_BATCH,
  SPRINT6_PARTNER_PROFILES,
  SPRINT6_SYNTHETIC_TEST_BATCH,
  SPRINT7A_SYNTHETIC_TEST_BATCH,
  createSprint6SyntheticEnvelope,
  isAllowedEvidenceMime,
  isSyntheticWorksiteVerified,
  moneybirdEvidenceKey,
  moneybirdSourceLineageKey,
  normalizeAddressKey,
  validatePartnerCsv,
  validateSyntheticOffer,
  type EvidenceType,
  type SyntheticMoneybirdOffer,
} from "../shared/invoercentrum";
import { clientIp } from "./lib/audit";
import { reviewPrivateSyntheticEvidence, safeEvidenceForDashboard } from "./invoercentrumEvidence";
import {
  reviewManualVideoTimelineProposal,
  videoDashboardForBatch,
} from "./invoercentrumVideo";
import {
  reviewSprint4Exception,
  runSprint4Batch,
  sprint4Dashboard,
} from "./invoercentrumBatch";
import { resetSprint5Queue, runSprint5Queue, sprint5Dashboard } from "./invoercentrumQueue";
import {
  partnerDashboard,
  resetSprint6PartnerData,
  reviewPartnerAssertion,
  revokeSyntheticPartnerCredential,
  seedSprint6SyntheticPartners,
  submitPartnerEnvelope,
  syntheticPartnerPrincipal,
} from "./invoercentrumPartner";
import {
  authorizeSprint7aSeparateRelease,
  checkSprint7aActivationReadiness,
  resetSprint7aCases,
  reviewSprint7aCase,
  seedSprint7aCases,
  sprint7aDashboard,
} from "./invoercentrumOnboarding";

const t = initTRPC.context<TrpcContext>().create({ transformer: superjson });
const protectedProcedure = t.procedure.use(({ ctx, next }) => {
  if (!ctx.user) throw new TRPCError({ code: "UNAUTHORIZED" });
  return next({ ctx: { ...ctx, user: ctx.user } });
});

// Sprint verification is deliberately restricted to the accountable internal roles.
const testAdminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "admin" && ctx.user.role !== "manager") {
    throw new TRPCError({ code: "FORBIDDEN" });
  }
  return next({ ctx });
});

const testWriteAdminProcedure = testAdminProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
  return next({ ctx });
});

const syntheticWorkSiteSchema = z.object({
  street: z.string().trim().min(1).max(200),
  houseNumber: z.string().trim().min(1).max(20),
  addition: z.string().trim().max(20).optional(),
  houseLetter: z.string().trim().max(5).optional(),
  postalCode: z.string().trim().min(6).max(10),
  city: z.string().trim().min(1).max(100),
  isSynthetic: z.boolean(),
  status: z.string().trim().min(1).max(80),
});

const syntheticOfferSchema = z.object({
  fixture: z.literal(true),
  source: z.literal("moneybird_simulated"),
  administrationId: z.string().trim().min(1).max(160),
  sourceRecordId: z.string().trim().min(1).max(160),
  sourceVersion: z.string().trim().min(1).max(80),
  offerNumber: z.string().trim().min(1).max(160),
  offerState: z.enum(["accepted", "pending", "rejected"]),
  acceptanceMethod: z.string().trim().min(1).max(160),
  acceptedAt: z.string().datetime({ offset: true }),
  acceptanceEvidence: z.object({
    mode: z.literal("synthetic"),
    verifiedWithLiveProvider: z.literal(false),
  }),
  workSite: syntheticWorkSiteSchema.optional(),
  billingAddressMatchesWorkSite: z.boolean(),
  customerIdentity: z.null(),
  personalDataEnabled: z.literal(false),
  userAccessEnabled: z.literal(false),
  subscriptionActive: z.literal(false),
  workItems: z.array(z.object({
    component: z.string().trim().min(1).max(120),
    scope: z.string().trim().min(1).max(2000),
    scopeEvidence: z.string().trim().min(1).max(160),
    executionStatus: z.literal("NOT_CONFIRMED"),
    completedAt: z.null(),
  })).min(1).max(100),
  expectedResult: z.object({
    conceptStatus: z.literal("DRAFT_INACTIVE"),
    confirmedExecutionCount: z.literal(0),
    activeUserCount: z.literal(0),
    invitationCount: z.literal(0),
    customerFacingChanges: z.literal(0),
  }).optional(),
});

type InvoercentrumDb = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type ImportActor = { userId?: number; label: string; ipAddress?: string | null };
type ImportResult = {
  sourceImportId: number;
  draftId: number | null;
  evidenceId: number | null;
  proposalIds: number[];
  duplicate: boolean;
  status: "processed_to_draft" | "unbound_review_required";
  evidenceKey: string;
  sourceLineageKey: string;
  versionHistoryCount: number;
  customerFacingChanges: 0;
  liveProviderCall: false;
};

function json(value: unknown): string {
  return JSON.stringify(value);
}

function payloadHash(offer: SyntheticMoneybirdOffer): string {
  return createHash("sha256").update(canonicalJson(offer)).digest("hex");
}

function addressFields(offer: SyntheticMoneybirdOffer) {
  const address = offer.workSite;
  return {
    street: address?.street,
    houseNumber: address?.houseNumber,
    addition: address?.addition,
    houseLetter: address?.houseLetter,
    postalCode: address?.postalCode,
    city: address?.city,
    normalizedAddressKey: normalizeAddressKey(address),
  };
}

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code?: string }).code === "ER_DUP_ENTRY";
}

async function criticalAudit(
  db: Pick<InvoercentrumDb, "insert">,
  actor: ImportActor,
  entry: { action: string; entityType: string; entityId?: number; newValue?: unknown; previousValue?: unknown },
) {
  try {
    await db.insert(auditLog).values({
      actorUserId: actor.userId ?? null,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      previousValue: entry.previousValue === undefined ? null : json(entry.previousValue),
      newValue: entry.newValue === undefined ? null : json(entry.newValue),
      ipAddress: actor.ipAddress ?? null,
    });
  } catch (error) {
    console.error("[invoercentrum] critical audit failed", { action: entry.action, error });
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Beveiligingslog kon niet worden opgeslagen; actie afgebroken." });
  }
}

function assertValidOffer(offer: SyntheticMoneybirdOffer) {
  const errors = validateSyntheticOffer(offer);
  if (errors.length > 0) {
    throw new TRPCError({ code: "BAD_REQUEST", message: errors.join("; ") });
  }
}

async function findExistingImport(db: Pick<InvoercentrumDb, "select">, offer: SyntheticMoneybirdOffer) {
  return (await db.select().from(sourceImports).where(and(
    eq(sourceImports.sourceSystem, offer.source),
    eq(sourceImports.sourceAccount, offer.administrationId),
    eq(sourceImports.externalRecordId, offer.sourceRecordId),
    eq(sourceImports.sourceVersion, offer.sourceVersion),
  )).limit(1))[0];
}

/**
 * The only source-to-concept processor. It accepts synthetic fixtures only and
 * writes atomically to the isolated concept layer plus the append-only audit log.
 */
export type InvoercentrumTransaction = Pick<InvoercentrumDb, "select" | "insert" | "update">;

export async function processSyntheticOffer(
  database: InvoercentrumDb,
  offer: SyntheticMoneybirdOffer,
  actor: ImportActor,
  testBatchKey: string = CTO_SYNTHETIC_TEST_BATCH,
): Promise<ImportResult> {
  assertValidOffer(offer);
  if (testBatchKey !== CTO_SYNTHETIC_TEST_BATCH && testBatchKey !== "sprint4-batch-verify-2026-10-17" && testBatchKey !== SPRINT5_SYNTHETIC_TEST_BATCH) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Alleen afgeschermde synthetische testbatches zijn beschikbaar." });
  }
  return database.transaction(async (tx) => processSyntheticOfferInTransaction(tx, offer, actor, testBatchKey));
}

/** Reusable transaction body: a batch item, its downstream concept records and its audit commit together or not at all. */
export async function processSyntheticOfferInTransaction(
  database: InvoercentrumTransaction,
  offer: SyntheticMoneybirdOffer,
  actor: ImportActor,
  testBatchKey: string = CTO_SYNTHETIC_TEST_BATCH,
): Promise<ImportResult> {
  assertValidOffer(offer);
  if (testBatchKey !== CTO_SYNTHETIC_TEST_BATCH && testBatchKey !== "sprint4-batch-verify-2026-10-17" && testBatchKey !== SPRINT5_SYNTHETIC_TEST_BATCH) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Alleen afgeschermde synthetische testbatches zijn beschikbaar." });
  }

  const evidenceKey = moneybirdEvidenceKey(offer);
  const lineageKey = moneybirdSourceLineageKey(offer);
  const hash = payloadHash(offer);
  let existing = await findExistingImport(database, offer);
    if (existing) {
      if (existing.payloadHash !== hash) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "Deze bronversie bestaat al met een andere inhoud; verhoog eerst de sourceVersion.",
        });
      }
      const existingDraft = (await database.select({ id: passportDrafts.id }).from(passportDrafts)
        .where(eq(passportDrafts.sourceImportId, existing.id)).limit(1))[0];
      const history = await database.select({ id: sourceImports.id }).from(sourceImports)
        .where(eq(sourceImports.sourceLineageKey, lineageKey));
      await criticalAudit(database, actor, {
        action: "invoercentrum.source_duplicate",
        entityType: "sourceImport",
        entityId: existing.id,
        newValue: { testBatchKey, evidenceKey, duplicate: true, actorLabel: actor.label },
      });
      return {
        sourceImportId: existing.id,
        draftId: existingDraft?.id ?? null,
        evidenceId: null,
        proposalIds: [],
        duplicate: true,
        status: existing.status === "unbound_review_required" ? "unbound_review_required" : "processed_to_draft",
        evidenceKey,
        sourceLineageKey: lineageKey,
        versionHistoryCount: history.length,
        customerFacingChanges: 0,
        liveProviderCall: false,
      };
    }

    const verifiedWorksite = isSyntheticWorksiteVerified(offer.workSite);
    let sourceImportId: number;
    try {
      const sourceResult = await database.insert(sourceImports).values({
        testBatchKey,
        sourceSystem: offer.source,
        sourceAccount: offer.administrationId,
        externalRecordId: offer.sourceRecordId,
        sourceVersion: offer.sourceVersion,
        sourceLineageKey: lineageKey,
        offerNumber: offer.offerNumber,
        acceptanceMethod: offer.acceptanceMethod,
        acceptedAt: new Date(offer.acceptedAt),
        sourceIntegrityStatus: "synthetic_only",
        worksiteStatus: verifiedWorksite ? "synthetic_verified" : "unbound_review_required",
        status: verifiedWorksite ? "processed_to_draft" : "unbound_review_required",
        payloadHash: hash,
        metadata: json({
          fixture: true,
          acceptanceEvidence: offer.acceptanceEvidence,
          billingAddressMatchesWorkSite: offer.billingAddressMatchesWorkSite,
          customerIdentity: null,
          personalDataEnabled: false,
          userAccessEnabled: false,
          subscriptionActive: false,
        }),
        createdBy: actor.userId ?? null,
        actorLabel: actor.label,
      });
      sourceImportId = Number(sourceResult[0].insertId);
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      existing = await findExistingImport(database, offer);
      if (!existing) throw error;
      if (existing.payloadHash !== hash) {
        throw new TRPCError({ code: "CONFLICT", message: "Deze bronversie bestaat al met een andere inhoud; verhoog eerst de sourceVersion." });
      }
      const history = await database.select({ id: sourceImports.id }).from(sourceImports)
        .where(eq(sourceImports.sourceLineageKey, lineageKey));
      await criticalAudit(database, actor, {
        action: "invoercentrum.source_duplicate",
        entityType: "sourceImport",
        entityId: existing.id,
        newValue: { testBatchKey, evidenceKey, duplicate: true, actorLabel: actor.label },
      });
      return {
        sourceImportId: existing.id,
        draftId: null,
        evidenceId: null,
        proposalIds: [],
        duplicate: true,
        status: existing.status === "unbound_review_required" ? "unbound_review_required" : "processed_to_draft",
        evidenceKey,
        sourceLineageKey: lineageKey,
        versionHistoryCount: history.length,
        customerFacingChanges: 0,
        liveProviderCall: false,
      };
    }

    if (!verifiedWorksite) {
      await criticalAudit(database, actor, {
        action: "invoercentrum.source_unbound",
        entityType: "sourceImport",
        entityId: sourceImportId,
        newValue: { testBatchKey, evidenceKey, worksiteStatus: "UNBOUND_REVIEW_REQUIRED", actorLabel: actor.label },
      });
      return {
        sourceImportId,
        draftId: null,
        evidenceId: null,
        proposalIds: [],
        duplicate: false,
        status: "unbound_review_required",
        evidenceKey,
        sourceLineageKey: lineageKey,
        versionHistoryCount: 1,
        customerFacingChanges: 0,
        liveProviderCall: false,
      };
    }

    // A synthetic worksite is never looked up or merged into an active property.
    const address = addressFields(offer);
    const draftResult = await database.insert(passportDrafts).values({
      sourceImportId,
      testBatchKey,
      draftKey: `draft:${evidenceKey}`,
      sourceSummary: `Fictieve Moneybird-offerte ${offer.offerNumber}`,
      status: "draft_inactive",
      ...address,
      candidatePropertyId: null,
      matchStatus: "unmatched",
      privacyStatus: "inactief",
      customerLinkStatus: "none",
      createdBy: actor.userId ?? null,
    });
    const draftId = Number(draftResult[0].insertId);
    const evidenceResult = await database.insert(evidenceRecords).values({
      sourceImportId,
      testBatchKey,
      passportDraftId: draftId,
      evidenceType: "moneybird_offer",
      sourceSystem: offer.source,
      sourceAccount: offer.administrationId,
      externalRecordId: offer.sourceRecordId,
      sourceVersion: offer.sourceVersion,
      originalName: `${offer.offerNumber}.synthetic.json`,
      mimeType: "application/json",
      sizeBytes: Buffer.byteLength(json(offer)),
      checksum: hash,
      evidenceLocation: `synthetic://moneybird/${offer.sourceRecordId}/${offer.sourceVersion}`,
      metadata: json({
        acceptedAt: offer.acceptedAt,
        acceptanceMethod: offer.acceptanceMethod,
        acceptanceStatus: offer.offerState,
        sourceIntegrityStatus: "synthetic_only",
      }),
      status: "goedgekeurd_voor_concept",
      createdBy: actor.userId ?? null,
    });
    const evidenceId = Number(evidenceResult[0].insertId);
    const proposalIds: number[] = [];
    for (let index = 0; index < offer.workItems.length; index += 1) {
      const line = offer.workItems[index];
      const proposalResult = await database.insert(observationProposals).values({
        testBatchKey,
        passportDraftId: draftId,
        evidenceId,
        component: line.component,
        observationType: "agreed_scope",
        rawObservation: line.scope,
        extractedValue: null,
        unit: null,
        evidenceLocation: `offerte-regel:${index + 1}:${line.scopeEvidence}`,
        verificationStatus: "source_verified",
        // Accepted scope is explicitly separate from proof of completed work.
        workStatus: "accepted",
        executionStatus: "not_confirmed",
        confidence: 90,
        retentionClass: "synthetic_test_only",
        personalDataClass: "none",
        accessPolicy: "test_admin_only",
      });
      proposalIds.push(Number(proposalResult[0].insertId));
    }
    const history = await database.select({ id: sourceImports.id }).from(sourceImports)
      .where(eq(sourceImports.sourceLineageKey, lineageKey));
    await criticalAudit(database, actor, {
      action: "invoercentrum.source_processed",
      entityType: "sourceImport",
      entityId: sourceImportId,
      newValue: {
        testBatchKey,
        draftId,
        evidenceId,
        evidenceKey,
        sourceLineageKey: lineageKey,
        sourceVersion: offer.sourceVersion,
        worksiteStatus: "synthetic_verified",
        conceptStatus: "DRAFT_INACTIVE",
        executionStatus: "NOT_CONFIRMED",
        proposalCount: proposalIds.length,
        actorLabel: actor.label,
      },
    });
    return {
      sourceImportId,
      draftId,
      evidenceId,
      proposalIds,
      duplicate: false,
      status: "processed_to_draft" as const,
      evidenceKey,
      sourceLineageKey: lineageKey,
      versionHistoryCount: history.length,
      customerFacingChanges: 0,
      liveProviderCall: false,
    };

}

export async function dashboardForBatch(db: InvoercentrumDb, testBatchKey: string) {
  const imports = await db.select().from(sourceImports)
    .where(eq(sourceImports.testBatchKey, testBatchKey))
    .orderBy(desc(sourceImports.createdAt)).limit(100);
  const drafts = await db.select().from(passportDrafts)
    .where(eq(passportDrafts.testBatchKey, testBatchKey))
    .orderBy(desc(passportDrafts.updatedAt)).limit(100);
  const evidence = await db.select().from(evidenceRecords)
    .where(eq(evidenceRecords.testBatchKey, testBatchKey))
    .orderBy(desc(evidenceRecords.createdAt)).limit(100);
  const proposals = await db.select().from(observationProposals)
    .where(eq(observationProposals.testBatchKey, testBatchKey))
    .orderBy(desc(observationProposals.createdAt)).limit(200);
  return {
    testBatchKey,
    imports,
    drafts,
    // Never return raw metadata or a private object key to the browser.
    evidence: evidence.map(safeEvidenceForDashboard),
    proposals,
    safety: {
      privacyStatus: "inactief" as const,
      customerLinks: "none" as const,
      sideEffects: "geen accounts, memberships, abonnementen, mails, providercalls of publicatie",
    },
  };
}

export async function reviewSyntheticObservation(
  database: InvoercentrumDb,
  input: { id: number; decision: "accepted" | "corrected" | "rejected" | "needs_more_evidence"; reviewerNote?: string; correctedValue?: string },
  actor: ImportActor,
  testBatchKey = CTO_SYNTHETIC_TEST_BATCH,
) {
  return database.transaction(async (tx) => {
    const current = await tx.select().from(observationProposals).where(and(
      eq(observationProposals.id, input.id),
      eq(observationProposals.testBatchKey, testBatchKey),
    )).limit(1);
    if (!current[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Observatievoorstel niet gevonden in deze testbatch." });
    const nextValue = input.correctedValue ?? current[0].extractedValue;
    await tx.update(observationProposals).set({
      reviewStatus: input.decision,
      extractedValue: nextValue,
      reviewerId: actor.userId ?? null,
      reviewedAt: new Date(),
      reviewerNote: input.reviewerNote ?? `reviewed_by:${actor.label}`,
    }).where(eq(observationProposals.id, input.id));
    await criticalAudit(tx, actor, {
      action: "invoercentrum.observation_review",
      entityType: "observationProposal",
      entityId: input.id,
      previousValue: { reviewStatus: current[0].reviewStatus, extractedValue: current[0].extractedValue },
      newValue: { testBatchKey, reviewStatus: input.decision, extractedValue: nextValue, actorLabel: actor.label },
    });
    return { success: true, published: false, activePropertyChanged: false, executionStatus: current[0].executionStatus };
  });
}

export async function resetSyntheticTestBatch(
  database: InvoercentrumDb,
  actor: ImportActor,
  testBatchKey: string = CTO_SYNTHETIC_TEST_BATCH,
) {
  return database.transaction(async (tx) => {
    const batch = (await tx.select({ id: syntheticImportBatches.id }).from(syntheticImportBatches)
      .where(eq(syntheticImportBatches.testBatchKey, testBatchKey)).limit(1))[0];
    const batchRecords = batch
      ? await tx.select({ id: syntheticImportRecords.id }).from(syntheticImportRecords).where(eq(syntheticImportRecords.batchId, batch.id))
      : [];
    const batchExceptions = batch
      ? await tx.select({ id: syntheticImportExceptions.id }).from(syntheticImportExceptions).where(eq(syntheticImportExceptions.batchId, batch.id))
      : [];
    const videoTimeline = await tx.select({ id: videoTimelineProposals.id }).from(videoTimelineProposals)
      .where(eq(videoTimelineProposals.testBatchKey, testBatchKey));
    const videoJobs = await tx.select({ id: videoProcessingJobs.id }).from(videoProcessingJobs)
      .where(eq(videoProcessingJobs.testBatchKey, testBatchKey));
    const chunks = await tx.select({ id: videoChunks.id }).from(videoChunks)
      .where(eq(videoChunks.testBatchKey, testBatchKey));
    const video = await tx.select({ id: videoSessions.id }).from(videoSessions)
      .where(eq(videoSessions.testBatchKey, testBatchKey));
    const proposals = await tx.select({ id: observationProposals.id }).from(observationProposals)
      .where(eq(observationProposals.testBatchKey, testBatchKey));
    const evidence = await tx.select({ id: evidenceRecords.id }).from(evidenceRecords)
      .where(eq(evidenceRecords.testBatchKey, testBatchKey));
    const drafts = await tx.select({ id: passportDrafts.id }).from(passportDrafts)
      .where(eq(passportDrafts.testBatchKey, testBatchKey));
    const imports = await tx.select({ id: sourceImports.id }).from(sourceImports)
      .where(eq(sourceImports.testBatchKey, testBatchKey));
    await criticalAudit(tx, actor, {
      action: "invoercentrum.batch_reset",
      entityType: "syntheticBatch",
      newValue: { testBatchKey, removed: { batchExceptions: batchExceptions.length, batchRecords: batchRecords.length, batches: batch ? 1 : 0, videoTimeline: videoTimeline.length, videoJobs: videoJobs.length, chunks: chunks.length, videoSessions: video.length, proposals: proposals.length, evidence: evidence.length, drafts: drafts.length, sourceImports: imports.length }, actorLabel: actor.label },
    });
    if (batch) {
      if (batchRecords.length > 0) {
        await tx.delete(syntheticImportExceptions).where(inArray(syntheticImportExceptions.recordId, batchRecords.map((record) => record.id)));
      }
      await tx.delete(syntheticImportExceptions).where(eq(syntheticImportExceptions.batchId, batch.id));
      await tx.delete(syntheticImportRecords).where(eq(syntheticImportRecords.batchId, batch.id));
      await tx.delete(syntheticImportBatches).where(eq(syntheticImportBatches.id, batch.id));
    }
    await tx.delete(videoTimelineProposals).where(eq(videoTimelineProposals.testBatchKey, testBatchKey));
    await tx.delete(videoProcessingJobs).where(eq(videoProcessingJobs.testBatchKey, testBatchKey));
    await tx.delete(videoChunks).where(eq(videoChunks.testBatchKey, testBatchKey));
    await tx.delete(videoSessions).where(eq(videoSessions.testBatchKey, testBatchKey));
    await tx.delete(observationProposals).where(eq(observationProposals.testBatchKey, testBatchKey));
    await tx.delete(evidenceRecords).where(eq(evidenceRecords.testBatchKey, testBatchKey));
    await tx.delete(passportDrafts).where(eq(passportDrafts.testBatchKey, testBatchKey));
    await tx.delete(sourceImports).where(eq(sourceImports.testBatchKey, testBatchKey));
    return { success: true, removed: { batchExceptions: batchExceptions.length, batchRecords: batchRecords.length, batches: batch ? 1 : 0, videoTimeline: videoTimeline.length, videoJobs: videoJobs.length, chunks: chunks.length, videoSessions: video.length, proposals: proposals.length, evidence: evidence.length, drafts: drafts.length, sourceImports: imports.length }, auditRetained: true };
  });
}

function batchInput() {
  return z.object({ testBatchKey: z.literal(CTO_SYNTHETIC_TEST_BATCH).default(CTO_SYNTHETIC_TEST_BATCH) }).default({ testBatchKey: CTO_SYNTHETIC_TEST_BATCH });
}

export const invoercentrumRouter = t.router({
  dashboard: testAdminProcedure.input(batchInput()).query(async ({ input }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    return dashboardForBatch(db, input.testBatchKey);
  }),

  previewMoneybirdOffer: testAdminProcedure
    .input(z.object({ testBatchKey: z.literal(CTO_SYNTHETIC_TEST_BATCH), offer: syntheticOfferSchema }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return processSyntheticOffer(db, input.offer, {
        userId: ctx.user.id,
        label: `authenticated_${ctx.user.role}`,
        ipAddress: clientIp(ctx.req),
      }, input.testBatchKey);
    }),

  previewPartnerCsv: testAdminProcedure
    .input(z.object({ testBatchKey: z.literal(CTO_SYNTHETIC_TEST_BATCH), csv: z.string().max(200_000) }))
    .mutation(({ input }) => ({
      ...validatePartnerCsv(input.csv),
      testBatchKey: input.testBatchKey,
      tenantIsolation: "preview_only",
      sideEffects: "geen import, geen klantkoppeling, geen mail",
    })),

  reviewObservation: testAdminProcedure
    .input(z.object({
      testBatchKey: z.literal(CTO_SYNTHETIC_TEST_BATCH),
      id: z.number().int().positive(),
      decision: z.enum(["accepted", "corrected", "rejected", "needs_more_evidence"]),
      reviewerNote: z.string().trim().max(2000).optional(),
      correctedValue: z.string().trim().max(1000).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return reviewSyntheticObservation(db, input, {
        userId: ctx.user.id,
        label: `authenticated_${ctx.user.role}`,
        ipAddress: clientIp(ctx.req),
      }, input.testBatchKey);
    }),

  reviewEvidence: testAdminProcedure
    .input(z.object({
      testBatchKey: z.literal(CTO_SYNTHETIC_TEST_BATCH),
      id: z.number().int().positive(),
      decision: z.enum(["accepted", "rejected", "needs_more_evidence"]),
      reviewerNote: z.string().trim().min(3).max(2000).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return reviewPrivateSyntheticEvidence(db, input, {
        userId: ctx.user.id,
        label: `authenticated_${ctx.user.role}`,
        ipAddress: clientIp(ctx.req),
      }, input.testBatchKey);
    }),

  videoDashboard: testAdminProcedure
    .input(z.object({ testBatchKey: z.literal(SPRINT3_SYNTHETIC_TEST_BATCH) }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return videoDashboardForBatch(db, input.testBatchKey);
    }),

  reviewVideoTimeline: testAdminProcedure
    .input(z.object({
      testBatchKey: z.literal(SPRINT3_SYNTHETIC_TEST_BATCH),
      id: z.number().int().positive(),
      decision: z.enum(["accepted", "rejected", "needs_more_evidence"]),
      reviewerNote: z.string().trim().min(3).max(2000).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return reviewManualVideoTimelineProposal(db, input, {
        userId: ctx.user.id,
        label: `authenticated_${ctx.user.role}`,
        ipAddress: clientIp(ctx.req),
      });
    }),

  sprint4Dashboard: testAdminProcedure
    .input(z.object({ testBatchKey: z.literal(SPRINT4_SYNTHETIC_TEST_BATCH), cursor: z.number().int().nonnegative().default(0) }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return sprint4Dashboard(db, input.cursor);
    }),

  runSprint4Batch: testWriteAdminProcedure
    .input(z.object({ testBatchKey: z.literal(SPRINT4_SYNTHETIC_TEST_BATCH), interruptAfter: z.number().int().min(1).max(100).optional() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return runSprint4Batch(db, {
        userId: ctx.user.id,
        label: `authenticated_${ctx.user.role}`,
        ipAddress: clientIp(ctx.req),
      }, { interruptAfter: input.interruptAfter });
    }),

  reviewSprint4Exception: testWriteAdminProcedure
    .input(z.object({
      testBatchKey: z.literal(SPRINT4_SYNTHETIC_TEST_BATCH),
      id: z.number().int().positive(),
      decision: z.enum(["resolved", "rejected"]),
      reviewerNote: z.string().trim().min(3).max(2000).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return reviewSprint4Exception(db, input, {
        userId: ctx.user.id,
        label: `authenticated_${ctx.user.role}`,
        ipAddress: clientIp(ctx.req),
      });
    }),

  resetSprint4Batch: testWriteAdminProcedure
    .input(z.object({ testBatchKey: z.literal(SPRINT4_SYNTHETIC_TEST_BATCH) }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return resetSyntheticTestBatch(db, {
        userId: ctx.user.id,
        label: `authenticated_${ctx.user.role}`,
        ipAddress: clientIp(ctx.req),
      }, input.testBatchKey);
    }),

  sprint5Dashboard: testAdminProcedure
    .input(z.object({ testBatchKey: z.literal(SPRINT5_SYNTHETIC_TEST_BATCH), cursor: z.number().int().nonnegative().default(0) }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return sprint5Dashboard(db, input.cursor);
    }),

  runSprint5Queue: testWriteAdminProcedure
    .input(z.object({
      testBatchKey: z.literal(SPRINT5_SYNTHETIC_TEST_BATCH),
      concurrency: z.number().int().min(1).max(SPRINT5_MAX_CONCURRENCY).optional(),
      interruptAfter: z.number().int().min(1).max(5_000).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return runSprint5Queue(db, {
        userId: ctx.user.id,
        label: `authenticated_${ctx.user.role}`,
        ipAddress: clientIp(ctx.req),
      }, { concurrency: input.concurrency, interruptAfter: input.interruptAfter });
    }),

  resetSprint5Queue: testWriteAdminProcedure
    .input(z.object({ testBatchKey: z.literal(SPRINT5_SYNTHETIC_TEST_BATCH) }))
    .mutation(async ({ ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return resetSprint5Queue(db, {
        userId: ctx.user.id,
        label: `authenticated_${ctx.user.role}`,
        ipAddress: clientIp(ctx.req),
      });
    }),

  exportSyntheticTestReport: testAdminProcedure.input(batchInput()).query(async ({ input }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    const data = await dashboardForBatch(db, input.testBatchKey);
    return {
      reportVersion: "cto-verification-v1",
      generatedAt: new Date().toISOString(),
      syntheticOnly: true,
      testBatchKey: input.testBatchKey,
      counts: {
        sourceImports: data.imports.length,
        drafts: data.drafts.length,
        evidence: data.evidence.length,
        proposals: data.proposals.length,
        confirmedExecution: data.proposals.filter((proposal) => proposal.executionStatus === "confirmed").length,
      },
      sourceImports: data.imports.map((record) => ({
        sourceRecordId: record.externalRecordId,
        sourceVersion: record.sourceVersion,
        offerNumber: record.offerNumber,
        acceptedAt: record.acceptedAt,
        acceptanceMethod: record.acceptanceMethod,
        worksiteStatus: record.worksiteStatus,
        status: record.status,
        sourceIntegrityStatus: record.sourceIntegrityStatus,
      })),
      drafts: data.drafts.map((draft) => ({ id: draft.id, status: draft.status, sourceImportId: draft.sourceImportId, privacyStatus: draft.privacyStatus, customerLinkStatus: draft.customerLinkStatus })),
      evidence: data.evidence.map((evidence) => ({
        id: evidence.id,
        evidenceType: evidence.evidenceType,
        sourceVersion: evidence.sourceVersion,
        checksum: evidence.checksum,
        checksumAlgorithm: evidence.checksumAlgorithm,
        sizeBytes: evidence.sizeBytes,
        status: evidence.status,
        storage: evidence.storage,
      })),
      proposals: data.proposals.map((proposal) => ({ id: proposal.id, component: proposal.component, scope: proposal.rawObservation, reviewStatus: proposal.reviewStatus, workStatus: proposal.workStatus, executionStatus: proposal.executionStatus, evidenceLocation: proposal.evidenceLocation })),
      safety: data.safety,
    };
  }),

  resetSyntheticTestBatch: testWriteAdminProcedure.input(batchInput()).mutation(async ({ input, ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    return resetSyntheticTestBatch(db, {
      userId: ctx.user.id,
      label: `authenticated_${ctx.user.role}`,
      ipAddress: clientIp(ctx.req),
    }, input.testBatchKey);
  }),

  resetSprint3VideoBatch: testWriteAdminProcedure
    .input(z.object({ testBatchKey: z.literal(SPRINT3_SYNTHETIC_TEST_BATCH) }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return resetSyntheticTestBatch(db, {
        userId: ctx.user.id,
        label: `authenticated_${ctx.user.role}`,
        ipAddress: clientIp(ctx.req),
      }, input.testBatchKey);
    }),

  sprint6PartnerDashboard: testAdminProcedure
    .input(z.object({ testBatchKey: z.literal(SPRINT6_SYNTHETIC_TEST_BATCH) }))
    .query(async () => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return partnerDashboard(db);
    }),

  seedSprint6Partners: testWriteAdminProcedure
    .input(z.object({ testBatchKey: z.literal(SPRINT6_SYNTHETIC_TEST_BATCH) }))
    .mutation(async () => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return { partners: await seedSprint6SyntheticPartners(db), activePropertyChanged: false };
    }),

  submitSprint6Synthetic: testWriteAdminProcedure
    .input(z.object({
      testBatchKey: z.literal(SPRINT6_SYNTHETIC_TEST_BATCH),
      organizationId: z.enum(["S6-CSV-Delta", "S6-JSON-Echo", "S6-API-Foxtrot"]),
      channel: z.enum(["csv", "json", "api_json", "api_csv"]),
      missingWorkAddress: z.boolean().optional(),
      completionClaimed: z.boolean().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await seedSprint6SyntheticPartners(db);
      const profile = SPRINT6_PARTNER_PROFILES.find((candidate) => candidate.organizationId === input.organizationId);
      if (!profile) throw new TRPCError({ code: "NOT_FOUND" });
      const principal = await syntheticPartnerPrincipal(db, input.organizationId);
      const envelope = createSprint6SyntheticEnvelope(profile, {
        documentId: `${input.organizationId}-UI-${Date.now()}`,
        workAddress: input.missingWorkAddress ? undefined : {
          street: "Synthetische Partnerstraat", houseNumber: "6", postalCode: "1234 SP", city: "Teststad", countryCode: "NL",
        },
        completionState: input.completionClaimed ? "completed_claimed" : "not_completed",
      });
      return submitPartnerEnvelope(db, principal, envelope, {
        channel: input.channel,
        idempotencyKey: `admin-s6-${input.organizationId}-${Date.now()}`,
      });
    }),

  reviewSprint6PartnerAssertion: testWriteAdminProcedure
    .input(z.object({
      testBatchKey: z.literal(SPRINT6_SYNTHETIC_TEST_BATCH),
      assertionId: z.number().int().positive(),
      decision: z.enum(["accepted", "rejected", "needs_more_evidence"]),
      note: z.string().trim().max(1_000).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return reviewPartnerAssertion(db, { assertionId: input.assertionId, decision: input.decision, note: input.note }, {
        userId: ctx.user.id, label: `authenticated_${ctx.user.role}`, ipAddress: clientIp(ctx.req),
      });
    }),

  revokeSprint6PartnerCredential: testWriteAdminProcedure
    .input(z.object({ testBatchKey: z.literal(SPRINT6_SYNTHETIC_TEST_BATCH), credentialId: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return revokeSyntheticPartnerCredential(db, input.credentialId, {
        userId: ctx.user.id, label: `authenticated_${ctx.user.role}`, ipAddress: clientIp(ctx.req),
      });
    }),

  resetSprint6PartnerData: testWriteAdminProcedure
    .input(z.object({ testBatchKey: z.literal(SPRINT6_SYNTHETIC_TEST_BATCH) }))
    .mutation(async ({ ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return resetSprint6PartnerData(db, {
        userId: ctx.user.id, label: `authenticated_${ctx.user.role}`, ipAddress: clientIp(ctx.req),
      });
    }),

  sprint7aOnboardingDashboard: testAdminProcedure
    .input(z.object({ testBatchKey: z.literal(SPRINT7A_SYNTHETIC_TEST_BATCH) }))
    .query(async () => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return sprint7aDashboard(db);
    }),

  seedSprint7aOnboarding: testWriteAdminProcedure
    .input(z.object({ testBatchKey: z.literal(SPRINT7A_SYNTHETIC_TEST_BATCH) }))
    .mutation(async ({ ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return seedSprint7aCases(db, { label: `admin_${ctx.user.id}` });
    }),

  reviewSprint7aOnboarding: testWriteAdminProcedure
    .input(z.object({
      testBatchKey: z.literal(SPRINT7A_SYNTHETIC_TEST_BATCH),
      caseKey: z.enum(["001", "002", "003", "004", "005"]),
      decision: z.enum(["approved", "rejected", "needs_more_evidence"]),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return reviewSprint7aCase(db, input, { label: `admin_${ctx.user.id}` });
    }),

  authorizeSprint7aSeparateRelease: testWriteAdminProcedure
    .input(z.object({
      testBatchKey: z.literal(SPRINT7A_SYNTHETIC_TEST_BATCH),
      caseKey: z.enum(["001", "002", "003", "004", "005"]),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return authorizeSprint7aSeparateRelease(db, { caseKey: input.caseKey, reason: "independent_synthetic_review" }, { label: `admin_${ctx.user.id}` });
    }),

  checkSprint7aActivationReadiness: testWriteAdminProcedure
    .input(z.object({
      testBatchKey: z.literal(SPRINT7A_SYNTHETIC_TEST_BATCH),
      caseKey: z.enum(["001", "002", "003", "004", "005"]),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return checkSprint7aActivationReadiness(db, input.caseKey, { label: `admin_${ctx.user.id}` });
    }),

  resetSprint7aOnboarding: testWriteAdminProcedure
    .input(z.object({ testBatchKey: z.literal(SPRINT7A_SYNTHETIC_TEST_BATCH) }))
    .mutation(async ({ ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return resetSprint7aCases(db, { label: `admin_${ctx.user.id}` });
    }),
});

export type InvoercentrumRouter = typeof invoercentrumRouter;
