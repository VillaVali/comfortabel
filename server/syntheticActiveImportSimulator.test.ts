import { describe, expect, it } from "vitest";
import { getTableName } from "drizzle-orm";
import { auditLog, customers, maintenanceIssues, properties, propertyMembers, users } from "../drizzle/schema";
import { isCapabilityOpen } from "./featureGates";
import { parsePartnerCsvToEnvelope, type PartnerPrincipal } from "./invoercentrumPartner";
import { FakeDb } from "./test/fakeDb";
import { projectSyntheticActiveImport, type SyntheticActiveImportInput } from "./test/syntheticActiveImportSimulator";

const principal: PartnerPrincipal = {
  credentialId: 1,
  tenantKey: "vv7-synthetic-tenant",
  partnerOrganizationId: 1,
  organizationId: "VV7-SYNTHETIC-CSV",
  scopes: ["submit:csv"],
  keyId: "vv7-synthetic-key",
};

const T = {
  users: getTableName(users),
  customers: getTableName(customers),
  properties: getTableName(properties),
  propertyMembers: getTableName(propertyMembers),
  maintenanceIssues: getTableName(maintenanceIssues),
  auditLog: getTableName(auditLog),
};

function freshDb() {
  return new FakeDb({
    [T.users]: [],
    [T.customers]: [],
    [T.properties]: [],
    [T.propertyMembers]: [],
    [T.maintenanceIssues]: [],
    [T.auditLog]: [],
  });
}

const headers = [
  "sourceSystem", "sourceAccountId", "documentId", "documentVersion", "documentType", "sourceLineId",
  "componentCode", "componentLabel", "scope", "offerState", "acceptanceState", "completionState",
  "reliabilityScore", "reliabilityBasis", "objectRefScheme", "objectRefValue", "street", "houseNumber",
  "postalCode", "city", "countryCode", "evidenceId", "evidenceVersion", "evidenceRole", "evidenceSha256", "evidenceMimeType",
] as const;

type CaseKey = "001" | "002" | "003" | "004" | "005";
type SourceKind = "offer" | "invoice" | "completion_report";

function csvEnvelope(input: {
  caseKey: CaseKey;
  documentId: string;
  sourceKind: SourceKind;
  sourceLineId: string;
  completionState?: "not_completed" | "completed_claimed";
}) {
  const completionState = input.completionState ?? "not_completed";
  const values = {
    sourceSystem: "vv_2026_007_synthetic_csv",
    sourceAccountId: `VV7-SYNTHETIC-${input.caseKey}`,
    documentId: input.documentId,
    documentVersion: "1",
    documentType: input.sourceKind,
    sourceLineId: input.sourceLineId,
    componentCode: "synthetic.maintenance",
    componentLabel: "Synthetisch onderhoudsonderdeel",
    scope: "Volledig fictieve Mini Pilot 5-CSV-regel zonder persoonsgegevens.",
    offerState: input.sourceKind === "offer" ? "offered" : "not_offered",
    acceptanceState: input.sourceKind === "offer" ? "accepted" : "unknown",
    completionState,
    reliabilityScore: "90",
    reliabilityBasis: "vv7_synthetic_test_fixture",
    objectRefScheme: "vv7_synthetic_object",
    objectRefValue: `VV7-${input.caseKey}-OBJECT`,
    street: `Synthetische Testlaan ${input.caseKey}`,
    houseNumber: "1",
    postalCode: "1234 AB",
    city: "Teststad",
    countryCode: "NL",
    evidenceId: `VV7-EVIDENCE-${input.documentId}`,
    evidenceVersion: "1",
    evidenceRole: completionState === "completed_claimed" ? "completion" : input.sourceKind === "invoice" ? "invoice" : "offer",
    evidenceSha256: "a".repeat(64),
    evidenceMimeType: "application/pdf",
  } satisfies Record<(typeof headers)[number], string>;
  return parsePartnerCsvToEnvelope([headers.join(","), headers.map((header) => values[header]).join(",")].join("\n"), principal);
}

function projectionInput(caseKey: CaseKey, documentId: string): SyntheticActiveImportInput {
  const envelope = csvEnvelope({
    caseKey,
    documentId,
    sourceKind: "completion_report",
    sourceLineId: `line-${documentId}`,
    completionState: "completed_claimed",
  });
  return {
    fixture: true,
    caseKey,
    sources: [{ envelope, reviewedCompletionLineIds: [`line-${documentId}`] }],
    fixtureExecutedAt: new Date("2026-10-18T10:00:00.000Z"),
  };
}

function targetCounts(db: FakeDb) {
  return Object.fromEntries(Object.entries(T).map(([key, table]) => [key, db.rowsOf(table).length]));
}

describe("VV-2026-007 — complete synthetische CSV-klantimport in FakeDb", () => {
  it("S1 projects one new fictional customer, user, property, active owner membership and reviewed work", async () => {
    const db = freshDb();
    const result = await projectSyntheticActiveImport(db, projectionInput("001", "VV7-NEW-001"));

    expect(result).toMatchObject({
      outcome: "projected",
      parsedSourceCount: 1,
      projectedExecutionCount: 1,
      activeWriteAttempts: 0,
      runtimeExposed: false,
      providerCalls: 0,
    });
    expect(targetCounts(db)).toMatchObject({ users: 1, customers: 1, properties: 1, propertyMembers: 1, maintenanceIssues: 1, auditLog: 1 });
    expect(db.rowsOf(T.users)[0]).toMatchObject({ email: "vv2026007-minipilot5-001@synthetic.invalid", isActive: true, role: "user" });
    expect(db.rowsOf(T.customers)[0]).toMatchObject({ userId: result.userId, email: "vv2026007-minipilot5-001@synthetic.invalid", isActive: true });
    expect(db.rowsOf(T.properties)[0]).toMatchObject({ customerId: result.customerId, addressSource: "import", status: "concept", isActive: true });
    expect(db.rowsOf(T.propertyMembers)[0]).toMatchObject({ propertyId: result.propertyId, userId: result.userId, role: "owner", status: "active" });
    expect(db.rowsOf(T.maintenanceIssues)[0]).toMatchObject({ propertyId: result.propertyId, status: "uitgevoerd", executedAt: new Date("2026-10-18T10:00:00.000Z") });
  });

  it("S2 reuses an existing fictional customer and property while appending one new reviewed historical work item", async () => {
    const db = freshDb();
    const first = await projectSyntheticActiveImport(db, projectionInput("002", "VV7-EXISTING-INITIAL"));
    const before = targetCounts(db);
    const second = await projectSyntheticActiveImport(db, projectionInput("002", "VV7-EXISTING-FOLLOWUP"));

    expect(second).toMatchObject({ outcome: "projected", userId: first.userId, customerId: first.customerId, propertyId: first.propertyId, membershipId: first.membershipId, projectedExecutionCount: 1 });
    expect(targetCounts(db)).toMatchObject({
      users: before.users,
      customers: before.customers,
      properties: before.properties,
      propertyMembers: before.propertyMembers,
      maintenanceIssues: before.maintenanceIssues + 1,
      auditLog: before.auditLog + 1,
    });
  });

  it("S3 treats an identical offered dossier as a replay without duplicate user, customer, property, membership or work rows", async () => {
    const db = freshDb();
    const input = projectionInput("001", "VV7-REPLAY-001");
    const first = await projectSyntheticActiveImport(db, input);
    const before = targetCounts(db);
    const replay = await projectSyntheticActiveImport(db, input);

    expect(replay).toMatchObject({ outcome: "replayed", userId: first.userId, propertyId: first.propertyId, maintenanceIssueIds: first.maintenanceIssueIds });
    expect(targetCounts(db)).toEqual(before);
  });

  it("S4 rejects a conflicting fictional property claim before any target-table write", async () => {
    const db = freshDb();
    const input = projectionInput("003", "VV7-CONFLICT-003");
    db.rowsOf(T.users).push({ id: 700, name: "Other synthetic user", email: "other@synthetic.invalid", role: "user", isActive: true });
    db.rowsOf(T.customers).push({ id: 701, userId: 700, email: "other@synthetic.invalid", type: "particulier", isActive: true });
    db.rowsOf(T.properties).push({ id: 702, customerId: 701, street: "Synthetische Testlaan 003", houseNumber: "1", postalCode: "1234 AB", city: "Teststad", normalizedAddressKey: "1234AB-1", isActive: true });
    db.rowsOf(T.propertyMembers).push({ id: 703, propertyId: 702, userId: 700, role: "owner", status: "active" });
    const before = JSON.stringify(db.tables);

    await expect(projectSyntheticActiveImport(db, input)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(JSON.stringify(db.tables)).toBe(before);
  });

  it("S5 maps historical offer, invoice and reviewed completion sources without treating an invoice as completed work", async () => {
    const db = freshDb();
    const offer = csvEnvelope({ caseKey: "005", documentId: "VV7-HISTORY-OFFER", sourceKind: "offer", sourceLineId: "line-offer" });
    const invoice = csvEnvelope({ caseKey: "005", documentId: "VV7-HISTORY-INVOICE", sourceKind: "invoice", sourceLineId: "line-invoice" });
    const completion = csvEnvelope({ caseKey: "005", documentId: "VV7-HISTORY-COMPLETION", sourceKind: "completion_report", sourceLineId: "line-completion", completionState: "completed_claimed" });
    const result = await projectSyntheticActiveImport(db, {
      fixture: true,
      caseKey: "005",
      sources: [
        { envelope: offer },
        { envelope: invoice },
        { envelope: completion, reviewedCompletionLineIds: ["line-completion"] },
      ],
      fixtureExecutedAt: new Date("2026-10-18T10:00:00.000Z"),
    });

    expect(result).toMatchObject({ parsedSourceCount: 3, projectedExecutionCount: 1, providerCalls: 0 });
    expect(db.rowsOf(T.maintenanceIssues)).toHaveLength(1);
    expect(db.rowsOf(T.maintenanceIssues)[0]).toMatchObject({ status: "uitgevoerd", completionEvidence: expect.stringContaining("VV7-HISTORY-COMPLETION") });
  });

  it("rolls back every synthetic transaction fault without mutating the isolated fixture database", async () => {
    for (const testFaultAt of ["after_user", "after_customer", "after_property", "after_membership", "before_history"] as const) {
      const db = freshDb();
      const before = JSON.stringify(db.tables);
      await expect(projectSyntheticActiveImport(db, { ...projectionInput("004", `VV7-ROLLBACK-${testFaultAt}`), testFaultAt })).rejects.toThrow(`SYNTHETIC_ACTIVE_IMPORT_TEST_FAULT_${testFaultAt}`);
      expect(JSON.stringify(db.tables)).toBe(before);
    }
  });

  it("leaves every externally gated capability closed during the complete local simulation", () => {
    expect(isCapabilityOpen("customer_activation")).toBe(false);
    expect(isCapabilityOpen("email")).toBe(false);
    expect(isCapabilityOpen("public_data")).toBe(false);
    expect(isCapabilityOpen("document_storage")).toBe(false);
    expect(isCapabilityOpen("ai")).toBe(true);
    expect(isCapabilityOpen("partner_intake")).toBe(false);
  });
});
