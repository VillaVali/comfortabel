import { afterEach, describe, expect, it } from "vitest";
import { eraseSyntheticAccountData } from "./privacy";
import { FakeDb } from "./test/fakeDb";

const originalEnv = {
  nodeEnv: process.env.NODE_ENV,
  databaseUrl: process.env.DATABASE_URL,
  erasure: process.env.COMFORTABEL_SYNTHETIC_ERASURE,
};

afterEach(() => {
  process.env.NODE_ENV = originalEnv.nodeEnv;
  process.env.DATABASE_URL = originalEnv.databaseUrl;
  process.env.COMFORTABEL_SYNTHETIC_ERASURE = originalEnv.erasure;
});

function enabledTestDb() {
  process.env.NODE_ENV = "test";
  process.env.DATABASE_URL = "mysql://127.0.0.1:3306/synthetic";
  process.env.COMFORTABEL_SYNTHETIC_ERASURE = "enabled";
  return new FakeDb({
    users: [{ id: 701, email: "vv7-lr-arjan@synthetisch.invalid", name: "Fictieve tester", isActive: true }],
    customers: [{ id: 702, userId: 701, email: "vv7-lr-arjan@synthetisch.invalid", firstName: "Fictief", lastName: "Tester", isActive: true }],
    userProfile: [{ id: 703, userId: 701, phone: "+31000000000", birthYear: 1980 }],
    consents: [{ id: 704, userId: 701, consentType: "test", granted: true }],
    propertyMembers: [{ id: 705, userId: 701, propertyId: 706, status: "active" }],
    documents: [{ id: 707, propertyId: 706, uploadedBy: 701, fileKey: "synthetic-only/file" }],
    chatMessages: [{ id: 708, userId: 701, propertyId: 706, content: "synthetic" }],
    aiChatUsage: [{ id: 709, userId: 701, propertyId: 706, questionCount: 1 }],
    passwordResetTokens: [{ id: 710, userId: 701, token: "synthetic-token" }],
    emailLogs: [{ id: 711, userId: 701, resendId: "synthetic-email" }],
    referralCodes: [{ id: 712, userId: 701, code: "SYNTH" }],
    notifications: [{ id: 713, userId: 701, title: "synthetic" }],
    dossierNotes: [{ id: 714, userId: 701, body: "synthetic" }],
    zeroMeasurementRequests: [{ id: 715, userId: 701, propertyId: 706, phone: "000" }],
    changeRequests: [{ id: 716, requestedBy: 701, propertyId: 706, fieldCategory: "B", fieldName: "synthetic" }],
    invitations: [{ id: 717, customerId: 702, invitedBy: 701, email: "vv7-lr-arjan@synthetisch.invalid" }],
    privacyRequests: [{ id: 718, requesterUserId: 701, kind: "erasure", status: "blocked_storage" }],
    auditLog: [{ id: 719, actorUserId: 701, action: "privacy.request.create" }],
  });
}

describe("synthetic account erasure", () => {
  it("deletes direct synthetic data, anonymizes the customer and retains legal/audit records", async () => {
    const db = enabledTestDb();

    const result = await eraseSyntheticAccountData(db, 701);

    expect(result).toMatchObject({
      userId: 701,
      directUserDataDeleted: true,
      customerRecordsAnonymized: 1,
      membershipsDeleted: 1,
      fileMetadataRetained: 1,
      fileBytesDeleted: false,
      legalAuditAndPrivacyCaseRetained: true,
      releaseStatus: "SYNTHETIC_ONLY_PROVIDER_ERASURE_STILL_REQUIRED",
    });
    expect(db.rowsOf("users")[0]).toMatchObject({
      id: 701,
      name: "Verwijderde synthetische gebruiker",
      isActive: false,
      passwordHash: null,
    });
    expect(db.rowsOf("customers")[0]).toMatchObject({
      id: 702,
      userId: null,
      firstName: null,
      lastName: null,
      isActive: false,
    });
    expect(db.rowsOf("userProfile")).toHaveLength(0);
    expect(db.rowsOf("propertyMembers")).toHaveLength(0);
    expect(db.rowsOf("chatMessages")).toHaveLength(0);
    expect(db.rowsOf("aiChatUsage")).toHaveLength(0);
    expect(db.rowsOf("documents")).toHaveLength(1);
    expect(db.rowsOf("consents")).toHaveLength(1);
    expect(db.rowsOf("privacyRequests")).toHaveLength(1);
    expect(db.rowsOf("auditLog").some((row) => row.action === "privacy.synthetic_erasure")).toBe(true);
  });

  it("fails closed for a non-loopback database before touching data", async () => {
    const db = enabledTestDb();
    process.env.DATABASE_URL = "mysql://gateway06.us-east-1.prod.aws.tidbcloud.com:4000/project";

    await expect(eraseSyntheticAccountData(db, 701)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(db.rowsOf("users")[0]).toMatchObject({ email: "vv7-lr-arjan@synthetisch.invalid", isActive: true });
  });

  it("fails closed for a real-looking email even on loopback", async () => {
    const db = enabledTestDb();
    db.rowsOf("users")[0].email = "real.person@example.com";

    await expect(eraseSyntheticAccountData(db, 701)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(db.rowsOf("users")[0]).toMatchObject({ email: "real.person@example.com", isActive: true });
  });
});
