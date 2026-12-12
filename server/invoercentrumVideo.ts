import { createHash, randomUUID } from "node:crypto";
import { and, asc, desc, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { getDb } from "./db";
import { storagePut } from "./storage";
import {
  auditLog,
  evidenceRecords,
  passportDrafts,
  videoChunks,
  videoProcessingJobs,
  videoSessions,
  videoTimelineProposals,
} from "../drizzle/schema";
import {
  MAX_VIDEO_CHUNK_BYTES,
  MAX_VIDEO_CHUNKS,
  MAX_SYNTHETIC_VIDEO_BYTES,
  SPRINT3_SYNTHETIC_TEST_BATCH,
  SYNTHETIC_VIDEO_FIXTURE_IDS,
  SYNTHETIC_VIDEO_MARKER,
  isSyntheticVideoFixtureId,
  type SyntheticVideoFixtureId,
} from "../shared/invoercentrum";
import type { EvidenceActor } from "./invoercentrumEvidence";

type InvoercentrumDb = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export type VideoStorage = {
  put(input: { key: string; buffer: Buffer; mimeType: string }): Promise<{ key: string }>;
};

export const forgeVideoStorage: VideoStorage = {
  async put({ key, buffer, mimeType }) {
    const result = await storagePut(key, buffer, mimeType);
    return { key: result.key };
  },
};

export type SyntheticVideoFixture = {
  id: SyntheticVideoFixtureId;
  mimeType: "video/mp4";
  originalName: string;
  durationMs: number;
  chunkBytes: number;
  bytes: Buffer;
  checksum: string;
};

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function mp4FixtureBytes(id: SyntheticVideoFixtureId): Buffer {
  // Deliberately small, server-generated MP4-shaped bytes for chain verification.
  // It is not a user recording, not a camera file and not a claim of playable media.
  const marker = Buffer.from(`${SYNTHETIC_VIDEO_MARKER}:${id}:NO_PERSONAL_DATA`, "utf8");
  const ftyp = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0x00, 0x00, 0x02, 0x00, 0x69, 0x73, 0x6f, 0x6d, 0x69, 0x73, 0x6f, 0x32]);
  const mdatLength = Buffer.alloc(4);
  mdatLength.writeUInt32BE(marker.length + 8, 0);
  return Buffer.concat([ftyp, mdatLength, Buffer.from("mdat", "ascii"), marker]);
}

export function syntheticVideoFixture(id: SyntheticVideoFixtureId): SyntheticVideoFixture {
  const bytes = mp4FixtureBytes(id);
  return {
    id,
    mimeType: "video/mp4",
    originalName: `${id}.synthetic.mp4`,
    durationMs: id === "video-fixture-4chunk-v1" ? 4_000 : 3_000,
    chunkBytes: id === "video-fixture-4chunk-v1" ? 26 : 40,
    bytes,
    checksum: sha256(bytes),
  };
}

function allFixtures(): SyntheticVideoFixture[] {
  return SYNTHETIC_VIDEO_FIXTURE_IDS.map((id) => syntheticVideoFixture(id));
}

function findFixture(id: string): SyntheticVideoFixture {
  if (!isSyntheticVideoFixtureId(id)) throw new TRPCError({ code: "FORBIDDEN", message: "Alleen server-gecontroleerde synthetische videofixtures zijn toegestaan." });
  return syntheticVideoFixture(id);
}

function detectMp4(bytes: Buffer): boolean {
  return bytes.length >= 12 && bytes.subarray(4, 8).toString("ascii") === "ftyp";
}

function sanitizeName(value: string): string {
  const normalized = value.normalize("NFKC").replace(/[\\/\u0000-\u001f]/g, "_").trim();
  if (!normalized || normalized.length > 255) throw new TRPCError({ code: "BAD_REQUEST", message: "Videonaam is ongeldig." });
  return normalized;
}

function fixtureChunks(fixture: SyntheticVideoFixture): Buffer[] {
  const chunks: Buffer[] = [];
  for (let start = 0; start < fixture.bytes.length; start += fixture.chunkBytes) chunks.push(fixture.bytes.subarray(start, Math.min(start + fixture.chunkBytes, fixture.bytes.length)));
  return chunks;
}

async function criticalAudit(db: Pick<InvoercentrumDb, "insert">, actor: EvidenceActor, entry: { action: string; entityType: string; entityId?: number; previousValue?: unknown; newValue?: unknown }) {
  try {
    await db.insert(auditLog).values({
      actorUserId: actor.userId ?? null,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      previousValue: entry.previousValue === undefined ? null : JSON.stringify(entry.previousValue),
      newValue: entry.newValue === undefined ? null : JSON.stringify(entry.newValue),
      ipAddress: actor.ipAddress ?? null,
    });
  } catch (error) {
    console.error("[invoercentrum] critical video audit failed", { action: entry.action, error });
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Beveiligingslog kon niet worden opgeslagen; videoactie afgebroken." });
  }
}

function assertSprint3Batch(testBatchKey: string) {
  if (testBatchKey !== SPRINT3_SYNTHETIC_TEST_BATCH) throw new TRPCError({ code: "FORBIDDEN", message: "Alleen de afgeschermde Sprint 3-testbatch is beschikbaar." });
}

async function createDraftForVideo(db: InvoercentrumDb, actor: EvidenceActor, fixture: SyntheticVideoFixture) {
  const result = await db.insert(passportDrafts).values({
    testBatchKey: SPRINT3_SYNTHETIC_TEST_BATCH,
    draftKey: `draft:video:${randomUUID()}`,
    sourceSummary: `Synthetische video-nulmeting ${fixture.id}`,
    status: "draft_inactive",
    matchStatus: "unmatched",
    privacyStatus: "inactief",
    customerLinkStatus: "none",
    createdBy: actor.userId ?? null,
  });
  return Number(result[0].insertId);
}

export async function createSyntheticVideoSession(
  database: InvoercentrumDb,
  input: { testBatchKey: string; fixtureId: string },
  actor: EvidenceActor,
) {
  assertSprint3Batch(input.testBatchKey);
  const fixture = findFixture(input.fixtureId);
  if (fixture.bytes.length > MAX_SYNTHETIC_VIDEO_BYTES) throw new TRPCError({ code: "PAYLOAD_TOO_LARGE" });
  const chunks = fixtureChunks(fixture);
  if (chunks.length > MAX_VIDEO_CHUNKS) throw new TRPCError({ code: "BAD_REQUEST", message: "Synthetische fixture overschrijdt de chunklimiet." });
  const draftId = await createDraftForVideo(database, actor, fixture);
  try {
    return await database.transaction(async (tx) => {
      const sessionKey = `video:${randomUUID()}`;
      const result = await tx.insert(videoSessions).values({
        testBatchKey: input.testBatchKey,
        passportDraftId: draftId,
        sessionKey,
        fixtureId: fixture.id,
        originalName: sanitizeName(fixture.originalName),
        declaredMimeType: fixture.mimeType,
        expectedBytes: fixture.bytes.length,
        expectedChunks: chunks.length,
        createdBy: actor.userId ?? null,
      });
      const sessionId = Number(result[0].insertId);
      await criticalAudit(tx, actor, {
        action: "invoercentrum.video_session_created",
        entityType: "videoSession",
        entityId: sessionId,
        newValue: { testBatchKey: input.testBatchKey, fixtureId: fixture.id, expectedChunks: chunks.length, expectedBytes: fixture.bytes.length, syntheticOnly: true },
      });
      return { sessionId, sessionKey, fixtureId: fixture.id, expectedChunks: chunks.length, expectedBytes: fixture.bytes.length, chunkBytes: fixture.chunkBytes, status: "created" as const, private: true };
    });
  } catch (error) {
    await database.delete(passportDrafts).where(eq(passportDrafts.id, draftId));
    throw error;
  }
}

async function sessionForActor(database: InvoercentrumDb, sessionKey: string, actor: EvidenceActor) {
  const session = (await database.select().from(videoSessions).where(and(
    eq(videoSessions.testBatchKey, SPRINT3_SYNTHETIC_TEST_BATCH),
    eq(videoSessions.sessionKey, sessionKey),
  )).limit(1))[0];
  if (!session) throw new TRPCError({ code: "NOT_FOUND", message: "Videosessie niet gevonden." });
  if (session.createdBy !== null && actor.userId !== undefined && session.createdBy !== actor.userId) throw new TRPCError({ code: "FORBIDDEN", message: "Deze videosessie is niet van deze beheerder." });
  return session;
}

export async function getSyntheticVideoSessionStatus(database: InvoercentrumDb, sessionKey: string, actor: EvidenceActor) {
  const session = await sessionForActor(database, sessionKey, actor);
  const chunks = await database.select({ chunkIndex: videoChunks.chunkIndex, checksum: videoChunks.checksum, sizeBytes: videoChunks.sizeBytes })
    .from(videoChunks).where(eq(videoChunks.videoSessionId, session.id)).orderBy(asc(videoChunks.chunkIndex));
  return {
    sessionId: session.id,
    sessionKey: session.sessionKey,
    fixtureId: session.fixtureId,
    status: session.status,
    transcriptionStatus: session.transcriptionStatus,
    expectedBytes: session.expectedBytes,
    receivedBytes: session.receivedBytes,
    expectedChunks: session.expectedChunks,
    receivedChunks: session.receivedChunks,
    confirmedChunks: chunks.map((chunk) => ({ chunkIndex: chunk.chunkIndex, checksum: chunk.checksum, sizeBytes: chunk.sizeBytes })),
    failureCode: session.failureCode,
    private: true,
  };
}

export async function uploadSyntheticVideoChunk(
  database: InvoercentrumDb,
  input: { sessionKey: string; chunkIndex: number; bytes: Buffer; declaredMimeType: string },
  actor: EvidenceActor,
  storage: VideoStorage,
) {
  const session = await sessionForActor(database, input.sessionKey, actor);
  if (!["created", "uploading", "ready_for_finalize"].includes(session.status)) throw new TRPCError({ code: "CONFLICT", message: "Deze videosessie accepteert geen nieuwe chunks." });
  if (input.declaredMimeType !== "video/mp4" || !detectMp4(input.chunkIndex === 0 ? input.bytes : Buffer.concat([Buffer.from([0, 0, 0, 0]), Buffer.from("ftyp"), input.bytes]))) {
    // For later chunks container bytes are absent; the strict fixture slice check below stays authoritative.
    if (input.chunkIndex === 0) throw new TRPCError({ code: "BAD_REQUEST", message: "Chunk is geen toegestane MP4-fixture." });
  }
  if (!Number.isInteger(input.chunkIndex) || input.chunkIndex < 0 || input.chunkIndex >= session.expectedChunks) throw new TRPCError({ code: "BAD_REQUEST", message: "Chunknummer valt buiten het servermanifest." });
  if (input.bytes.length === 0 || input.bytes.length > MAX_VIDEO_CHUNK_BYTES) throw new TRPCError({ code: "PAYLOAD_TOO_LARGE", message: "Chunk overschrijdt de veilige limiet." });
  const fixture = findFixture(session.fixtureId);
  const expected = fixtureChunks(fixture)[input.chunkIndex];
  const checksum = sha256(input.bytes);
  if (!expected || checksum !== sha256(expected)) throw new TRPCError({ code: "FORBIDDEN", message: "Chunk komt niet overeen met de server-gecontroleerde synthetische fixture." });
  const existing = (await database.select().from(videoChunks).where(and(eq(videoChunks.videoSessionId, session.id), eq(videoChunks.chunkIndex, input.chunkIndex))).limit(1))[0];
  if (existing) {
    if (existing.checksum !== checksum) throw new TRPCError({ code: "CONFLICT", message: "Dit chunknummer bestaat al met andere bytes." });
    return { chunkIndex: input.chunkIndex, duplicate: true, receivedChunks: session.receivedChunks, expectedChunks: session.expectedChunks, status: session.status };
  }
  const key = `invoercentrum/private/${SPRINT3_SYNTHETIC_TEST_BATCH}/video/${session.sessionKey}/${input.chunkIndex}-${checksum.slice(0, 16)}.mp4part`;
  const stored = await storage.put({ key, buffer: input.bytes, mimeType: "video/mp4" });
  return database.transaction(async (tx) => {
    const concurrent = (await tx.select().from(videoChunks).where(and(eq(videoChunks.videoSessionId, session.id), eq(videoChunks.chunkIndex, input.chunkIndex))).limit(1))[0];
    if (concurrent) {
      if (concurrent.checksum !== checksum) throw new TRPCError({ code: "CONFLICT", message: "Dit chunknummer bestaat al met andere bytes." });
      return { chunkIndex: input.chunkIndex, duplicate: true, receivedChunks: session.receivedChunks, expectedChunks: session.expectedChunks, status: session.status };
    }
    await tx.insert(videoChunks).values({
      testBatchKey: SPRINT3_SYNTHETIC_TEST_BATCH,
      videoSessionId: session.id,
      chunkIndex: input.chunkIndex,
      sizeBytes: input.bytes.length,
      checksum,
      storageKey: stored.key,
    });
    const receivedChunks = session.receivedChunks + 1;
    const receivedBytes = session.receivedBytes + input.bytes.length;
    const nextStatus = receivedChunks === session.expectedChunks ? "ready_for_finalize" : "uploading";
    await tx.update(videoSessions).set({ receivedChunks, receivedBytes, status: nextStatus }).where(eq(videoSessions.id, session.id));
    await criticalAudit(tx, actor, {
      action: "invoercentrum.video_chunk_received",
      entityType: "videoSession",
      entityId: session.id,
      newValue: { testBatchKey: SPRINT3_SYNTHETIC_TEST_BATCH, chunkIndex: input.chunkIndex, checksum, receivedChunks, expectedChunks: session.expectedChunks, storage: "private" },
    });
    return { chunkIndex: input.chunkIndex, duplicate: false, receivedChunks, expectedChunks: session.expectedChunks, status: nextStatus };
  });
}

export async function finalizeSyntheticVideoSession(
  database: InvoercentrumDb,
  sessionKey: string,
  actor: EvidenceActor,
  storage: VideoStorage,
) {
  const session = await sessionForActor(database, sessionKey, actor);
  if (session.status === "transcription_unavailable" || session.status === "review_nodig") {
    const existing = session.finalEvidenceId
      ? (await database.select({ id: evidenceRecords.id, checksum: evidenceRecords.checksum }).from(evidenceRecords).where(eq(evidenceRecords.id, session.finalEvidenceId)).limit(1))[0]
      : undefined;
    if (existing) return { evidenceId: existing.id, checksum: existing.checksum, duplicate: true, transcriptionStatus: "transcription_unavailable" as const, published: false };
  }
  if (session.status !== "ready_for_finalize") throw new TRPCError({ code: "CONFLICT", message: "Upload is nog niet compleet; hervat vanaf de ontbrekende chunks." });
  const chunks = await database.select().from(videoChunks).where(eq(videoChunks.videoSessionId, session.id)).orderBy(asc(videoChunks.chunkIndex));
  const fixture = findFixture(session.fixtureId);
  const expected = fixtureChunks(fixture);
  if (chunks.length !== expected.length || chunks.some((chunk, index) => chunk.chunkIndex !== index || chunk.checksum !== sha256(expected[index]))) {
    throw new TRPCError({ code: "CONFLICT", message: "Chunkmanifest is niet compleet of bevat een gat." });
  }
  const combined = Buffer.concat(expected);
  if (combined.length !== session.expectedBytes || sha256(combined) !== fixture.checksum) throw new TRPCError({ code: "CONFLICT", message: "Finale videointegriteit kon niet worden bevestigd." });
  const finalKey = `invoercentrum/private/${SPRINT3_SYNTHETIC_TEST_BATCH}/video/${session.sessionKey}/final-${fixture.checksum.slice(0, 16)}.mp4`;
  const stored = await storage.put({ key: finalKey, buffer: combined, mimeType: "video/mp4" });
  return database.transaction(async (tx) => {
    const existingChecksum = (await tx.select({ id: evidenceRecords.id }).from(evidenceRecords).where(and(
      eq(evidenceRecords.testBatchKey, SPRINT3_SYNTHETIC_TEST_BATCH),
      eq(evidenceRecords.checksum, fixture.checksum),
    )).limit(1))[0];
    const evidenceId = existingChecksum?.id ?? Number((await tx.insert(evidenceRecords).values({
      testBatchKey: SPRINT3_SYNTHETIC_TEST_BATCH,
      passportDraftId: session.passportDraftId,
      evidenceType: "video",
      sourceSystem: "synthetic_video_fixture",
      sourceAccount: "invoercentrum_sprint_3",
      externalRecordId: session.sessionKey,
      sourceVersion: "1",
      originalName: session.originalName,
      mimeType: "video/mp4",
      sizeBytes: combined.length,
      checksum: fixture.checksum,
      checksumAlgorithm: "sha256",
      evidenceLineageKey: sha256(Buffer.from(`${session.passportDraftId}:${session.fixtureId}`, "utf8")),
      storageKey: stored.key,
      storageProvider: "forge_private_object",
      evidenceLocation: `private://video/${fixture.checksum}`,
      metadata: JSON.stringify({ syntheticOnly: true, fixtureId: session.fixtureId, transcription: "transcription_unavailable" }),
      status: "review_nodig",
      createdBy: actor.userId ?? null,
    }))[0].insertId);
    const job = (await tx.select({ id: videoProcessingJobs.id }).from(videoProcessingJobs).where(and(
      eq(videoProcessingJobs.evidenceId, evidenceId),
      eq(videoProcessingJobs.inputChecksum, fixture.checksum),
    )).limit(1))[0];
    if (!job) await tx.insert(videoProcessingJobs).values({
      testBatchKey: SPRINT3_SYNTHETIC_TEST_BATCH,
      videoSessionId: session.id,
      evidenceId,
      inputChecksum: fixture.checksum,
      status: "transcription_unavailable",
      attemptCount: 0,
      failureCode: "synthetic_engine_disabled",
      finishedAt: new Date(),
    });
    await tx.update(videoSessions).set({
      status: "transcription_unavailable",
      transcriptionStatus: "transcription_unavailable",
      manifestChecksum: fixture.checksum,
      finalEvidenceId: evidenceId,
      finalizedAt: new Date(),
    }).where(eq(videoSessions.id, session.id));
    await criticalAudit(tx, actor, {
      action: "invoercentrum.video_finalized",
      entityType: "videoSession",
      entityId: session.id,
      newValue: { testBatchKey: SPRINT3_SYNTHETIC_TEST_BATCH, evidenceId, checksum: fixture.checksum, transcriptionStatus: "transcription_unavailable", published: false, activePropertyChanged: false },
    });
    return { evidenceId, checksum: fixture.checksum, duplicate: Boolean(existingChecksum), transcriptionStatus: "transcription_unavailable" as const, published: false };
  });
}

export async function addManualVideoTimelineProposal(
  database: InvoercentrumDb,
  input: { sessionKey: string; timestampMs: number; endTimestampMs?: number; component: string; observation: string; closeupEvidenceId?: number },
  actor: EvidenceActor,
) {
  const session = await sessionForActor(database, input.sessionKey, actor);
  if (session.transcriptionStatus !== "transcription_unavailable") throw new TRPCError({ code: "CONFLICT", message: "Wacht tot de videostatus expliciet bekend is." });
  const fixture = findFixture(session.fixtureId);
  if (!Number.isInteger(input.timestampMs) || input.timestampMs < 0 || input.timestampMs >= fixture.durationMs) throw new TRPCError({ code: "BAD_REQUEST", message: "Tijdstip valt buiten de synthetische videoduur." });
  if (input.endTimestampMs !== undefined && (!Number.isInteger(input.endTimestampMs) || input.endTimestampMs <= input.timestampMs || input.endTimestampMs > fixture.durationMs)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Tijdsinterval is ongeldig." });
  }
  const evidence = session.finalEvidenceId
    ? (await database.select({ id: evidenceRecords.id, checksum: evidenceRecords.checksum }).from(evidenceRecords).where(eq(evidenceRecords.id, session.finalEvidenceId)).limit(1))[0]
    : undefined;
  if (!evidence) throw new TRPCError({ code: "NOT_FOUND", message: "Finale videobron ontbreekt." });
  if (!input.component.trim() || !input.observation.trim()) throw new TRPCError({ code: "BAD_REQUEST", message: "Component en observatie zijn verplicht." });
  return database.transaction(async (tx) => {
    const result = await tx.insert(videoTimelineProposals).values({
      testBatchKey: SPRINT3_SYNTHETIC_TEST_BATCH,
      videoSessionId: session.id,
      evidenceId: evidence.id,
      timestampMs: input.timestampMs,
      endTimestampMs: input.endTimestampMs ?? null,
      component: input.component.trim().slice(0, 120),
      observation: input.observation.trim().slice(0, 2000),
      closeupEvidenceId: input.closeupEvidenceId ?? null,
      extractionStatus: "transcription_unavailable",
      executionStatus: "not_confirmed",
      createdBy: actor.userId ?? null,
    });
    const proposalId = Number(result[0].insertId);
    await criticalAudit(tx, actor, {
      action: "invoercentrum.video_timeline_proposed",
      entityType: "videoTimelineProposal",
      entityId: proposalId,
      newValue: { testBatchKey: SPRINT3_SYNTHETIC_TEST_BATCH, videoSessionId: session.id, evidenceId: evidence.id, timestampMs: input.timestampMs, endTimestampMs: input.endTimestampMs ?? null, executionStatus: "not_confirmed", extractionStatus: "transcription_unavailable" },
    });
    return { proposalId, evidenceId: evidence.id, reviewStatus: "proposed" as const, published: false };
  });
}

export async function reviewManualVideoTimelineProposal(
  database: InvoercentrumDb,
  input: { id: number; decision: "accepted" | "rejected" | "needs_more_evidence"; reviewerNote?: string },
  actor: EvidenceActor,
) {
  return database.transaction(async (tx) => {
    const current = (await tx.select().from(videoTimelineProposals).where(and(
      eq(videoTimelineProposals.id, input.id),
      eq(videoTimelineProposals.testBatchKey, SPRINT3_SYNTHETIC_TEST_BATCH),
    )).limit(1))[0];
    if (!current) throw new TRPCError({ code: "NOT_FOUND", message: "Videotijdlijnvoorstel niet gevonden." });
    await tx.update(videoTimelineProposals).set({ reviewStatus: input.decision, reviewerId: actor.userId ?? null, reviewedAt: new Date(), reviewerNote: input.reviewerNote ?? `reviewed_by:${actor.label}:${input.decision}` }).where(eq(videoTimelineProposals.id, current.id));
    await criticalAudit(tx, actor, {
      action: "invoercentrum.video_timeline_review",
      entityType: "videoTimelineProposal",
      entityId: current.id,
      previousValue: { reviewStatus: current.reviewStatus },
      newValue: { testBatchKey: SPRINT3_SYNTHETIC_TEST_BATCH, reviewStatus: input.decision, evidenceId: current.evidenceId, published: false, activePropertyChanged: false },
    });
    return { success: true, reviewStatus: input.decision, published: false, activePropertyChanged: false };
  });
}

export async function videoDashboardForBatch(database: InvoercentrumDb, testBatchKey: string) {
  assertSprint3Batch(testBatchKey);
  const sessions = await database.select().from(videoSessions).where(eq(videoSessions.testBatchKey, testBatchKey)).orderBy(desc(videoSessions.updatedAt));
  const proposals = await database.select().from(videoTimelineProposals).where(eq(videoTimelineProposals.testBatchKey, testBatchKey)).orderBy(desc(videoTimelineProposals.createdAt));
  return {
    sessions: sessions.map(({ sessionKey, manifestChecksum, failureCode, ...session }) => ({
      ...session,
      sessionKey,
      manifestChecksum,
      failureCode: failureCode ? "technical_failure" : null,
      private: true,
    })),
    proposals: proposals.map((proposal) => ({
      id: proposal.id,
      videoSessionId: proposal.videoSessionId,
      evidenceId: proposal.evidenceId,
      timestampMs: proposal.timestampMs,
      endTimestampMs: proposal.endTimestampMs,
      component: proposal.component,
      observation: proposal.observation,
      extractionStatus: proposal.extractionStatus,
      executionStatus: proposal.executionStatus,
      reviewStatus: proposal.reviewStatus,
    })),
    transcript: "transcription_unavailable" as const,
    syntheticOnly: true,
  };
}

export function allowedSyntheticVideoFixtures() {
  return allFixtures().map((fixture) => ({ id: fixture.id, mimeType: fixture.mimeType, originalName: fixture.originalName, bytes: fixture.bytes.length, chunkBytes: fixture.chunkBytes, expectedChunks: fixtureChunks(fixture).length, durationMs: fixture.durationMs, checksum: fixture.checksum }));
}
