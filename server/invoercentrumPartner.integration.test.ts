import { and, asc, count, eq } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  customers,
  documents,
  emailLogs,
  invitations,
  inspectionItems,
  inspections,
  maintenanceIssues,
  maintenancePlanning,
  partnerAssertions,
  partnerAuditEvents,
  partnerIntakeExceptions,
  partnerSourceDocuments,
  partnerSubmissions,
  passportDrafts,
  properties,
  sourceImports,
  propertyMembers,
  serviceRequests,
  syntheticImportPlans,
  users,
} from "../drizzle/schema";
import {
  SPRINT6_PARTNER_PROFILES,
  SPRINT6_SYNTHETIC_TEST_BATCH,
  createSprint6SyntheticEnvelope,
} from "../shared/invoercentrum";
import { getDb } from "./db";
import {
  authenticateSyntheticPartner,
  parsePartnerCsvToEnvelope,
  resetSprint6PartnerData,
  reviewPartnerAssertion,
  revokeSyntheticPartnerCredential,
  seedSprint6SyntheticPartners,
  submitPartnerEnvelope,
  syntheticPartnerPrincipal,
} from "./invoercentrumPartner";
import { recordSyntheticImportPlan } from "./invoercentrumImportReadiness";

const actor = { label: "sprint6_partner_contract_runner" };
const activeTables = {
  users, customers, properties, propertyMembers, invitations, emailLogs, documents,
  inspections, inspectionItems, maintenanceIssues, maintenancePlanning, serviceRequests,
};
let db: NonNullable<Awaited<ReturnType<typeof getDb>>>;
let baseline: Record<keyof typeof activeTables, number>;
const foxtrotSecret = randomBytes(32).toString("base64url");

async function activeCounts() {
  return Object.fromEntries(await Promise.all(Object.entries(activeTables).map(async ([key, table]) => {
    const value = await db.select({ total: count() }).from(table);
    return [key, Number(value[0]?.total ?? 0)];
  }))) as Record<keyof typeof activeTables, number>;
}

/**
 * Deliberately limited to technical metadata: it is an in-memory isolation
 * fingerprint, never customer content, contact data, addresses or documents.
 */
async function activeMetadataSnapshot() {
  return {
    users: await db.select({ id: users.id, isActive: users.isActive, role: users.role, updatedAt: users.updatedAt }).from(users).orderBy(asc(users.id)),
    customers: await db.select({ id: customers.id, userId: customers.userId, isActive: customers.isActive, updatedAt: customers.updatedAt }).from(customers).orderBy(asc(customers.id)),
    properties: await db.select({ id: properties.id, customerId: properties.customerId, isActive: properties.isActive, status: properties.status, updatedAt: properties.updatedAt }).from(properties).orderBy(asc(properties.id)),
    propertyMembers: await db.select({ id: propertyMembers.id, propertyId: propertyMembers.propertyId, userId: propertyMembers.userId, status: propertyMembers.status, role: propertyMembers.role, updatedAt: propertyMembers.updatedAt }).from(propertyMembers).orderBy(asc(propertyMembers.id)),
    invitations: await db.select({ id: invitations.id, customerId: invitations.customerId, invitedBy: invitations.invitedBy, acceptedAt: invitations.acceptedAt, expiresAt: invitations.expiresAt, createdAt: invitations.createdAt }).from(invitations).orderBy(asc(invitations.id)),
    emailLogs: await db.select({ id: emailLogs.id, userId: emailLogs.userId, emailType: emailLogs.emailType, sentAt: emailLogs.sentAt }).from(emailLogs).orderBy(asc(emailLogs.id)),
    documents: await db.select({ id: documents.id, propertyId: documents.propertyId, inspectionId: documents.inspectionId, inspectionItemId: documents.inspectionItemId, createdAt: documents.createdAt }).from(documents).orderBy(asc(documents.id)),
    inspections: await db.select({ id: inspections.id, propertyId: inspections.propertyId, status: inspections.status, updatedAt: inspections.updatedAt }).from(inspections).orderBy(asc(inspections.id)),
    inspectionItems: await db.select({ id: inspectionItems.id, inspectionId: inspectionItems.inspectionId, answer: inspectionItems.answer }).from(inspectionItems).orderBy(asc(inspectionItems.id)),
    maintenanceIssues: await db.select({ id: maintenanceIssues.id, propertyId: maintenanceIssues.propertyId, inspectionId: maintenanceIssues.inspectionId, status: maintenanceIssues.status, updatedAt: maintenanceIssues.updatedAt }).from(maintenanceIssues).orderBy(asc(maintenanceIssues.id)),
    maintenancePlanning: await db.select({ id: maintenancePlanning.id, propertyId: maintenancePlanning.propertyId, status: maintenancePlanning.status, createdAt: maintenancePlanning.createdAt }).from(maintenancePlanning).orderBy(asc(maintenancePlanning.id)),
    serviceRequests: await db.select({ id: serviceRequests.id, propertyId: serviceRequests.propertyId, maintenanceIssueId: serviceRequests.maintenanceIssueId, requestedBy: serviceRequests.requestedBy, status: serviceRequests.status, updatedAt: serviceRequests.updatedAt }).from(serviceRequests).orderBy(asc(serviceRequests.id)),
  };
}

async function principal(organizationId: "S6-CSV-Delta" | "S6-JSON-Echo" | "S6-API-Foxtrot") {
  return syntheticPartnerPrincipal(db, organizationId);
}

function profile(organizationId: "S6-CSV-Delta" | "S6-JSON-Echo" | "S6-API-Foxtrot") {
  const item = SPRINT6_PARTNER_PROFILES.find((candidate) => candidate.organizationId === organizationId);
  if (!item) throw new Error("Missing synthetic profile");
  return item;
}

describe("Sprint 6 — tenantgescheiden synthetische partnerinvoer", () => {
  beforeAll(async () => {
    db = await getDb() as NonNullable<Awaited<ReturnType<typeof getDb>>>;
    if (!db) throw new Error("Database required for Sprint 6 verification");
    process.env.INVOERCENTRUM_SPRINT6_TEST_SECRET_S6_API_FOXTROT = foxtrotSecret;
    await resetSprint6PartnerData(db, actor);
    baseline = await activeCounts();
    await seedSprint6SyntheticPartners(db);
  });

  afterAll(async () => {
    await resetSprint6PartnerData(db, actor);
    delete process.env.INVOERCENTRUM_SPRINT6_TEST_SECRET_S6_API_FOXTROT;
  });

  it("P01 seeds exactly three technical partners without users, memberships or secrets in output", async () => {
    const credentials = await Promise.all(["S6-CSV-Delta", "S6-JSON-Echo", "S6-API-Foxtrot"].map((id) => principal(id as "S6-CSV-Delta")));
    expect(credentials).toHaveLength(3);
    expect(credentials.map((item) => item.scopes.length)).toEqual([1, 2, 2]);
    expect(await activeCounts()).toEqual(baseline);
  });

  it("P02 accepts a valid JSON envelope as an isolated inactive concept chain", async () => {
    const echo = await principal("S6-JSON-Echo");
    const payload = createSprint6SyntheticEnvelope(profile("S6-JSON-Echo"), { documentId: "S6-ECHO-JSON-001" });
    const result = await submitPartnerEnvelope(db, echo, payload, { channel: "json", idempotencyKey: "p02-json-idempotency" });
    expect(result).toMatchObject({ status: "accepted_for_review", replayed: false, activePropertyChanged: false });
    expect(await activeCounts()).toEqual(baseline);
  });

  it("P03 rejects a tenant mismatch and persists only a redacted security audit", async () => {
    const echo = await principal("S6-JSON-Echo");
    const payload = createSprint6SyntheticEnvelope(profile("S6-JSON-Echo"), { documentId: "S6-ECHO-TENANT-001" });
    payload.tenantId = "s6-tenant-other";
    await expect(submitPartnerEnvelope(db, echo, payload, { channel: "json", idempotencyKey: "p03-tenant-idempotency", correlationId: "s6-p03" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const audits = await db.select().from(partnerAuditEvents).where(and(eq(partnerAuditEvents.action, "partner.tenant_mismatch"), eq(partnerAuditEvents.correlationId, "s6-p03")));
    expect(audits.length).toBeGreaterThan(0);
    expect(audits[audits.length - 1]?.redactedMetadata).not.toContain("s6-tenant-other");
  });

  it("P04 distinguishes transport idempotency from a new document version", async () => {
    const echo = await principal("S6-JSON-Echo");
    const payload = createSprint6SyntheticEnvelope(profile("S6-JSON-Echo"), { documentId: "S6-ECHO-IDEMP-001" });
    const first = await submitPartnerEnvelope(db, echo, payload, { channel: "json", idempotencyKey: "p04-key-0001" });
    const replay = await submitPartnerEnvelope(db, echo, payload, { channel: "json", idempotencyKey: "p04-key-0001" });
    expect(replay).toMatchObject({ receiptKey: first.receiptKey, replayed: true });
    const v2 = createSprint6SyntheticEnvelope(profile("S6-JSON-Echo"), { documentId: "S6-ECHO-IDEMP-001", documentVersion: "2" });
    const secondVersion = await submitPartnerEnvelope(db, echo, v2, { channel: "json", idempotencyKey: "p04-key-0002" });
    expect(secondVersion.status).toBe("accepted_for_review");
  });

  it("P05 routes a changed same source-version payload to review instead of overwrite", async () => {
    const echo = await principal("S6-JSON-Echo");
    const changed = createSprint6SyntheticEnvelope(profile("S6-JSON-Echo"), { documentId: "S6-ECHO-IDEMP-001" });
    changed.workItems[0]!.scope = "Synthetische inhoud is gewijzigd zonder nieuwe bronversie.";
    const result = await submitPartnerEnvelope(db, echo, changed, { channel: "json", idempotencyKey: "p05-key-0001" });
    expect(result).toMatchObject({ status: "review_required", exceptions: ["SOURCE_VERSION_CONTENT_CONFLICT"] });
  });

  it("P06 imports a valid CSV adapter through the same contract handler", async () => {
    const delta = await principal("S6-CSV-Delta");
    const csv = [
      "sourceSystem,sourceAccountId,documentId,documentVersion,documentType,sourceLineId,componentCode,componentLabel,scope,offerState,acceptanceState,completionState,reliabilityScore,reliabilityBasis,objectRefScheme,objectRefValue,street,houseNumber,postalCode,city,countryCode,evidenceId,evidenceVersion,evidenceRole,evidenceSha256,evidenceMimeType",
      `synthetic_partner_system,S6-CSV-Delta-ACCOUNT,S6-DELTA-CSV-001,1,offer,1,roof.covering,Dakbedekking,"Synthetische CSV-regel, met komma",offered,unknown,not_completed,70,synthetic_csv,synthetic_project,S6-DELTA-001,Synthetische CSVstraat,6,1234SP,Teststad,NL,S6-DELTA-EVIDENCE,1,offer,${"b".repeat(64)},application/pdf`,
    ].join("\n");
    const envelope = parsePartnerCsvToEnvelope(csv, delta);
    const result = await submitPartnerEnvelope(db, delta, envelope, { channel: "csv", idempotencyKey: "p06-csv-key-0001" });
    expect(result.status).toBe("accepted_for_review");
  });

  it("P07 rejects a channel that is outside the credential scope", async () => {
    const delta = await principal("S6-CSV-Delta");
    const payload = createSprint6SyntheticEnvelope(profile("S6-CSV-Delta"), { documentId: "S6-DELTA-SCOPE-001" });
    await expect(submitPartnerEnvelope(db, delta, payload, { channel: "json", idempotencyKey: "p07-scope-key" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await activeCounts()).toEqual(baseline);
  });

  it("P08 persists a missing work address as review-required without a property link", async () => {
    const echo = await principal("S6-JSON-Echo");
    const payload = createSprint6SyntheticEnvelope(profile("S6-JSON-Echo"), { documentId: "S6-ECHO-UNBOUND-001", workAddress: undefined });
    const result = await submitPartnerEnvelope(db, echo, payload, { channel: "json", idempotencyKey: "p07-address-key" });
    expect(result).toMatchObject({ status: "review_required", exceptions: ["MISSING_WORK_ADDRESS"] });
    const exceptions = await db.select().from(partnerIntakeExceptions).where(eq(partnerIntakeExceptions.code, "MISSING_WORK_ADDRESS"));
    expect(exceptions).toHaveLength(1);
  });

  it("P09 never turns a completion claim into verified completion before evidence-aware review", async () => {
    const echo = await principal("S6-JSON-Echo");
    const payload = createSprint6SyntheticEnvelope(profile("S6-JSON-Echo"), { documentId: "S6-ECHO-COMPLETE-001", completionState: "completed_claimed" });
    payload.workItems[0]!.evidenceRefs[0]!.role = "completion";
    await submitPartnerEnvelope(db, echo, payload, { channel: "json", idempotencyKey: "p08-completion-key" });
    const assertion = (await db.select().from(partnerAssertions).where(eq(partnerAssertions.completionState, "completed_claimed")).orderBy(partnerAssertions.id))[0];
    if (!assertion) throw new Error("Expected completion assertion");
    expect(assertion.completionState).toBe("completed_claimed");
    const reviewed = await reviewPartnerAssertion(db, { assertionId: assertion.id, decision: "accepted" }, actor);
    expect(reviewed.completionState).toBe("completed_verified");
  });

  it("P10 rate-limits requests before processing and writes a redacted quota audit", async () => {
    const foxtrot = await principal("S6-API-Foxtrot");
    for (let index = 1; index <= 4; index += 1) {
      const payload = createSprint6SyntheticEnvelope(profile("S6-API-Foxtrot"), { documentId: `S6-FOX-QUOTA-${index}` });
      await submitPartnerEnvelope(db, foxtrot, payload, { channel: "api_json", idempotencyKey: `p10-quota-${index}` });
    }
    const limited = createSprint6SyntheticEnvelope(profile("S6-API-Foxtrot"), { documentId: "S6-FOX-QUOTA-5" });
    await expect(submitPartnerEnvelope(db, foxtrot, limited, { channel: "api_json", idempotencyKey: "p10-quota-5" })).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    const audit = await db.select().from(partnerAuditEvents).where(and(eq(partnerAuditEvents.action, "partner.quota_rejected"), eq(partnerAuditEvents.credentialId, foxtrot.credentialId)));
    expect(audit.length).toBeGreaterThan(0);
  }, 30_000);

  it("P11 revokes an API credential immediately and rejects the former secret", async () => {
    const foxtrot = await principal("S6-API-Foxtrot");
    await revokeSyntheticPartnerCredential(db, foxtrot.credentialId, actor);
    await expect(authenticateSyntheticPartner(db, `PartnerKey ${foxtrot.keyId}.${foxtrotSecret}`)).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("P12 rejects unknown fields and preserves all active-table baselines", async () => {
    const echo = await principal("S6-JSON-Echo");
    const payload = { ...createSprint6SyntheticEnvelope(profile("S6-JSON-Echo"), { documentId: "S6-ECHO-FORBIDDEN-001" }), propertyId: 123 };
    await expect(submitPartnerEnvelope(db, echo, payload, { channel: "json", idempotencyKey: "p10-forbidden-key" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await activeCounts()).toEqual(baseline);
  });

  it("P13 returns one durable receipt when the same idempotency key races concurrently", async () => {
    const echo = await principal("S6-JSON-Echo");
    const payload = createSprint6SyntheticEnvelope(profile("S6-JSON-Echo"), { documentId: "S6-ECHO-RACE-001" });
    const [first, second] = await Promise.all([
      submitPartnerEnvelope(db, echo, payload, { channel: "json", idempotencyKey: "p13-race-key" }),
      submitPartnerEnvelope(db, echo, payload, { channel: "json", idempotencyKey: "p13-race-key" }),
    ]);
    expect(first.receiptKey).toBe(second.receiptKey);
    expect(first.replayed || second.replayed).toBe(true);
    const rows = await db.select().from(partnerSubmissions).where(and(
      eq(partnerSubmissions.tenantKey, echo.tenantKey),
      eq(partnerSubmissions.partnerOrganizationId, echo.partnerOrganizationId),
    ));
    expect(rows.filter((row) => row.idempotencyHash === rows.find((candidate) => candidate.receiptKey === first.receiptKey)?.idempotencyHash)).toHaveLength(1);
  });

  it("P14 resets only Sprint 6 synthetic data in FK-safe order", async () => {
    const result = await resetSprint6PartnerData(db, actor);
    expect(result).toMatchObject({ reset: true, activePropertyChanged: false });
    expect((await db.select().from(partnerSubmissions).where(eq(partnerSubmissions.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH)))).toHaveLength(0);
    expect(await activeCounts()).toEqual(baseline);
  });

  it("MP5 validates five fully synthetic CSV dossiers with replay, review, rejection and active-table isolation", async () => {
    const miniPilotActor = { label: "vv_2026_007_minipilot5_csv_runner" };
    const headers = [
      "sourceSystem", "sourceAccountId", "documentId", "documentVersion", "documentType", "sourceLineId",
      "componentCode", "componentLabel", "scope", "offerState", "acceptanceState", "completionState",
      "reliabilityScore", "reliabilityBasis", "objectRefScheme", "objectRefValue", "street", "houseNumber",
      "postalCode", "city", "countryCode", "evidenceId", "evidenceVersion", "evidenceRole", "evidenceSha256", "evidenceMimeType",
    ] as const;
    const csvEscape = (value: string) => /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
    const csvDossier = (input: {
      documentId: string;
      component: string;
      missingWorkAddress?: boolean;
      reliabilityScore?: string;
    }) => {
      const values = {
        sourceSystem: "mini_pilot_synthetic_csv",
        sourceAccountId: "MINIPILOT5-SYNTHETIC-ACCOUNT",
        documentId: input.documentId,
        documentVersion: "1",
        documentType: "offer",
        sourceLineId: "1",
        componentCode: input.component.toLowerCase().replaceAll("_", "."),
        componentLabel: input.component,
        scope: `Synthetische validatieregel voor ${input.documentId}, zonder persoonsgegevens`,
        offerState: "offered",
        acceptanceState: "unknown",
        completionState: "not_completed",
        reliabilityScore: input.reliabilityScore ?? "70",
        reliabilityBasis: "mini_pilot_synthetic_csv",
        objectRefScheme: "synthetic_validation_object",
        objectRefValue: `MP5-OBJECT-${input.documentId}`,
        street: input.missingWorkAddress ? "" : "Synthetische Validatiezone",
        houseNumber: input.missingWorkAddress ? "" : "0",
        postalCode: input.missingWorkAddress ? "" : "0000AA",
        city: input.missingWorkAddress ? "" : "Synthetica",
        countryCode: "NL",
        evidenceId: `MP5-EVIDENCE-${input.documentId}`,
        evidenceVersion: "1",
        evidenceRole: "offer",
        evidenceSha256: "c".repeat(64),
        evidenceMimeType: "application/pdf",
      } satisfies Record<(typeof headers)[number], string>;
      return [headers.join(","), headers.map((header) => csvEscape(values[header])).join(",")].join("\n");
    };

    await resetSprint6PartnerData(db, miniPilotActor);
    const activeBaseline = await activeCounts();
    await seedSprint6SyntheticPartners(db);
    const delta = await principal("S6-CSV-Delta");
    const auditBaselineId = Math.max(0, ...(await db.select({ id: partnerAuditEvents.id }).from(partnerAuditEvents)
      .where(eq(partnerAuditEvents.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH))).map((audit) => audit.id));

    const dossier001 = csvDossier({ documentId: "MP5-CSV-001", component: "SYNTHETISCH_DAK" });
    const dossier002 = csvDossier({ documentId: "MP5-CSV-002", component: "SYNTHETISCHE_GEVEL" });
    const dossier003 = csvDossier({ documentId: "MP5-CSV-003", component: "SYNTHETISCHE_VLOER", missingWorkAddress: true });
    const dossier004 = dossier001;
    const dossier005 = csvDossier({ documentId: "MP5-CSV-005", component: "SYNTHETISCHE_INSTALLATIE", reliabilityScore: "niet-numeriek" });

    const result001 = await submitPartnerEnvelope(db, delta, parsePartnerCsvToEnvelope(dossier001, delta), { channel: "csv", idempotencyKey: "mp5-dossier-001" });
    const result002 = await submitPartnerEnvelope(db, delta, parsePartnerCsvToEnvelope(dossier002, delta), { channel: "csv", idempotencyKey: "mp5-dossier-002" });
    const result003 = await submitPartnerEnvelope(db, delta, parsePartnerCsvToEnvelope(dossier003, delta), { channel: "csv", idempotencyKey: "mp5-dossier-003" });
    const result004 = await submitPartnerEnvelope(db, delta, parsePartnerCsvToEnvelope(dossier004, delta), { channel: "csv", idempotencyKey: "mp5-dossier-004" });
    await expect(Promise.resolve().then(() => parsePartnerCsvToEnvelope(dossier005, delta))).rejects.toMatchObject({ code: "BAD_REQUEST" });

    expect(result001).toMatchObject({ status: "accepted_for_review", replayed: false, activePropertyChanged: false, exceptions: [] });
    expect(result002).toMatchObject({ status: "accepted_for_review", replayed: false, activePropertyChanged: false, exceptions: [] });
    expect(result003).toMatchObject({ status: "review_required", replayed: false, activePropertyChanged: false, exceptions: ["MISSING_WORK_ADDRESS"] });
    expect(result004).toMatchObject({ status: "duplicate", replayed: false, activePropertyChanged: false, exceptions: ["SOURCE_DOCUMENT_DUPLICATE"] });

    const replay001 = await submitPartnerEnvelope(db, delta, parsePartnerCsvToEnvelope(dossier001, delta), { channel: "csv", idempotencyKey: "mp5-dossier-001" });
    const replay002 = await submitPartnerEnvelope(db, delta, parsePartnerCsvToEnvelope(dossier002, delta), { channel: "csv", idempotencyKey: "mp5-dossier-002" });
    const replay003 = await submitPartnerEnvelope(db, delta, parsePartnerCsvToEnvelope(dossier003, delta), { channel: "csv", idempotencyKey: "mp5-dossier-003" });
    const replay004 = await submitPartnerEnvelope(db, delta, parsePartnerCsvToEnvelope(dossier004, delta), { channel: "csv", idempotencyKey: "mp5-dossier-004" });
    expect([replay001, replay002, replay003, replay004]).toEqual(expect.arrayContaining([
      expect.objectContaining({ replayed: true, receiptKey: result001.receiptKey }),
      expect.objectContaining({ replayed: true, receiptKey: result002.receiptKey }),
      expect.objectContaining({ replayed: true, receiptKey: result003.receiptKey }),
      expect.objectContaining({ replayed: true, receiptKey: result004.receiptKey }),
    ]));

    const submissions = await db.select().from(partnerSubmissions).where(eq(partnerSubmissions.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH));
    const imports = await db.select().from(sourceImports).where(eq(sourceImports.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH));
    const drafts = await db.select().from(passportDrafts).where(eq(passportDrafts.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH));
    const sourceDocuments = await db.select().from(partnerSourceDocuments).where(eq(partnerSourceDocuments.tenantKey, delta.tenantKey));
    const exceptions = await db.select().from(partnerIntakeExceptions);
    const audits = (await db.select().from(partnerAuditEvents).where(eq(partnerAuditEvents.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH)))
      .filter((audit) => audit.id > auditBaselineId);

    expect(submissions).toHaveLength(4);
    expect(imports).toHaveLength(3);
    expect(drafts).toHaveLength(3);
    expect(sourceDocuments).toHaveLength(3);
    expect(sourceDocuments.map((row) => row.sourceSystem).every((sourceSystem) => sourceSystem === "mini_pilot_synthetic_csv")).toBe(true);
    expect(drafts).toEqual(expect.arrayContaining([
      expect.objectContaining({ status: "draft_inactive", privacyStatus: "inactief", customerLinkStatus: "none", candidatePropertyId: null }),
      expect.objectContaining({ status: "review_nodig", privacyStatus: "inactief", customerLinkStatus: "none", candidatePropertyId: null }),
    ]));
    expect(exceptions.map((exception) => exception.code).sort()).toEqual(["MISSING_WORK_ADDRESS", "SOURCE_DOCUMENT_DUPLICATE"]);
    expect(audits.filter((audit) => audit.action === "partner.submission_enqueued")).toHaveLength(3);
    expect(audits.filter((audit) => audit.action === "partner.submission_processed")).toHaveLength(3);
    expect(audits.filter((audit) => audit.action === "partner.source_duplicate")).toHaveLength(1);
    expect(await activeCounts()).toEqual(activeBaseline);

    await resetSprint6PartnerData(db, miniPilotActor);
    expect((await db.select().from(partnerSubmissions).where(eq(partnerSubmissions.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH)))).toHaveLength(0);
    expect((await db.select().from(sourceImports).where(eq(sourceImports.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH)))).toHaveLength(0);
    expect((await db.select().from(passportDrafts).where(eq(passportDrafts.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH)))).toHaveLength(0);
    expect(await activeCounts()).toEqual(activeBaseline);
  });

  it("MP5 import readiness records five synthetic shadow plans with semantic separation, replay safety and active-record metadata isolation", async () => {
    const readinessActor = { label: "vv_2026_007_import_readiness_runner" };
    const activeBaseline = await activeCounts();
    const activeSnapshot = await activeMetadataSnapshot();
    await resetSprint6PartnerData(db, readinessActor);
    await seedSprint6SyntheticPartners(db);
    const delta = await principal("S6-CSV-Delta");
    const headers = [
      "sourceSystem", "sourceAccountId", "documentId", "documentVersion", "documentType", "sourceLineId",
      "componentCode", "componentLabel", "scope", "offerState", "acceptanceState", "completionState",
      "reliabilityScore", "reliabilityBasis", "objectRefScheme", "objectRefValue", "street", "houseNumber",
      "postalCode", "city", "countryCode", "evidenceId", "evidenceVersion", "evidenceRole", "evidenceSha256", "evidenceMimeType",
    ] as const;
    const csvEscape = (value: string) => /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
    const csvDossier = (input: {
      documentId: string;
      documentType: "offer" | "invoice" | "completion_report";
      evidenceRole: "offer" | "invoice" | "completion";
      completionState: "not_completed" | "completed_claimed";
      missingWorkAddress?: boolean;
      reliabilityScore?: string;
    }) => {
      const values = {
        sourceSystem: "mini_pilot5_shadow_csv",
        sourceAccountId: "MP5-SHADOW-SYNTHETIC-ACCOUNT",
        documentId: input.documentId,
        documentVersion: "1",
        documentType: input.documentType,
        sourceLineId: "1",
        componentCode: "synthetic.maintenance",
        componentLabel: "SYNTHETISCH_ONDERHOUD",
        scope: `Synthetische importreadiness-regel voor ${input.documentId}`,
        offerState: input.documentType === "offer" ? "offered" : "not_offered",
        acceptanceState: "unknown",
        completionState: input.completionState,
        reliabilityScore: input.reliabilityScore ?? "72",
        reliabilityBasis: "mini_pilot5_shadow_csv",
        objectRefScheme: "synthetic_shadow_object",
        objectRefValue: `MP5-SHADOW-${input.documentId}`,
        street: input.missingWorkAddress ? "" : "Synthetische Schaduwzone",
        houseNumber: input.missingWorkAddress ? "" : "0",
        postalCode: input.missingWorkAddress ? "" : "0000AA",
        city: input.missingWorkAddress ? "" : "Synthetica",
        countryCode: "NL",
        evidenceId: `MP5-SHADOW-EVIDENCE-${input.documentId}`,
        evidenceVersion: "1",
        evidenceRole: input.evidenceRole,
        evidenceSha256: "d".repeat(64),
        evidenceMimeType: "application/pdf",
      } satisfies Record<(typeof headers)[number], string>;
      return [headers.join(","), headers.map((header) => csvEscape(values[header])).join(",")].join("\n");
    };

    const dossier001 = csvDossier({ documentId: "MP5-SHADOW-001", documentType: "offer", evidenceRole: "offer", completionState: "not_completed" });
    const dossier002 = csvDossier({ documentId: "MP5-SHADOW-002", documentType: "invoice", evidenceRole: "invoice", completionState: "not_completed" });
    const dossier003 = csvDossier({ documentId: "MP5-SHADOW-003", documentType: "completion_report", evidenceRole: "completion", completionState: "completed_claimed", missingWorkAddress: true });
    const dossier004 = dossier001;
    const dossier005 = csvDossier({ documentId: "MP5-SHADOW-005", documentType: "offer", evidenceRole: "offer", completionState: "not_completed", reliabilityScore: "ongeldig" });

    const result001 = await submitPartnerEnvelope(db, delta, parsePartnerCsvToEnvelope(dossier001, delta), { channel: "csv", idempotencyKey: "mp5-shadow-001" });
    const result002 = await submitPartnerEnvelope(db, delta, parsePartnerCsvToEnvelope(dossier002, delta), { channel: "csv", idempotencyKey: "mp5-shadow-002" });
    const result003 = await submitPartnerEnvelope(db, delta, parsePartnerCsvToEnvelope(dossier003, delta), { channel: "csv", idempotencyKey: "mp5-shadow-003" });
    const result004 = await submitPartnerEnvelope(db, delta, parsePartnerCsvToEnvelope(dossier004, delta), { channel: "csv", idempotencyKey: "mp5-shadow-004" });
    await expect(Promise.resolve().then(() => parsePartnerCsvToEnvelope(dossier005, delta))).rejects.toMatchObject({ code: "BAD_REQUEST" });

    expect([result001.status, result002.status, result003.status, result004.status]).toEqual([
      "accepted_for_review", "accepted_for_review", "review_required", "duplicate",
    ]);
    const drafts = await db.select().from(passportDrafts).where(eq(passportDrafts.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH)).orderBy(asc(passportDrafts.id));
    expect(drafts).toHaveLength(3);
    const draftByDocument = new Map(drafts.map((draft) => [draft.sourceSummary.match(/MP5-SHADOW-00[1-3]/)?.[0], draft.id]));

    await expect(recordSyntheticImportPlan(db, {
      caseKey: "005",
      draftId: null,
      sourceKind: "offer",
      testFaultAfterPlanWrite: true,
    }, readinessActor)).rejects.toThrow("SYNTHETIC_IMPORT_PLAN_TEST_ROLLBACK");
    expect((await db.select().from(syntheticImportPlans).where(eq(syntheticImportPlans.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH)))).toHaveLength(0);

    const plans = await Promise.all([
      recordSyntheticImportPlan(db, { caseKey: "001", draftId: draftByDocument.get("MP5-SHADOW-001") ?? null, sourceKind: "offer" }, readinessActor),
      recordSyntheticImportPlan(db, { caseKey: "002", draftId: draftByDocument.get("MP5-SHADOW-002") ?? null, sourceKind: "invoice" }, readinessActor),
      recordSyntheticImportPlan(db, { caseKey: "003", draftId: draftByDocument.get("MP5-SHADOW-003") ?? null, sourceKind: "completion_report" }, readinessActor),
      recordSyntheticImportPlan(db, { caseKey: "004", draftId: null, sourceKind: "offer" }, readinessActor),
      recordSyntheticImportPlan(db, { caseKey: "005", draftId: null, sourceKind: "offer" }, readinessActor),
    ]);
    expect(plans.map((plan) => plan.disposition)).toEqual([
      "ready_for_human_review", "ready_for_human_review", "review_required", "duplicate", "rejected",
    ]);
    expect(plans.every((plan) => plan.activeWriteAttempts === 0)).toBe(true);

    const replay = await recordSyntheticImportPlan(db, { caseKey: "001", draftId: draftByDocument.get("MP5-SHADOW-001") ?? null, sourceKind: "offer" }, readinessActor);
    expect(replay).toMatchObject({ replayed: true, disposition: "ready_for_human_review", activeWriteAttempts: 0 });
    const savedPlans = await db.select().from(syntheticImportPlans).where(eq(syntheticImportPlans.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH)).orderBy(asc(syntheticImportPlans.caseKey));
    expect(savedPlans).toHaveLength(5);
    expect(savedPlans.map((plan) => ({ caseKey: plan.caseKey, sourceKind: plan.sourceKind, workStatus: plan.workStatus, disposition: plan.disposition, activeWriteAttempts: plan.activeWriteAttempts }))).toEqual([
      { caseKey: "001", sourceKind: "offer", workStatus: "offered", disposition: "ready_for_human_review", activeWriteAttempts: 0 },
      { caseKey: "002", sourceKind: "invoice", workStatus: "invoiced", disposition: "ready_for_human_review", activeWriteAttempts: 0 },
      { caseKey: "003", sourceKind: "completion_report", workStatus: "completed_claimed", disposition: "review_required", activeWriteAttempts: 0 },
      { caseKey: "004", sourceKind: "offer", workStatus: "unknown", disposition: "duplicate", activeWriteAttempts: 0 },
      { caseKey: "005", sourceKind: "offer", workStatus: "unknown", disposition: "rejected", activeWriteAttempts: 0 },
    ]);
    expect(savedPlans.every((plan) => plan.customerAlias.startsWith("mp5-customer-") && plan.userAlias.startsWith("mp5-user-") && plan.propertyAlias.startsWith("mp5-property-") && plan.membershipAlias.startsWith("mp5-membership-"))).toBe(true);

    const sourceDocuments = await db.select().from(partnerSourceDocuments).where(eq(partnerSourceDocuments.tenantKey, delta.tenantKey));
    expect(sourceDocuments.map((document) => document.documentType).sort()).toEqual(["completion_report", "invoice", "offer"]);
    const assertions = await db.select().from(partnerAssertions).orderBy(asc(partnerAssertions.id));
    expect(assertions.some((assertion) => assertion.completionState === "completed_verified")).toBe(false);
    expect(await activeCounts()).toEqual(activeBaseline);
    expect(await activeMetadataSnapshot()).toEqual(activeSnapshot);

    await resetSprint6PartnerData(db, readinessActor);
    expect((await db.select().from(syntheticImportPlans).where(eq(syntheticImportPlans.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH)))).toHaveLength(0);
    expect(await activeCounts()).toEqual(activeBaseline);
    expect(await activeMetadataSnapshot()).toEqual(activeSnapshot);
  });
});
