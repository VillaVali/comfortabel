import { createHash, randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { getDb } from "./db";
import { auditLog, evidenceRecords, passportDrafts } from "../drizzle/schema";
import {
  CTO_SYNTHETIC_TEST_BATCH,
  MAX_CONCEPT_DOCUMENT_BYTES,
  isIsolatedSyntheticTestBatch,
  type EvidenceType,
  type IsolatedSyntheticTestBatch,
} from "../shared/invoercentrum";

type InvoercentrumDb = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export type EvidenceActor = {
  userId?: number;
  label: string;
  ipAddress?: string | null;
};

export type PrivateEvidenceStorage = {
  put(input: { key: string; buffer: Buffer; mimeType: string }): Promise<{ key: string }>;
};

export type PrivateEvidenceInput = {
  testBatchKey: IsolatedSyntheticTestBatch;
  passportDraftId?: number;
  evidenceType: "photo" | "document";
  originalName: string;
  declaredMimeType: string;
  buffer: Buffer;
};

export type PrivateEvidenceResult = {
  draftId: number;
  evidenceId: number;
  duplicate: boolean;
  sourceVersion: string;
  checksum: string;
  storage: "private_stored" | "already_private";
};

const ALLOWED_MIME_BY_TYPE = {
  photo: ["image/jpeg", "image/png", "image/webp"],
  document: ["application/pdf"],
} as const;
const SYNTHETIC_EVIDENCE_MARKER = "COMFORTABEL_SYNTHETIC_EVIDENCE_V1";

function normalizedMime(value: string): string {
  return value.toLowerCase().split(";", 1)[0]?.trim() ?? "";
}

function hasBytes(buffer: Buffer, bytes: number[]): boolean {
  return buffer.length >= bytes.length && bytes.every((byte, index) => buffer[index] === byte);
}

/** Detect only the evidence formats permitted in Sprint 2, independent of user supplied MIME. */
export function detectEvidenceMime(buffer: Buffer): string | null {
  if (hasBytes(buffer, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf";
  if (hasBytes(buffer, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (hasBytes(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  return null;
}

export function sha256(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

export function sanitizeEvidenceFilename(name: string): string {
  const normalized = name.normalize("NFKC").replace(/[\\/\u0000-\u001f]/g, "_").trim();
  if (!normalized || normalized.length > 255) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Bestandsnaam is ongeldig." });
  }
  return normalized;
}

function extensionFor(mimeType: string): string {
  return ({
    "application/pdf": "pdf",
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
  } as Record<string, string>)[mimeType] ?? "bin";
}

function evidenceLineageKey(testBatchKey: IsolatedSyntheticTestBatch, draftId: number, type: EvidenceType, originalName: string): string {
  return createHash("sha256")
    .update(`${testBatchKey}:${draftId}:${type}:${originalName.toLocaleLowerCase("nl-NL")}`)
    .digest("hex");
}

function privateEvidenceKey(input: { testBatchKey: IsolatedSyntheticTestBatch; draftId: number; checksum: string; mimeType: string }): string {
  return `invoercentrum/private/${input.testBatchKey}/${input.draftId}/${randomUUID()}-${input.checksum.slice(0, 16)}.${extensionFor(input.mimeType)}`;
}

function json(value: unknown): string {
  return JSON.stringify(value);
}

async function criticalAudit(
  db: Pick<InvoercentrumDb, "insert">,
  actor: EvidenceActor,
  entry: { action: string; entityType: string; entityId?: number; previousValue?: unknown; newValue?: unknown },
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
    console.error("[invoercentrum] critical evidence audit failed", { action: entry.action, error });
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Beveiligingslog kon niet worden opgeslagen; actie afgebroken." });
  }
}

function assertPrivateEvidenceInput(input: PrivateEvidenceInput): { originalName: string; mimeType: string; checksum: string } {
  if (!isIsolatedSyntheticTestBatch(input.testBatchKey)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Alleen de afgeschermde CTO-testbatch is beschikbaar." });
  }
  if (input.buffer.length === 0) throw new TRPCError({ code: "BAD_REQUEST", message: "Leeg bestand is niet toegestaan." });
  if (input.buffer.length > MAX_CONCEPT_DOCUMENT_BYTES) {
    throw new TRPCError({ code: "PAYLOAD_TOO_LARGE", message: "Bestand is groter dan 20 MB." });
  }
  const declared = normalizedMime(input.declaredMimeType);
  const detected = detectEvidenceMime(input.buffer);
  if (!detected || !ALLOWED_MIME_BY_TYPE[input.evidenceType].includes(detected as never)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Bestandsinhoud is geen toegestane foto of PDF." });
  }
  if (declared !== detected) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Bestandstype en bestandsinhoud komen niet overeen." });
  }
  if (!input.buffer.includes(Buffer.from(SYNTHETIC_EVIDENCE_MARKER, "utf8"))) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Alleen gemarkeerde synthetische Sprint 2-testbestanden zijn toegestaan." });
  }
  return { originalName: sanitizeEvidenceFilename(input.originalName), mimeType: detected, checksum: sha256(input.buffer) };
}

async function selectedOrNewDraft(
  db: InvoercentrumDb,
  input: Pick<PrivateEvidenceInput, "passportDraftId" | "evidenceType" | "testBatchKey">,
  actor: EvidenceActor,
): Promise<{ draftId: number; created: boolean }> {
  if (input.passportDraftId) {
    const selected = (await db.select({ id: passportDrafts.id }).from(passportDrafts).where(and(
      eq(passportDrafts.id, input.passportDraftId),
      eq(passportDrafts.testBatchKey, input.testBatchKey),
    )).limit(1))[0];
    if (!selected) throw new TRPCError({ code: "NOT_FOUND", message: "Concept niet gevonden in deze testbatch." });
    return { draftId: selected.id, created: false };
  }
  const created = await db.insert(passportDrafts).values({
    testBatchKey: input.testBatchKey,
    draftKey: `draft:evidence:${randomUUID()}`,
    sourceSummary: `${input.evidenceType === "photo" ? "Foto" : "PDF"} zonder objectkoppeling`,
    status: "draft_inactive",
    matchStatus: "unmatched",
    privacyStatus: "inactief",
    customerLinkStatus: "none",
    createdBy: actor.userId ?? null,
  });
  return { draftId: Number(created[0].insertId), created: true };
}

async function cleanupNewDraft(database: InvoercentrumDb, draft: { draftId: number; created: boolean }) {
  if (!draft.created) return;
  await database.delete(passportDrafts).where(eq(passportDrafts.id, draft.draftId));
}

/**
 * Stores only synthetic test evidence. It never touches active properties, users,
 * memberships, invitations, documents or public passport state.
 */
export async function registerPrivateSyntheticEvidence(
  database: InvoercentrumDb,
  input: PrivateEvidenceInput,
  actor: EvidenceActor,
  storage: PrivateEvidenceStorage,
): Promise<PrivateEvidenceResult> {
  const validated = assertPrivateEvidenceInput(input);
  const existing = (await database.select().from(evidenceRecords).where(and(
    eq(evidenceRecords.testBatchKey, input.testBatchKey),
    eq(evidenceRecords.checksum, validated.checksum),
  )).limit(1))[0];
  if (existing) {
    await database.transaction(async (tx) => {
      await criticalAudit(tx, actor, {
        action: "invoercentrum.evidence_duplicate",
        entityType: "evidenceRecord",
        entityId: existing.id,
        newValue: { testBatchKey: input.testBatchKey, checksumAlgorithm: "sha256", duplicate: true },
      });
    });
    return {
      draftId: existing.passportDraftId,
      evidenceId: existing.id,
      duplicate: true,
      sourceVersion: existing.sourceVersion,
      checksum: validated.checksum,
      storage: "already_private",
    };
  }

  const draft = await selectedOrNewDraft(database, input, actor);
  const draftId = draft.draftId;
  const lineageKey = evidenceLineageKey(input.testBatchKey, draftId, input.evidenceType, validated.originalName);
  const prior = await database.select({ sourceVersion: evidenceRecords.sourceVersion }).from(evidenceRecords).where(and(
    eq(evidenceRecords.testBatchKey, input.testBatchKey),
    eq(evidenceRecords.evidenceLineageKey, lineageKey),
  )).orderBy(desc(evidenceRecords.createdAt));
  const sourceVersion = String(Math.max(0, ...prior.map((record) => Number(record.sourceVersion) || 0)) + 1);
  const key = privateEvidenceKey({ testBatchKey: input.testBatchKey, draftId, checksum: validated.checksum, mimeType: validated.mimeType });
  let stored: { key: string };
  try {
    stored = await storage.put({ key, buffer: input.buffer, mimeType: validated.mimeType });
  } catch (error) {
    await cleanupNewDraft(database, draft);
    throw error;
  }

  try {
    return await database.transaction(async (tx) => {
    const raceDuplicate = (await tx.select().from(evidenceRecords).where(and(
      eq(evidenceRecords.testBatchKey, input.testBatchKey),
      eq(evidenceRecords.checksum, validated.checksum),
    )).limit(1))[0];
    if (raceDuplicate) {
      if (draft.created) {
        await tx.delete(passportDrafts).where(eq(passportDrafts.id, draftId));
      }
      await criticalAudit(tx, actor, {
        action: "invoercentrum.evidence_duplicate",
        entityType: "evidenceRecord",
        entityId: raceDuplicate.id,
        newValue: { testBatchKey: input.testBatchKey, checksumAlgorithm: "sha256", duplicate: true, concurrentStorageOrphan: true },
      });
      return {
        draftId: raceDuplicate.passportDraftId,
        evidenceId: raceDuplicate.id,
        duplicate: true,
        sourceVersion: raceDuplicate.sourceVersion,
        checksum: validated.checksum,
        storage: "already_private" as const,
      };
    }

    const inserted = await tx.insert(evidenceRecords).values({
      testBatchKey: input.testBatchKey,
      passportDraftId: draftId,
      evidenceType: input.evidenceType,
      sourceSystem: "synthetic_private_upload",
      sourceAccount: "invoercentrum_sprint_2",
      externalRecordId: `sha256:${validated.checksum}`,
      sourceVersion,
      evidenceLineageKey: lineageKey,
      originalName: validated.originalName,
      mimeType: validated.mimeType,
      sizeBytes: input.buffer.length,
      checksum: validated.checksum,
      checksumAlgorithm: "sha256",
      storageKey: stored.key,
      storageProvider: "forge_private_object",
      // The key itself is deliberately not exposed through the normal dashboard.
      evidenceLocation: `private://sha256/${validated.checksum}`,
      metadata: json({ syntheticOnly: true, storage: "private", originalSource: "manual_synthetic_file" }),
      status: "review_nodig",
      createdBy: actor.userId ?? null,
    });
    const evidenceId = Number(inserted[0].insertId);
    await criticalAudit(tx, actor, {
      action: "invoercentrum.evidence_private_stored",
      entityType: "evidenceRecord",
      entityId: evidenceId,
      newValue: {
        testBatchKey: input.testBatchKey,
        draftId,
        evidenceType: input.evidenceType,
        checksumAlgorithm: "sha256",
        checksum: validated.checksum,
        sourceVersion,
        storage: "private_stored",
        bytes: input.buffer.length,
      },
    });
    return { draftId, evidenceId, duplicate: false, sourceVersion, checksum: validated.checksum, storage: "private_stored" as const };
    });
  } catch (error) {
    await cleanupNewDraft(database, draft);
    throw error;
  }
}

export async function reviewPrivateSyntheticEvidence(
  database: InvoercentrumDb,
  input: { id: number; decision: "accepted" | "rejected" | "needs_more_evidence"; reviewerNote?: string },
  actor: EvidenceActor,
  testBatchKey = CTO_SYNTHETIC_TEST_BATCH,
) {
  return database.transaction(async (tx) => {
    const current = (await tx.select().from(evidenceRecords).where(and(
      eq(evidenceRecords.id, input.id),
      eq(evidenceRecords.testBatchKey, testBatchKey),
    )).limit(1))[0];
    if (!current) throw new TRPCError({ code: "NOT_FOUND", message: "Bewijsrecord niet gevonden in deze testbatch." });
    if (current.sourceSystem !== "synthetic_private_upload") {
      throw new TRPCError({ code: "FORBIDDEN", message: "Alleen Sprint 2-bewijsrecords zijn hier reviewbaar." });
    }
    const nextStatus = input.decision === "accepted"
      ? "goedgekeurd_voor_concept"
      : input.decision === "rejected"
        ? "afgekeurd"
        : "review_nodig";
    await tx.update(evidenceRecords).set({
      status: nextStatus,
      reviewerId: actor.userId ?? null,
      reviewedAt: new Date(),
      reviewerNote: input.reviewerNote ?? `reviewed_by:${actor.label}:${input.decision}`,
    }).where(eq(evidenceRecords.id, current.id));
    await criticalAudit(tx, actor, {
      action: "invoercentrum.evidence_review",
      entityType: "evidenceRecord",
      entityId: current.id,
      previousValue: { status: current.status },
      newValue: { testBatchKey, decision: input.decision, status: nextStatus, published: false, activePropertyChanged: false },
    });
    return { success: true, published: false, activePropertyChanged: false, status: nextStatus };
  });
}

export async function findPrivateEvidenceForDownload(database: InvoercentrumDb, evidenceId: number, testBatchKey = CTO_SYNTHETIC_TEST_BATCH) {
  const record = (await database.select({
    id: evidenceRecords.id,
    testBatchKey: evidenceRecords.testBatchKey,
    storageKey: evidenceRecords.storageKey,
    storageProvider: evidenceRecords.storageProvider,
  }).from(evidenceRecords).where(and(
    eq(evidenceRecords.id, evidenceId),
    eq(evidenceRecords.testBatchKey, testBatchKey),
  )).limit(1))[0];
  if (!record?.storageKey || record.storageProvider !== "forge_private_object") {
    throw new TRPCError({ code: "NOT_FOUND", message: "Privébewijsbestand niet beschikbaar." });
  }
  return record;
}

/** Strip private object keys and opaque metadata from all tRPC dashboard output. */
export function safeEvidenceForDashboard<T extends Record<string, any>>(record: T) {
  const { storageKey, metadata, ...safe } = record;
  return {
    ...safe,
    storage: storageKey ? "private_stored" : "metadata_only",
  };
}

export const PRIVATE_SYNTHETIC_EVIDENCE_MARKER = SYNTHETIC_EVIDENCE_MARKER;
