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
} from "../drizzle/schema";
import { MAX_CONCEPT_DOCUMENT_BYTES, SPRINT2_SYNTHETIC_TEST_BATCH } from "../shared/invoercentrum";
import { getDb } from "./db";
import {
  PRIVATE_SYNTHETIC_EVIDENCE_MARKER,
  findPrivateEvidenceForDownload,
  registerPrivateSyntheticEvidence,
  reviewPrivateSyntheticEvidence,
  safeEvidenceForDashboard,
  type PrivateEvidenceStorage,
} from "./invoercentrumEvidence";
import { dashboardForBatch, resetSyntheticTestBatch } from "./invoercentrum";

const actor = { label: "sprint2_synthetic_verification" };
const marker = Buffer.from(PRIVATE_SYNTHETIC_EVIDENCE_MARKER, "utf8");
const jpeg = (suffix = "") => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), marker, Buffer.from(suffix), Buffer.from([0xff, 0xd9])]);
const pdf = (suffix = "") => Buffer.from(`%PDF-1.4\n% ${PRIVATE_SYNTHETIC_EVIDENCE_MARKER}\n${suffix}\n%%EOF\n`, "utf8");

class FakePrivateStorage implements PrivateEvidenceStorage {
  objects = new Map<string, Buffer>();
  async put(input: { key: string; buffer: Buffer; mimeType: string }) {
    expect(input.key).toContain(`invoercentrum/private/${SPRINT2_SYNTHETIC_TEST_BATCH}/`);
    expect(input.mimeType).toMatch(/^(image\/jpeg|application\/pdf)$/);
    this.objects.set(input.key, Buffer.from(input.buffer));
    return { key: input.key };
  }
}

const activeTables = { users, customers, properties, propertyMembers, invitations, emailLogs, documents };
let db: NonNullable<Awaited<ReturnType<typeof getDb>>>;
let storage: FakePrivateStorage;
let baseline: Record<keyof typeof activeTables, number>;
let firstEvidenceId = 0;
let privateDraftId = 0;

async function activeCounts(): Promise<Record<keyof typeof activeTables, number>> {
  const rows = await Promise.all(Object.entries(activeTables).map(async ([name, table]) => {
    const result = await db.select({ total: count() }).from(table);
    return [name, Number(result[0]?.total ?? 0)] as const;
  }));
  return Object.fromEntries(rows) as Record<keyof typeof activeTables, number>;
}

describe("Sprint 2 — private evidence chain with ten synthetic variants", () => {
  beforeAll(async () => {
    db = await getDb() as NonNullable<Awaited<ReturnType<typeof getDb>>>;
    if (!db) throw new Error("Database required for Sprint 2 synthetic verification");
    storage = new FakePrivateStorage();
    await resetSyntheticTestBatch(db, actor, SPRINT2_SYNTHETIC_TEST_BATCH);
    baseline = await activeCounts();
  });

  afterAll(async () => {
    await resetSyntheticTestBatch(db, actor, SPRINT2_SYNTHETIC_TEST_BATCH);
  });

  it("V01 stores valid synthetic JPEG bytes with server-side SHA-256 in fake private storage", async () => {
    const result = await registerPrivateSyntheticEvidence(db, {
      testBatchKey: SPRINT2_SYNTHETIC_TEST_BATCH,
      evidenceType: "photo",
      originalName: "synthetic-roof.jpg",
      declaredMimeType: "image/jpeg",
      buffer: jpeg("roof"),
    }, actor, storage);
    firstEvidenceId = result.evidenceId;
    privateDraftId = result.draftId;
    expect(result).toMatchObject({ duplicate: false, sourceVersion: "1", storage: "private_stored" });
    expect(result.checksum).toMatch(/^[a-f0-9]{64}$/);
    expect(storage.objects.size).toBe(1);
  });

  it("V02 stores valid synthetic PDF bytes in the same private test-only chain", async () => {
    const result = await registerPrivateSyntheticEvidence(db, {
      testBatchKey: SPRINT2_SYNTHETIC_TEST_BATCH,
      passportDraftId: privateDraftId,
      evidenceType: "document",
      originalName: "synthetic-inspection.pdf",
      declaredMimeType: "application/pdf",
      buffer: pdf("inspection"),
    }, actor, storage);
    expect(result).toMatchObject({ duplicate: false, sourceVersion: "1", storage: "private_stored" });
    expect(storage.objects.size).toBe(2);
  });

  it("V03 rejects a MIME/signature mismatch before a private object or evidence record is created", async () => {
    const before = storage.objects.size;
    await expect(registerPrivateSyntheticEvidence(db, {
      testBatchKey: SPRINT2_SYNTHETIC_TEST_BATCH,
      evidenceType: "photo",
      originalName: "mismatch.jpg",
      declaredMimeType: "image/jpeg",
      buffer: pdf("wrong type"),
    }, actor, storage)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(storage.objects.size).toBe(before);
  });

  it("V04 enforces the real 20 MB byte boundary before storage", async () => {
    const tooLarge = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), marker, Buffer.alloc(MAX_CONCEPT_DOCUMENT_BYTES)]);
    const before = storage.objects.size;
    await expect(registerPrivateSyntheticEvidence(db, {
      testBatchKey: SPRINT2_SYNTHETIC_TEST_BATCH,
      evidenceType: "photo",
      originalName: "too-large.jpg",
      declaredMimeType: "image/jpeg",
      buffer: tooLarge,
    }, actor, storage)).rejects.toMatchObject({ code: "PAYLOAD_TOO_LARGE" });
    expect(storage.objects.size).toBe(before);
  });

  it("V05 refuses unmarked bytes even when the signature and client MIME look valid", async () => {
    await expect(registerPrivateSyntheticEvidence(db, {
      testBatchKey: SPRINT2_SYNTHETIC_TEST_BATCH,
      evidenceType: "photo",
      originalName: "not-synthetic.jpg",
      declaredMimeType: "image/jpeg",
      buffer: Buffer.from([0xff, 0xd8, 0xff, 0xff, 0xd9]),
    }, actor, storage)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("V06 returns the existing evidence record for exact duplicate bytes", async () => {
    const duplicate = await registerPrivateSyntheticEvidence(db, {
      testBatchKey: SPRINT2_SYNTHETIC_TEST_BATCH,
      passportDraftId: privateDraftId,
      evidenceType: "photo",
      originalName: "renamed-but-same.jpg",
      declaredMimeType: "image/jpeg",
      buffer: jpeg("roof"),
    }, actor, storage);
    expect(duplicate).toMatchObject({ duplicate: true, evidenceId: firstEvidenceId, storage: "already_private" });
    expect(storage.objects.size).toBe(2);
  });

  it("V07 creates an immutable version for changed bytes within the same logical evidence lineage", async () => {
    const versionTwo = await registerPrivateSyntheticEvidence(db, {
      testBatchKey: SPRINT2_SYNTHETIC_TEST_BATCH,
      passportDraftId: privateDraftId,
      evidenceType: "photo",
      originalName: "synthetic-roof.jpg",
      declaredMimeType: "image/jpeg",
      buffer: jpeg("roof-v2"),
    }, actor, storage);
    expect(versionTwo).toMatchObject({ duplicate: false, sourceVersion: "2", storage: "private_stored" });
    expect(versionTwo.evidenceId).not.toBe(firstEvidenceId);
  });

  it("V08 rejects executable-like bytes before private storage", async () => {
    const before = storage.objects.size;
    await expect(registerPrivateSyntheticEvidence(db, {
      testBatchKey: SPRINT2_SYNTHETIC_TEST_BATCH,
      evidenceType: "document",
      originalName: "unsafe.pdf",
      declaredMimeType: "application/pdf",
      buffer: Buffer.concat([Buffer.from([0x4d, 0x5a]), marker]),
    }, actor, storage)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(storage.objects.size).toBe(before);
  });

  it("V09 keeps private object keys out of dashboard output but resolves them only server-side", async () => {
    const privateRecord = await findPrivateEvidenceForDownload(db, firstEvidenceId, SPRINT2_SYNTHETIC_TEST_BATCH);
    expect(privateRecord.storageKey).toContain("invoercentrum/private/");
    const raw = (await db.select().from(evidenceRecords).where(eq(evidenceRecords.id, firstEvidenceId)).limit(1))[0];
    const safe = safeEvidenceForDashboard(raw);
    expect(safe).not.toHaveProperty("storageKey");
    expect(safe).not.toHaveProperty("metadata");
    expect(safe).toMatchObject({ storage: "private_stored" });
  });

  it("V10 records human evidence review with audit while active customer-facing tables remain unchanged", async () => {
    const review = await reviewPrivateSyntheticEvidence(db, { id: firstEvidenceId, decision: "accepted", reviewerNote: "synthetic evidence approved" }, actor, SPRINT2_SYNTHETIC_TEST_BATCH);
    expect(review).toMatchObject({ success: true, published: false, activePropertyChanged: false, status: "goedgekeurd_voor_concept" });
    const evidence = (await db.select().from(evidenceRecords).where(eq(evidenceRecords.id, firstEvidenceId)).limit(1))[0];
    expect(evidence).toMatchObject({ status: "goedgekeurd_voor_concept", reviewerId: null });
    const audit = await db.select().from(auditLog).where(and(eq(auditLog.entityType, "evidenceRecord"), eq(auditLog.entityId, firstEvidenceId)));
    expect(audit.some((row) => row.action === "invoercentrum.evidence_review")).toBe(true);
    expect(await activeCounts()).toEqual(baseline);
    const dashboard = await dashboardForBatch(db, SPRINT2_SYNTHETIC_TEST_BATCH);
    expect(dashboard.evidence.length).toBe(3);
    expect(dashboard.evidence.every((record) => !("storageKey" in record) && !("metadata" in record))).toBe(true);
  });
});
