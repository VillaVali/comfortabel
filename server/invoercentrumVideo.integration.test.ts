import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, count, eq } from "drizzle-orm";
import {
  auditLog,
  customers,
  documents,
  emailLogs,
  evidenceRecords,
  invitations,
  passportDrafts,
  properties,
  propertyMembers,
  users,
  videoChunks,
  videoProcessingJobs,
  videoSessions,
  videoTimelineProposals,
} from "../drizzle/schema";
import { SPRINT3_SYNTHETIC_TEST_BATCH } from "../shared/invoercentrum";
import { getDb } from "./db";
import { resetSyntheticTestBatch } from "./invoercentrum";
import {
  addManualVideoTimelineProposal,
  createSyntheticVideoSession,
  finalizeSyntheticVideoSession,
  getSyntheticVideoSessionStatus,
  reviewManualVideoTimelineProposal,
  syntheticVideoFixture,
  uploadSyntheticVideoChunk,
  videoDashboardForBatch,
  type VideoStorage,
} from "./invoercentrumVideo";

const actor = { label: "sprint3_synthetic_verification" };
const activeTables = { users, customers, properties, propertyMembers, invitations, emailLogs, documents };
type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

class FakeVideoStorage implements VideoStorage {
  objects = new Map<string, Buffer>();
  async put(input: { key: string; buffer: Buffer; mimeType: string }) {
    expect(input.key).toContain(`invoercentrum/private/${SPRINT3_SYNTHETIC_TEST_BATCH}/video/`);
    expect(input.mimeType).toBe("video/mp4");
    this.objects.set(input.key, Buffer.from(input.buffer));
    return { key: input.key };
  }
}

let db: Db;
let storage: FakeVideoStorage;
let baseline: Record<keyof typeof activeTables, number>;
let sessionKey = "";
let sessionId = 0;
let evidenceId = 0;
let timelineProposalId = 0;
const fixture = syntheticVideoFixture("video-fixture-3chunk-v1");
const expectedChunks = Math.ceil(fixture.bytes.length / fixture.chunkBytes);

async function activeCounts(): Promise<Record<keyof typeof activeTables, number>> {
  const entries = await Promise.all(Object.entries(activeTables).map(async ([name, table]) => {
    const result = await db.select({ total: count() }).from(table);
    return [name, Number(result[0]?.total ?? 0)] as const;
  }));
  return Object.fromEntries(entries) as Record<keyof typeof activeTables, number>;
}

function fixtureChunk(index: number) {
  const start = index * fixture.chunkBytes;
  return fixture.bytes.subarray(start, Math.min(start + fixture.chunkBytes, fixture.bytes.length));
}

describe("Sprint 3 — private synthetic video chain", () => {
  beforeAll(async () => {
    db = await getDb() as Db;
    if (!db) throw new Error("Database required for Sprint 3 synthetic verification");
    storage = new FakeVideoStorage();
    await resetSyntheticTestBatch(db, actor, SPRINT3_SYNTHETIC_TEST_BATCH);
    baseline = await activeCounts();
  });

  afterAll(async () => {
    await resetSyntheticTestBatch(db, actor, SPRINT3_SYNTHETIC_TEST_BATCH);
  });

  it("V01 creates a private session only for a fixed server fixture", async () => {
    const session = await createSyntheticVideoSession(db, { testBatchKey: SPRINT3_SYNTHETIC_TEST_BATCH, fixtureId: "video-fixture-3chunk-v1" }, actor);
    sessionKey = session.sessionKey;
    sessionId = session.sessionId;
    expect(session).toMatchObject({ fixtureId: "video-fixture-3chunk-v1", status: "created", private: true });
    await expect(createSyntheticVideoSession(db, { testBatchKey: SPRINT3_SYNTHETIC_TEST_BATCH, fixtureId: "unknown-camera-video" }, actor)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("V02 shows a resumable manifest and refuses finalization before all chunks exist", async () => {
    const status = await getSyntheticVideoSessionStatus(db, sessionKey, actor);
    expect(status).toMatchObject({ receivedChunks: 0, expectedChunks, private: true });
    await expect(finalizeSyntheticVideoSession(db, sessionKey, actor, storage)).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("V03 accepts an allowlisted first chunk and treats an exact retry as idempotent", async () => {
    const initial = await uploadSyntheticVideoChunk(db, { sessionKey, chunkIndex: 0, bytes: fixtureChunk(0), declaredMimeType: "video/mp4" }, actor, storage);
    const retry = await uploadSyntheticVideoChunk(db, { sessionKey, chunkIndex: 0, bytes: fixtureChunk(0), declaredMimeType: "video/mp4" }, actor, storage);
    expect(initial).toMatchObject({ duplicate: false, receivedChunks: 1, expectedChunks, status: "uploading" });
    expect(retry).toMatchObject({ duplicate: true, receivedChunks: 1 });
    expect(storage.objects.size).toBe(1);
  });

  it("V04 rejects altered or non-fixture bytes before a second private chunk object is stored", async () => {
    const before = storage.objects.size;
    await expect(uploadSyntheticVideoChunk(db, { sessionKey, chunkIndex: 1, bytes: Buffer.from("not-a-synthetic-video"), declaredMimeType: "video/mp4" }, actor, storage)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(storage.objects.size).toBe(before);
  });

  it("V05 resumes the missing chunks and reaches a gapless server manifest", async () => {
    for (let chunkIndex = 1; chunkIndex < expectedChunks; chunkIndex += 1) {
      await uploadSyntheticVideoChunk(db, { sessionKey, chunkIndex, bytes: fixtureChunk(chunkIndex), declaredMimeType: "video/mp4" }, actor, storage);
    }
    const status = await getSyntheticVideoSessionStatus(db, sessionKey, actor);
    expect(status).toMatchObject({ receivedChunks: expectedChunks, expectedChunks, status: "ready_for_finalize" });
    expect(status.confirmedChunks.map((chunk) => chunk.chunkIndex)).toEqual(Array.from({ length: expectedChunks }, (_, index) => index));
  });

  it("V06 finalizes one immutable video evidence version and records explicit transcription_unavailable", async () => {
    const finalized = await finalizeSyntheticVideoSession(db, sessionKey, actor, storage);
    evidenceId = finalized.evidenceId;
    expect(finalized).toMatchObject({ duplicate: false, transcriptionStatus: "transcription_unavailable", published: false });
    const session = (await db.select().from(videoSessions).where(eq(videoSessions.id, sessionId)).limit(1))[0];
    const evidence = (await db.select().from(evidenceRecords).where(eq(evidenceRecords.id, evidenceId)).limit(1))[0];
    const job = (await db.select().from(videoProcessingJobs).where(and(eq(videoProcessingJobs.evidenceId, evidenceId), eq(videoProcessingJobs.testBatchKey, SPRINT3_SYNTHETIC_TEST_BATCH))).limit(1))[0];
    expect(session).toMatchObject({ finalEvidenceId: evidenceId, transcriptionStatus: "transcription_unavailable" });
    expect(evidence).toMatchObject({ evidenceType: "video", status: "review_nodig", checksumAlgorithm: "sha256" });
    expect(job).toMatchObject({ status: "transcription_unavailable", failureCode: "synthetic_engine_disabled" });
  });

  it("V07 rejects a timeline interval outside the known fixture duration", async () => {
    await expect(addManualVideoTimelineProposal(db, { sessionKey, timestampMs: 9_999, component: "badkamer", observation: "ongeldige tijd" }, actor)).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("V08 stores a manual timestamped observation with execution not confirmed and human review", async () => {
    const proposal = await addManualVideoTimelineProposal(db, { sessionKey, timestampMs: 1_000, endTimestampMs: 1_500, component: "badkamer", observation: "Synthetische vochtplek gemeld; niet technisch vastgesteld." }, actor);
    timelineProposalId = proposal.proposalId;
    expect(proposal).toMatchObject({ evidenceId, reviewStatus: "proposed", published: false });
    const review = await reviewManualVideoTimelineProposal(db, { id: timelineProposalId, decision: "accepted", reviewerNote: "synthetische review" }, actor);
    const row = (await db.select().from(videoTimelineProposals).where(eq(videoTimelineProposals.id, timelineProposalId)).limit(1))[0];
    expect(review).toMatchObject({ success: true, reviewStatus: "accepted", activePropertyChanged: false });
    expect(row).toMatchObject({ extractionStatus: "transcription_unavailable", executionStatus: "not_confirmed", reviewStatus: "accepted" });
  });

  it("V09 redacts private storage keys and metadata from the video dashboard", async () => {
    const dashboard = await videoDashboardForBatch(db, SPRINT3_SYNTHETIC_TEST_BATCH);
    expect(dashboard).toMatchObject({ transcript: "transcription_unavailable", syntheticOnly: true });
    expect(dashboard.sessions).toHaveLength(1);
    expect(JSON.stringify(dashboard)).not.toContain("storageKey");
    expect(JSON.stringify(dashboard)).not.toContain("private-object");
    expect(dashboard.proposals[0]).toMatchObject({ id: timelineProposalId, evidenceId, executionStatus: "not_confirmed" });
  });

  it("V10 resets only the isolated video batch and leaves all active tables unchanged", async () => {
    const removed = await resetSyntheticTestBatch(db, actor, SPRINT3_SYNTHETIC_TEST_BATCH);
    expect(removed.removed).toMatchObject({ videoSessions: 1, chunks: expectedChunks, videoJobs: 1, videoTimeline: 1, evidence: 1, drafts: 1 });
    expect(await activeCounts()).toEqual(baseline);
    const leftovers = await Promise.all([
      db.select({ total: count() }).from(videoSessions).where(eq(videoSessions.testBatchKey, SPRINT3_SYNTHETIC_TEST_BATCH)),
      db.select({ total: count() }).from(videoChunks).where(eq(videoChunks.testBatchKey, SPRINT3_SYNTHETIC_TEST_BATCH)),
      db.select({ total: count() }).from(videoTimelineProposals).where(eq(videoTimelineProposals.testBatchKey, SPRINT3_SYNTHETIC_TEST_BATCH)),
    ]);
    expect(leftovers.map((entry) => Number(entry[0]?.total ?? 0))).toEqual([0, 0, 0]);
    const audit = await db.select().from(auditLog).where(eq(auditLog.entityType, "videoSession"));
    expect(audit.some((row) => row.action === "invoercentrum.video_finalized")).toBe(true);
  });
});
