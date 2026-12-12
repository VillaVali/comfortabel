import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { and, asc, eq, inArray, isNull, lte, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { getDb } from "./db";
import {
  evidenceRecords,
  observationProposals,
  partnerApiCredentials,
  partnerAssertions,
  partnerAuditEvents,
  partnerEvidenceLinks,
  partnerIntakeExceptions,
  partnerIntakeJobs,
  partnerObjectReferences,
  partnerOrganizations,
  partnerSourceDocuments,
  partnerSubmissions,
  passportDrafts,
  sourceImports,
  syntheticImportPlans,
} from "../drizzle/schema";
import {
  PARTNER_ALLOWED_FIELDS,
  PARTNER_CONTRACT_VERSION,
  PARTNER_FORBIDDEN_FIELDS,
  PARTNER_MAX_CSV_ROWS,
  PARTNER_MAX_FIELD_LENGTH,
  PARTNER_PURPOSE,
  SPRINT6_PARTNER_PROFILES,
  SPRINT6_SYNTHETIC_TEST_BATCH,
  canonicalJson,
  syntheticPartnerRetentionUntil,
  type PartnerChannel,
  type PartnerEvidenceRole,
  type PartnerIntakeEnvelope,
  type PartnerScope,
} from "../shared/invoercentrum";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export type PartnerPrincipal = {
  credentialId: number;
  tenantKey: string;
  partnerOrganizationId: number;
  organizationId: string;
  scopes: PartnerScope[];
  keyId: string;
};

export type PartnerActor = { userId?: number; label: string; ipAddress?: string | null };

function sprint6SecretEnvironmentKey(organizationId: string) {
  return `INVOERCENTRUM_SPRINT6_TEST_SECRET_${organizationId.replace(/[^A-Za-z0-9]/g, "_").toUpperCase()}`;
}

function provisionSprint6Secret(organizationId: string) {
  // Test secrets are injected by the environment when a REST smoke test needs one.
  // In every other case the seed uses a non-exported, cryptographically random runtime value.
  const injected = process.env[sprint6SecretEnvironmentKey(organizationId)];
  if (injected && injected.length >= 32) return injected;
  return randomBytes(32).toString("base64url");
}

const envelopeSchema = z.object({
  contractVersion: z.literal(PARTNER_CONTRACT_VERSION),
  tenantId: z.string().trim().min(3).max(120),
  partnerOrganizationId: z.string().trim().min(3).max(120),
  submissionId: z.string().trim().min(3).max(160),
  purpose: z.literal(PARTNER_PURPOSE),
  allowedFields: z.array(z.enum(PARTNER_ALLOWED_FIELDS)).min(1).max(PARTNER_ALLOWED_FIELDS.length),
  retention: z.object({
    class: z.literal("partner_concept_standard"),
    requestedUntil: z.string().datetime({ offset: true }),
  }).strict(),
  source: z.object({
    system: z.string().trim().min(2).max(120),
    accountId: z.string().trim().min(2).max(160),
    documentId: z.string().trim().min(2).max(160),
    documentVersion: z.string().trim().min(1).max(80),
    documentType: z.enum(["offer", "invoice", "acceptance", "completion_report", "inspection_report", "other"]),
    issuedAt: z.string().datetime({ offset: true }),
    dataAt: z.string().date().optional(),
  }).strict(),
  object: z.object({
    objectRef: z.object({ scheme: z.string().trim().min(2).max(80), value: z.string().trim().min(2).max(200) }).strict(),
    workAddress: z.object({
      street: z.string().trim().min(1).max(200),
      houseNumber: z.string().trim().min(1).max(20),
      addition: z.string().trim().max(20).optional(),
      postalCode: z.string().trim().min(6).max(10),
      city: z.string().trim().min(1).max(100),
      countryCode: z.literal("NL"),
    }).strict().optional(),
  }).strict(),
  workItems: z.array(z.object({
    sourceLineId: z.string().trim().min(1).max(120),
    component: z.object({ code: z.string().trim().min(1).max(120), label: z.string().trim().min(1).max(200) }).strict(),
    scope: z.string().trim().min(1).max(4_000),
    offerState: z.enum(["offered", "not_offered", "unknown"]),
    acceptanceState: z.enum(["accepted", "not_accepted", "unknown"]),
    completionState: z.enum(["not_completed", "completed_claimed", "completed_verified", "unknown", "disputed"]),
    reliability: z.object({ score: z.number().int().min(0).max(100), basis: z.string().trim().min(2).max(200) }).strict(),
    evidenceRefs: z.array(z.object({
      evidenceId: z.string().trim().min(1).max(160),
      evidenceVersion: z.string().trim().min(1).max(80),
      role: z.enum(["offer", "invoice", "acceptance", "completion", "supporting"]),
      sha256: z.string().regex(/^[a-f0-9]{64}$/i),
      mimeType: z.enum(["application/pdf", "image/jpeg", "image/png", "image/webp"]),
    }).strict()).max(20),
  }).strict()).min(1).max(PARTNER_MAX_CSV_ROWS),
}).strict();

export type PartnerEnvelope = z.infer<typeof envelopeSchema>;

function sha256(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

function scryptHash(secret: string, salt = randomBytes(16).toString("hex")): string {
  return `${salt}:${scryptSync(secret, salt, 32).toString("hex")}`;
}

function verifyScrypt(secret: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, "hex");
  const actual = scryptSync(secret, salt, 32);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function parseJsonArray<T>(value: string): T[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed as T[] : [];
  } catch {
    return [];
  }
}

function error(code: "BAD_REQUEST" | "UNAUTHORIZED" | "FORBIDDEN" | "CONFLICT" | "NOT_FOUND" | "TOO_MANY_REQUESTS" | "INTERNAL_SERVER_ERROR", message: string): never {
  throw new TRPCError({ code, message });
}

function safeDate(value: string): Date {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) error("BAD_REQUEST", "Ongeldige datum in partnercontract.");
  return parsed;
}

function hasScope(principal: PartnerPrincipal, scope: PartnerScope) {
  if (!principal.scopes.includes(scope)) error("FORBIDDEN", "Deze partnercredential heeft geen toestemming voor deze actie.");
}

function channelScope(channel: PartnerChannel): PartnerScope {
  if (channel === "csv") return "submit:csv";
  if (channel === "json") return "submit:json";
  return "submit:api";
}

async function partnerAudit(database: Pick<Db, "insert">, input: {
  principal?: PartnerPrincipal;
  tenantKey: string;
  action: string;
  submissionId?: number;
  correlationId?: string;
  payloadHash?: string;
  metadata: Record<string, unknown>;
}) {
  // Audit write remains in the surrounding transaction. Failure therefore rolls back intake.
  await database.insert(partnerAuditEvents).values({
    testBatchKey: SPRINT6_SYNTHETIC_TEST_BATCH,
    tenantKey: input.tenantKey,
    partnerOrganizationId: input.principal?.partnerOrganizationId ?? null,
    credentialId: input.principal?.credentialId ?? null,
    submissionId: input.submissionId ?? null,
    action: input.action,
    correlationId: input.correlationId ?? null,
    payloadHash: input.payloadHash ?? null,
    redactedMetadata: JSON.stringify(input.metadata),
  });
}

function validateEnvelope(raw: unknown): PartnerEnvelope {
  const parsed = envelopeSchema.safeParse(raw);
  if (!parsed.success) error("BAD_REQUEST", "Partnercontract v1 is ongeldig of bevat niet-toegestane velden.");
  const envelope = parsed.data;
  const allowed = new Set(envelope.allowedFields);
  if (allowed.size !== PARTNER_ALLOWED_FIELDS.length || PARTNER_ALLOWED_FIELDS.some((field) => !allowed.has(field))) {
    error("FORBIDDEN", "Het contract mag de serverpolicy voor velden niet beperken of uitbreiden.");
  }
  const sourceText = canonicalJson(envelope);
  if (PARTNER_FORBIDDEN_FIELDS.some((field) => Object.prototype.hasOwnProperty.call(envelope as object, field) || sourceText.includes(`\"${field}\"`))) {
    error("FORBIDDEN", "Het partnercontract bevat een niet-toegestaan persoonsgegevens- of eigenaarsveld.");
  }
  const uniqueLines = new Set(envelope.workItems.map((item) => item.sourceLineId));
  if (uniqueLines.size !== envelope.workItems.length) error("BAD_REQUEST", "Iedere partnerwerkregel moet een unieke bronregel hebben.");
  for (const item of envelope.workItems) {
    if (item.completionState === "completed_verified") {
      error("FORBIDDEN", "Een partner kan voltooiing niet zelf verifiëren; menselijke review is vereist.");
    }
    if (item.completionState === "completed_claimed" && !item.evidenceRefs.some((evidence) => evidence.role === "completion")) {
      error("BAD_REQUEST", "Een completion claim vereist completion-bewijsmetadata.");
    }
  }
  return envelope;
}

function retentionUntil(envelope: PartnerEnvelope, maxDays: number): Date {
  const requested = safeDate(envelope.retention.requestedUntil);
  const latest = new Date(Date.now() + maxDays * 86_400_000);
  if (requested.getTime() <= Date.now() || requested.getTime() > latest.getTime()) {
    error("FORBIDDEN", "De aangevraagde bewaartermijn valt buiten de partnerpolicy.");
  }
  return requested;
}

export async function seedSprint6SyntheticPartners(database: Db) {
  const result: Array<{ organizationId: string; tenantKey: string; keyId: string }> = [];
  for (const profile of SPRINT6_PARTNER_PROFILES) {
    const existing = (await database.select().from(partnerOrganizations).where(and(
      eq(partnerOrganizations.tenantKey, profile.tenantId),
      eq(partnerOrganizations.organizationId, profile.organizationId),
    )).limit(1))[0];
    const organizationId = existing?.id ?? Number((await database.insert(partnerOrganizations).values({
      testBatchKey: SPRINT6_SYNTHETIC_TEST_BATCH,
      tenantKey: profile.tenantId,
      organizationId: profile.organizationId,
      displayName: profile.displayName,
      status: "active",
      allowedChannels: JSON.stringify(profile.channels),
      allowedPurposes: JSON.stringify([PARTNER_PURPOSE]),
      retentionMaxDays: 30,
    }))[0].insertId);
    const keyId = `s6-${profile.organizationId.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
    const credential = (await database.select().from(partnerApiCredentials).where(eq(partnerApiCredentials.keyId, keyId)).limit(1))[0];
    if (!credential) {
      await database.insert(partnerApiCredentials).values({
        testBatchKey: SPRINT6_SYNTHETIC_TEST_BATCH,
        partnerOrganizationId: organizationId,
        tenantKey: profile.tenantId,
        keyId,
        secretHash: scryptHash(provisionSprint6Secret(profile.organizationId)),
        scopes: JSON.stringify(profile.scopes),
        requestLimitPerMinute: profile.requestLimitPerMinute,
        rowLimitPerDay: profile.rowLimitPerDay,
      });
    }
    result.push({ organizationId: profile.organizationId, tenantKey: profile.tenantId, keyId });
  }
  return result;
}

export async function authenticateSyntheticPartner(database: Db, authorization: string | undefined): Promise<PartnerPrincipal> {
  const match = authorization?.match(/^PartnerKey\s+([A-Za-z0-9-]{3,80})\.([A-Za-z0-9_-]{12,255})$/);
  if (!match) error("UNAUTHORIZED", "Partnercredential is ongeldig.");
  const [, keyId, secret] = match;
  const credential = (await database.select({ credential: partnerApiCredentials, organization: partnerOrganizations }).from(partnerApiCredentials)
    .innerJoin(partnerOrganizations, eq(partnerApiCredentials.partnerOrganizationId, partnerOrganizations.id))
    .where(and(
      eq(partnerApiCredentials.keyId, keyId),
      eq(partnerApiCredentials.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH),
      eq(partnerOrganizations.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH),
      eq(partnerApiCredentials.tenantKey, partnerOrganizations.tenantKey),
    )).limit(1))[0];
  if (!credential || credential.organization.status !== "active" || credential.credential.revokedAt || (credential.credential.expiresAt && credential.credential.expiresAt <= new Date()) || !verifyScrypt(secret, credential.credential.secretHash)) {
    error("UNAUTHORIZED", "Partnercredential is ongeldig.");
  }
  return {
    credentialId: credential.credential.id,
    tenantKey: credential.credential.tenantKey,
    partnerOrganizationId: credential.organization.id,
    organizationId: credential.organization.organizationId,
    scopes: parseJsonArray<PartnerScope>(credential.credential.scopes),
    keyId: credential.credential.keyId,
  };
}

/** Internal admin-simulation helper. It never returns a secret and is not exposed by REST. */
export async function syntheticPartnerPrincipal(database: Db, organizationId: string): Promise<PartnerPrincipal> {
  const credential = (await database.select({ credential: partnerApiCredentials, organization: partnerOrganizations }).from(partnerApiCredentials)
    .innerJoin(partnerOrganizations, eq(partnerApiCredentials.partnerOrganizationId, partnerOrganizations.id))
    .where(and(
      eq(partnerOrganizations.organizationId, organizationId),
      eq(partnerOrganizations.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH),
      eq(partnerApiCredentials.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH),
      eq(partnerApiCredentials.tenantKey, partnerOrganizations.tenantKey),
      isNull(partnerApiCredentials.revokedAt),
    )).limit(1))[0];
  if (!credential) error("NOT_FOUND", "Synthetische partnercredential niet beschikbaar.");
  return {
    credentialId: credential.credential.id,
    tenantKey: credential.credential.tenantKey,
    partnerOrganizationId: credential.organization.id,
    organizationId: credential.organization.organizationId,
    scopes: parseJsonArray<PartnerScope>(credential.credential.scopes),
    keyId: credential.credential.keyId,
  };
}

async function reservePartnerQuota(database: Db, principal: PartnerPrincipal, rows: number) {
  const now = new Date();
  let rejected = false;
  await database.transaction(async (tx) => {
    const current = (await tx.select().from(partnerApiCredentials).where(and(
      eq(partnerApiCredentials.id, principal.credentialId),
      eq(partnerApiCredentials.tenantKey, principal.tenantKey),
      isNull(partnerApiCredentials.revokedAt),
    )).limit(1))[0];
    if (!current) error("UNAUTHORIZED", "Partnercredential is ongeldig.");
    const minuteStart = current.windowStartedAt && now.getTime() - current.windowStartedAt.getTime() < 60_000 ? current.windowStartedAt : now;
    const requests = minuteStart === current.windowStartedAt ? current.requestCount : 0;
    const dayStart = current.dayStartedAt && now.getTime() - current.dayStartedAt.getTime() < 86_400_000 ? current.dayStartedAt : now;
    const rowCount = dayStart === current.dayStartedAt ? current.rowCount : 0;
    if (requests + 1 > current.requestLimitPerMinute || rowCount + rows > current.rowLimitPerDay) {
      rejected = true;
      return;
    }
    const updated = await tx.update(partnerApiCredentials).set({
      windowStartedAt: minuteStart,
      requestCount: requests + 1,
      dayStartedAt: dayStart,
      rowCount: rowCount + rows,
      lastUsedAt: now,
    }).where(and(
      eq(partnerApiCredentials.id, current.id),
      eq(partnerApiCredentials.requestCount, current.requestCount),
      eq(partnerApiCredentials.rowCount, current.rowCount),
      isNull(partnerApiCredentials.revokedAt),
    ));
    if (Number(updated[0].affectedRows ?? 0) !== 1) error("TOO_MANY_REQUESTS", "Partnerrequest kon niet veilig worden gereserveerd; probeer opnieuw.");
  });
  if (rejected) {
    await partnerAudit(database, { principal, tenantKey: principal.tenantKey, action: "partner.quota_rejected", metadata: { rows, reason: "quota_exceeded" } });
    error("TOO_MANY_REQUESTS", "Partnerquotum bereikt. Probeer later opnieuw.");
  }
}

export type PartnerSubmissionResult = {
  receiptKey: string;
  status: "accepted_for_review" | "review_required" | "duplicate";
  replayed: boolean;
  activePropertyChanged: false;
  exceptions: string[];
};

type PartnerReservation =
  | { kind: "replay"; existing: typeof partnerSubmissions.$inferSelect }
  | { kind: "quota" }
  | { kind: "terminal"; status: "review_required" | "duplicate"; code: string }
  | { kind: "queued" };

export async function submitPartnerEnvelope(database: Db, principal: PartnerPrincipal, raw: unknown, input: {
  channel: PartnerChannel;
  idempotencyKey: string;
  correlationId?: string;
}): Promise<PartnerSubmissionResult> {
  hasScope(principal, channelScope(input.channel));
  if (!/^[-A-Za-z0-9_]{8,128}$/.test(input.idempotencyKey)) error("BAD_REQUEST", "Idempotency-Key is ongeldig.");
  const envelope = validateEnvelope(raw);
  if (envelope.tenantId !== principal.tenantKey || envelope.partnerOrganizationId !== principal.organizationId) {
    await partnerAudit(database, { principal, tenantKey: principal.tenantKey, action: "partner.tenant_mismatch", correlationId: input.correlationId, metadata: { rejected: true } });
    error("FORBIDDEN", "Tenant- of partneridentiteit past niet bij deze credential.");
  }
  const payloadHash = sha256(canonicalJson(envelope));
  const idempotencyHash = sha256(input.idempotencyKey);
  const organization = (await database.select().from(partnerOrganizations).where(and(
    eq(partnerOrganizations.id, principal.partnerOrganizationId),
    eq(partnerOrganizations.tenantKey, principal.tenantKey),
    eq(partnerOrganizations.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH),
  )).limit(1))[0];
  if (!organization || !parseJsonArray<string>(organization.allowedChannels).includes(input.channel) || !parseJsonArray<string>(organization.allowedPurposes).includes(envelope.purpose)) {
    error("FORBIDDEN", "Dit partnerkanaal of doel is niet toegestaan.");
  }
  const retention = retentionUntil(envelope, organization.retentionMaxDays);
  const receiptKey = `s6r_${randomUUID().replace(/-/g, "")}`;
  const existingDocument = (await database.select().from(partnerSourceDocuments).where(and(
    eq(partnerSourceDocuments.tenantKey, principal.tenantKey),
    eq(partnerSourceDocuments.partnerOrganizationId, principal.partnerOrganizationId),
    eq(partnerSourceDocuments.sourceSystem, envelope.source.system),
    eq(partnerSourceDocuments.sourceAccountId, envelope.source.accountId),
    eq(partnerSourceDocuments.sourceDocumentId, envelope.source.documentId),
    eq(partnerSourceDocuments.sourceDocumentVersion, envelope.source.documentVersion),
  )).limit(1))[0];
  const sourceConflict = existingDocument ? existingDocument.canonicalHash !== payloadHash : false;
  const sourceTerminalStatus = existingDocument ? (sourceConflict ? "review_required" as const : "duplicate" as const) : null;
  const reserve = () => database.transaction(async (tx): Promise<PartnerReservation> => {
    const existing = (await tx.select().from(partnerSubmissions).where(and(
      eq(partnerSubmissions.tenantKey, principal.tenantKey),
      eq(partnerSubmissions.partnerOrganizationId, principal.partnerOrganizationId),
      eq(partnerSubmissions.idempotencyHash, idempotencyHash),
    )).limit(1))[0];
    if (existing) return { kind: "replay" as const, existing };
    const credential = (await tx.select().from(partnerApiCredentials).where(and(
      eq(partnerApiCredentials.id, principal.credentialId),
      eq(partnerApiCredentials.tenantKey, principal.tenantKey),
      eq(partnerApiCredentials.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH),
      isNull(partnerApiCredentials.revokedAt),
    )).limit(1))[0];
    if (!credential) error("UNAUTHORIZED", "Partnercredential is niet langer actief.");
    const now = new Date();
    const minuteStart = credential.windowStartedAt && now.getTime() - credential.windowStartedAt.getTime() < 60_000 ? credential.windowStartedAt : now;
    const requestCount = minuteStart === credential.windowStartedAt ? credential.requestCount : 0;
    const dayStart = credential.dayStartedAt && now.getTime() - credential.dayStartedAt.getTime() < 86_400_000 ? credential.dayStartedAt : now;
    const rowCount = dayStart === credential.dayStartedAt ? credential.rowCount : 0;
    if (requestCount + 1 > credential.requestLimitPerMinute || rowCount + envelope.workItems.length > credential.rowLimitPerDay) return { kind: "quota" as const };
    const quotaUpdate = await tx.update(partnerApiCredentials).set({
      windowStartedAt: minuteStart, requestCount: requestCount + 1, dayStartedAt: dayStart, rowCount: rowCount + envelope.workItems.length, lastUsedAt: now,
    }).where(and(
      eq(partnerApiCredentials.id, credential.id), eq(partnerApiCredentials.requestCount, credential.requestCount), eq(partnerApiCredentials.rowCount, credential.rowCount), isNull(partnerApiCredentials.revokedAt),
    ));
    if (Number(quotaUpdate[0].affectedRows ?? 0) !== 1) error("TOO_MANY_REQUESTS", "Partnerrequest kon niet veilig worden gereserveerd; probeer opnieuw.");
    const inserted = await tx.insert(partnerSubmissions).values({
      testBatchKey: SPRINT6_SYNTHETIC_TEST_BATCH, receiptKey, tenantKey: principal.tenantKey,
      partnerOrganizationId: principal.partnerOrganizationId, credentialId: principal.credentialId,
      contractVersion: envelope.contractVersion, channel: input.channel, idempotencyHash, payloadHash,
      canonicalPayload: canonicalJson(envelope), purpose: envelope.purpose,
      allowedFieldsSnapshot: JSON.stringify(PARTNER_ALLOWED_FIELDS), retentionUntil: retention,
      status: sourceTerminalStatus ?? "queued", sourceDocumentId: envelope.source.documentId, sourceDocumentVersion: envelope.source.documentVersion,
    });
    const submissionId = Number(inserted[0].insertId);
    if (sourceTerminalStatus) {
      const code = sourceConflict ? "SOURCE_VERSION_CONTENT_CONFLICT" : "SOURCE_DOCUMENT_DUPLICATE";
      await tx.insert(partnerIntakeExceptions).values({ submissionId, code, severity: sourceConflict ? "review" : "info", status: sourceConflict ? "open" : "resolved", redactedDetail: sourceConflict ? "Dezelfde synthetische bronversie heeft een afwijkende canonieke hash." : "Exacte synthetische bronversie is al ontvangen." });
      await partnerAudit(tx, { principal, tenantKey: principal.tenantKey, action: sourceConflict ? "partner.source_conflict" : "partner.source_duplicate", submissionId, correlationId: input.correlationId, payloadHash, metadata: { status: sourceTerminalStatus, sourceVersion: envelope.source.documentVersion } });
      return { kind: "terminal" as const, status: sourceTerminalStatus, code };
    }
    await tx.insert(partnerIntakeJobs).values({ submissionId, tenantKey: principal.tenantKey, partnerOrganizationId: principal.partnerOrganizationId, status: "ready" });
    await partnerAudit(tx, { principal, tenantKey: principal.tenantKey, action: "partner.submission_enqueued", submissionId, correlationId: input.correlationId, payloadHash, metadata: { channel: input.channel, sourceVersion: envelope.source.documentVersion, workItems: envelope.workItems.length } });
    return { kind: "queued" as const };
  });
  let reservation: PartnerReservation;
  try {
    reservation = await reserve();
  } catch (caught) {
    // A concurrent request can win the unique idempotency insert after both
    // transactions observed no prior row. The losing transaction rolls back its
    // quota update and returns the retained receipt as a normal replay.
    const raced = (await database.select().from(partnerSubmissions).where(and(
      eq(partnerSubmissions.tenantKey, principal.tenantKey),
      eq(partnerSubmissions.partnerOrganizationId, principal.partnerOrganizationId),
      eq(partnerSubmissions.idempotencyHash, idempotencyHash),
    )).limit(1))[0];
    if (!raced) throw caught;
    reservation = { kind: "replay", existing: raced };
  }
  if (reservation.kind === "replay") {
    if (reservation.existing.payloadHash !== payloadHash) error("CONFLICT", "Idempotency-Key is al gebruikt met andere inhoud.");
    return { receiptKey: reservation.existing.receiptKey, status: reservation.existing.status === "duplicate" ? "duplicate" : reservation.existing.status === "review_required" ? "review_required" : "accepted_for_review", replayed: true, activePropertyChanged: false, exceptions: [] };
  }
  if (reservation.kind === "quota") {
    await partnerAudit(database, { principal, tenantKey: principal.tenantKey, action: "partner.quota_rejected", metadata: { rows: envelope.workItems.length, reason: "quota_exceeded" } });
    error("TOO_MANY_REQUESTS", "Partnerquotum bereikt. Probeer later opnieuw.");
  }
  if (reservation.kind === "terminal") return { receiptKey, status: reservation.status, replayed: false, activePropertyChanged: false, exceptions: [reservation.code] };
  await drainPartnerIntake(database, { tenantKey: principal.tenantKey, limit: 8 });
  const persisted = (await database.select().from(partnerSubmissions).where(eq(partnerSubmissions.receiptKey, receiptKey)).limit(1))[0];
  return { receiptKey, status: persisted?.status === "review_required" ? "review_required" : "accepted_for_review", replayed: false, activePropertyChanged: false, exceptions: persisted?.status === "review_required" ? ["MISSING_WORK_ADDRESS"] : [] };
}

async function processPartnerSubmission(tx: Tx, submissionId: number) {
  const submission = (await tx.select().from(partnerSubmissions).where(eq(partnerSubmissions.id, submissionId)).limit(1))[0];
  if (!submission) error("NOT_FOUND", "Synthetische partnersubmissie niet gevonden.");
  const envelope = JSON.parse(submission.canonicalPayload) as PartnerEnvelope;
  const existingDocument = (await tx.select().from(partnerSourceDocuments).where(and(
    eq(partnerSourceDocuments.tenantKey, submission.tenantKey),
    eq(partnerSourceDocuments.partnerOrganizationId, submission.partnerOrganizationId),
    eq(partnerSourceDocuments.sourceSystem, envelope.source.system),
    eq(partnerSourceDocuments.sourceAccountId, envelope.source.accountId),
    eq(partnerSourceDocuments.sourceDocumentId, envelope.source.documentId),
    eq(partnerSourceDocuments.sourceDocumentVersion, envelope.source.documentVersion),
  )).limit(1))[0];
  if (existingDocument) return { status: "duplicate" as const };
  const address = envelope.object.workAddress;
  const addressComplete = Boolean(address?.street && address.houseNumber && address.postalCode && address.city);
  const sourceImport = await tx.insert(sourceImports).values({
    testBatchKey: SPRINT6_SYNTHETIC_TEST_BATCH,
    sourceSystem: "partner_contract_synthetic",
    sourceAccount: `${submission.tenantKey}:${envelope.partnerOrganizationId}`,
    externalRecordId: envelope.source.documentId,
    sourceVersion: envelope.source.documentVersion,
    sourceLineageKey: sha256(`${submission.tenantKey}:${envelope.partnerOrganizationId}:${envelope.source.documentId}`),
    offerNumber: `partner:${envelope.source.documentId}`,
    acceptanceMethod: "partner_contract_status_explicit",
    acceptedAt: safeDate(envelope.source.issuedAt),
    sourceIntegrityStatus: "synthetic_only",
    worksiteStatus: addressComplete ? "synthetic_verified" : "unbound_review_required",
    status: addressComplete ? "processed_to_draft" : "unbound_review_required",
    payloadHash: submission.payloadHash,
    metadata: JSON.stringify({ contractVersion: submission.contractVersion, syntheticOnly: true, offerState: envelope.workItems.map((item) => item.offerState), acceptanceState: envelope.workItems.map((item) => item.acceptanceState), completionState: envelope.workItems.map((item) => item.completionState) }),
    actorLabel: `partner:${submission.tenantKey}:${envelope.partnerOrganizationId}`,
  });
  const sourceImportId = Number(sourceImport[0].insertId);
  const draft = await tx.insert(passportDrafts).values({
    sourceImportId,
    testBatchKey: SPRINT6_SYNTHETIC_TEST_BATCH,
    draftKey: `s6:${submission.receiptKey}`,
    sourceSummary: `Partnerconcept ${envelope.source.documentId} v${envelope.source.documentVersion}`,
    status: addressComplete ? "draft_inactive" : "review_nodig",
    street: address?.street ?? null,
    houseNumber: address?.houseNumber ?? null,
    addition: address?.addition ?? null,
    postalCode: address?.postalCode ?? null,
    city: address?.city ?? null,
    normalizedAddressKey: null,
    candidatePropertyId: null,
    matchStatus: "unmatched",
    privacyStatus: "inactief",
    customerLinkStatus: "none",
    createdBy: null,
  });
  const draftId = Number(draft[0].insertId);
  const document = await tx.insert(partnerSourceDocuments).values({
    submissionId: submission.id, tenantKey: submission.tenantKey, partnerOrganizationId: submission.partnerOrganizationId,
    sourceSystem: envelope.source.system, sourceAccountId: envelope.source.accountId,
    sourceDocumentId: envelope.source.documentId, sourceDocumentVersion: envelope.source.documentVersion,
    documentType: envelope.source.documentType, issuedAt: safeDate(envelope.source.issuedAt),
    workDate: envelope.source.dataAt ? new Date(`${envelope.source.dataAt}T00:00:00.000Z`) : null,
    canonicalHash: submission.payloadHash,
  });
  const documentId = Number(document[0].insertId);
  const object = await tx.insert(partnerObjectReferences).values({
    submissionId: submission.id, tenantKey: submission.tenantKey, partnerOrganizationId: submission.partnerOrganizationId,
    referenceScheme: envelope.object.objectRef.scheme, referenceValue: envelope.object.objectRef.value,
    street: address?.street ?? null, houseNumber: address?.houseNumber ?? null, addition: address?.addition ?? null,
    postalCode: address?.postalCode ?? null, city: address?.city ?? null, countryCode: address?.countryCode ?? "NL",
    addressCompleteness: addressComplete ? "complete" : address ? "incomplete" : "missing", matchStatus: "unmatched",
  });
  const objectId = Number(object[0].insertId);
  let missingAddress = !addressComplete;
  for (const item of envelope.workItems) {
    const assertion = await tx.insert(partnerAssertions).values({
      submissionId: submission.id, sourceDocumentId: documentId, objectReferenceId: objectId, passportDraftId: draftId, sourceImportId,
      sourceLineId: item.sourceLineId, componentCode: item.component.code, componentLabel: item.component.label, scope: item.scope,
      offerState: item.offerState, acceptanceState: item.acceptanceState, completionState: item.completionState,
      reliabilityScore: item.reliability.score, reliabilityBasis: item.reliability.basis,
      verificationState: "source_verified", reviewStatus: missingAddress ? "needs_more_evidence" : "proposed",
      retentionUntil: submission.retentionUntil,
    });
    const assertionId = Number(assertion[0].insertId);
    let evidenceId: number | null = null;
    for (const evidence of item.evidenceRefs) {
      const checksum = sha256(`${submission.tenantKey}:${envelope.partnerOrganizationId}:${envelope.source.documentId}:${envelope.source.documentVersion}:${item.sourceLineId}:${evidence.evidenceId}:${evidence.evidenceVersion}:${evidence.sha256}`);
      const insertedEvidence = await tx.insert(evidenceRecords).values({
        sourceImportId, testBatchKey: SPRINT6_SYNTHETIC_TEST_BATCH, passportDraftId: draftId,
        evidenceType: "partner_batch", sourceSystem: "partner_contract_synthetic", sourceAccount: envelope.partnerOrganizationId,
        externalRecordId: evidence.evidenceId, sourceVersion: evidence.evidenceVersion,
        mimeType: evidence.mimeType, sizeBytes: null, checksum, checksumAlgorithm: "sha256",
        evidenceLineageKey: sha256(`${documentId}:${item.sourceLineId}:${evidence.evidenceId}`), storageKey: null, storageProvider: null,
        evidenceLocation: `partner://synthetic/${checksum.slice(0, 16)}`,
        metadata: JSON.stringify({ originalSha256: evidence.sha256, syntheticOnly: true, integrity: "metadata_hash_verified" }),
        status: "review_nodig", createdBy: null,
      });
      evidenceId = Number(insertedEvidence[0].insertId);
      await tx.insert(partnerEvidenceLinks).values({ partnerAssertionId: assertionId, evidenceId, evidenceRole: evidence.role as PartnerEvidenceRole });
    }
    if (!evidenceId) {
      missingAddress = true;
      await tx.insert(partnerIntakeExceptions).values({ submissionId: submission.id, partnerAssertionId: assertionId, code: "MISSING_EVIDENCE_METADATA", severity: "review", status: "open", redactedDetail: "Partnerwerkregel bevat geen bewijsmetadata." });
      continue;
    }
    await tx.insert(observationProposals).values({
      testBatchKey: SPRINT6_SYNTHETIC_TEST_BATCH, passportDraftId: draftId, evidenceId,
      component: item.component.label, observationType: "partner_reported_work", rawObservation: item.scope,
      extractedValue: null, unit: null, evidenceLocation: `partner://assertion/${assertionId}`,
      verificationStatus: "source_verified", workStatus: item.completionState === "completed_claimed" ? "unknown" : item.acceptanceState === "accepted" ? "accepted" : item.offerState === "offered" ? "offered" : "unknown",
      executionStatus: "not_confirmed", confidence: item.reliability.score, validFrom: null,
      retentionClass: "partner_concept_standard", personalDataClass: "none", accessPolicy: "admin_only",
      reviewStatus: missingAddress ? "needs_more_evidence" : "proposed",
    });
  }
  if (!addressComplete) {
    await tx.insert(partnerIntakeExceptions).values({ submissionId: submission.id, code: "MISSING_WORK_ADDRESS", severity: "review", status: "open", redactedDetail: "Werkadres ontbreekt of is onvolledig; automatische woningkoppeling is geblokkeerd." });
  }
  const status = missingAddress ? "review_required" as const : "accepted_for_review" as const;
  await tx.update(partnerSubmissions).set({ status, processedAt: new Date() }).where(eq(partnerSubmissions.id, submission.id));
  await partnerAudit(tx, { tenantKey: submission.tenantKey, action: "partner.submission_processed", submissionId: submission.id, payloadHash: submission.payloadHash, metadata: { status, activePropertyChanged: false, draftStatus: addressComplete ? "draft_inactive" : "review_nodig" } });
  return { status };
}

export async function drainPartnerIntake(database: Db, input: { tenantKey: string; limit?: number }) {
  const limit = input.limit ?? 10;
  const ready = await database.select().from(partnerIntakeJobs).where(and(
    eq(partnerIntakeJobs.tenantKey, input.tenantKey),
    inArray(partnerIntakeJobs.status, ["ready", "retry_wait"]),
  )).orderBy(asc(partnerIntakeJobs.id)).limit(limit);
  for (const job of ready) {
    const lease = randomUUID();
    const claimed = await database.update(partnerIntakeJobs).set({ status: "leased", leaseToken: lease, leaseExpiresAt: new Date(Date.now() + 30_000), attemptCount: job.attemptCount + 1 })
      .where(and(eq(partnerIntakeJobs.id, job.id), inArray(partnerIntakeJobs.status, ["ready", "retry_wait"])));
    if (Number(claimed[0].affectedRows ?? 0) !== 1) continue;
    try {
      await database.transaction(async (tx) => {
        const outcome = await processPartnerSubmission(tx, job.submissionId);
        await tx.update(partnerIntakeJobs).set({ status: "completed", leaseToken: null, leaseExpiresAt: null, finishedAt: new Date() }).where(and(eq(partnerIntakeJobs.id, job.id), eq(partnerIntakeJobs.leaseToken, lease)));
        await partnerAudit(tx, { tenantKey: input.tenantKey, action: "partner.job_completed", submissionId: job.submissionId, metadata: { status: outcome.status, attempt: job.attemptCount + 1 } });
      });
    } catch (cause) {
      const terminal = job.attemptCount + 1 >= job.maxAttempts;
      await database.transaction(async (tx) => {
        await tx.update(partnerIntakeJobs).set({ status: terminal ? "failed" : "retry_wait", leaseToken: null, leaseExpiresAt: null, nextAttemptAt: terminal ? null : new Date(Date.now() + 100), lastErrorCode: "PARTNER_PROCESSING_FAILED" }).where(eq(partnerIntakeJobs.id, job.id));
        await tx.update(partnerSubmissions).set({ status: terminal ? "failed" : "queued" }).where(eq(partnerSubmissions.id, job.submissionId));
        if (terminal) await tx.insert(partnerIntakeExceptions).values({ submissionId: job.submissionId, code: "PARTNER_PROCESSING_FAILED", severity: "review", status: "open", redactedDetail: "Synthetische partnerjob heeft de maximum pogingen bereikt." });
        await partnerAudit(tx, { tenantKey: input.tenantKey, action: terminal ? "partner.job_failed" : "partner.job_retry", submissionId: job.submissionId, metadata: { code: "PARTNER_PROCESSING_FAILED" } });
      });
      if (cause instanceof TRPCError) throw cause;
    }
  }
}

export async function getPartnerReceipt(database: Db, principal: PartnerPrincipal, receiptKey: string) {
  hasScope(principal, "receipt:read");
  const row = (await database.select({ submission: partnerSubmissions }).from(partnerSubmissions).where(and(
    eq(partnerSubmissions.receiptKey, receiptKey), eq(partnerSubmissions.tenantKey, principal.tenantKey), eq(partnerSubmissions.partnerOrganizationId, principal.partnerOrganizationId),
  )).limit(1))[0]?.submission;
  if (!row) error("NOT_FOUND", "Ontvangstbewijs niet gevonden.");
  const exceptions = await database.select({ code: partnerIntakeExceptions.code, status: partnerIntakeExceptions.status }).from(partnerIntakeExceptions).where(eq(partnerIntakeExceptions.submissionId, row.id));
  return { receiptKey: row.receiptKey, status: row.status, receivedAt: row.createdAt, processedAt: row.processedAt, exceptions, activePropertyChanged: false };
}

export async function reviewPartnerAssertion(database: Db, input: { assertionId: number; decision: "accepted" | "rejected" | "needs_more_evidence"; note?: string }, actor: PartnerActor) {
  return database.transaction(async (tx) => {
    const assertion = (await tx.select({ assertion: partnerAssertions, submission: partnerSubmissions }).from(partnerAssertions)
      .innerJoin(partnerSubmissions, eq(partnerAssertions.submissionId, partnerSubmissions.id))
      .where(and(eq(partnerAssertions.id, input.assertionId), eq(partnerSubmissions.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH))).limit(1))[0];
    if (!assertion) error("NOT_FOUND", "Partnerbewering niet gevonden.");
    const completionEvidence = await tx.select({ id: partnerEvidenceLinks.id }).from(partnerEvidenceLinks).where(and(eq(partnerEvidenceLinks.partnerAssertionId, input.assertionId), eq(partnerEvidenceLinks.evidenceRole, "completion"))).limit(1);
    const completionState = input.decision === "accepted" && assertion.assertion.completionState === "completed_claimed" && completionEvidence.length > 0 ? "completed_verified" : assertion.assertion.completionState;
    const reviewStatus = input.decision === "accepted" ? "accepted" : input.decision === "rejected" ? "rejected" : "needs_more_evidence";
    await tx.update(partnerAssertions).set({ reviewStatus, completionState, verificationState: input.decision === "accepted" ? "review_verified" : assertion.assertion.verificationState }).where(eq(partnerAssertions.id, input.assertionId));
    await partnerAudit(tx, { tenantKey: assertion.submission.tenantKey, action: "partner.assertion_reviewed", submissionId: assertion.submission.id, metadata: { assertionId: input.assertionId, decision: input.decision, completionState, reviewer: actor.label, published: false, activePropertyChanged: false } });
    return { success: true, reviewStatus, completionState, activePropertyChanged: false };
  });
}

export async function revokeSyntheticPartnerCredential(database: Db, credentialId: number, actor: PartnerActor) {
  return database.transaction(async (tx) => {
    const row = (await tx.select().from(partnerApiCredentials).where(eq(partnerApiCredentials.id, credentialId)).limit(1))[0];
    if (!row || row.testBatchKey !== SPRINT6_SYNTHETIC_TEST_BATCH) error("NOT_FOUND", "Synthetische partnercredential niet gevonden.");
    await tx.update(partnerApiCredentials).set({ revokedAt: new Date(), revokedReason: "synthetic_admin_test" }).where(eq(partnerApiCredentials.id, row.id));
    await partnerAudit(tx, { tenantKey: row.tenantKey, action: "partner.credential_revoked", metadata: { credentialId: row.id, actor: actor.label } });
    return { revoked: true };
  });
}

export async function partnerDashboard(database: Db) {
  const organizations = await database.select().from(partnerOrganizations).where(eq(partnerOrganizations.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH)).orderBy(asc(partnerOrganizations.organizationId));
  const submissions = await database.select().from(partnerSubmissions).where(eq(partnerSubmissions.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH)).orderBy(asc(partnerSubmissions.id));
  const assertions = await database.select({ assertion: partnerAssertions }).from(partnerAssertions)
    .innerJoin(partnerSubmissions, eq(partnerAssertions.submissionId, partnerSubmissions.id))
    .where(eq(partnerSubmissions.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH)).orderBy(asc(partnerAssertions.id));
  const exceptions = await database.select({ exception: partnerIntakeExceptions }).from(partnerIntakeExceptions)
    .innerJoin(partnerSubmissions, eq(partnerIntakeExceptions.submissionId, partnerSubmissions.id))
    .where(eq(partnerSubmissions.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH)).orderBy(asc(partnerIntakeExceptions.id));
  const credentials = await database.select({ id: partnerApiCredentials.id, tenantKey: partnerApiCredentials.tenantKey, keyId: partnerApiCredentials.keyId, scopes: partnerApiCredentials.scopes, revokedAt: partnerApiCredentials.revokedAt, requestCount: partnerApiCredentials.requestCount, rowCount: partnerApiCredentials.rowCount }).from(partnerApiCredentials).where(eq(partnerApiCredentials.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH));
  return {
    organizations: organizations.map((row) => ({ id: row.id, tenantKey: row.tenantKey, organizationId: row.organizationId, displayName: row.displayName, channels: parseJsonArray<string>(row.allowedChannels), status: row.status })),
    credentials: credentials.map((row) => ({ ...row, scopes: parseJsonArray<string>(row.scopes), secret: undefined })),
    submissions: submissions.map((row) => ({ receiptKey: row.receiptKey, tenantKey: row.tenantKey, partnerOrganizationId: row.partnerOrganizationId, channel: row.channel, status: row.status, sourceDocumentId: row.sourceDocumentId, sourceDocumentVersion: row.sourceDocumentVersion, createdAt: row.createdAt })),
    assertions: assertions.map(({ assertion }) => ({ id: assertion.id, submissionId: assertion.submissionId, componentLabel: assertion.componentLabel, offerState: assertion.offerState, acceptanceState: assertion.acceptanceState, completionState: assertion.completionState, reviewStatus: assertion.reviewStatus, reliabilityScore: assertion.reliabilityScore })),
    exceptions: exceptions.map(({ exception }) => ({ id: exception.id, submissionId: exception.submissionId, code: exception.code, severity: exception.severity, status: exception.status, redactedDetail: exception.redactedDetail })),
    activePropertyChanged: false,
  };
}

export async function resetSprint6PartnerData(database: Db, actor: PartnerActor) {
  await database.transaction(async (tx) => {
    const submissions = await tx.select({ id: partnerSubmissions.id }).from(partnerSubmissions).where(eq(partnerSubmissions.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH));
    const submissionIds = submissions.map((row) => row.id);
    await partnerAudit(tx, {
      tenantKey: "sprint6_system",
      action: "partner.synthetic_reset",
      metadata: { actor: actor.label, submissionCount: submissionIds.length, retainedAudit: true, activePropertyChanged: false },
    });
    if (submissionIds.length) {
      const assertions = await tx.select({ id: partnerAssertions.id }).from(partnerAssertions).where(inArray(partnerAssertions.submissionId, submissionIds));
      const assertionIds = assertions.map((row) => row.id);
      if (assertionIds.length) {
        await tx.delete(partnerEvidenceLinks).where(inArray(partnerEvidenceLinks.partnerAssertionId, assertionIds));
        await tx.delete(observationProposals).where(eq(observationProposals.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH));
        await tx.delete(evidenceRecords).where(eq(evidenceRecords.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH));
      }
      await tx.delete(syntheticImportPlans).where(eq(syntheticImportPlans.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH));
      await tx.delete(partnerIntakeExceptions).where(inArray(partnerIntakeExceptions.submissionId, submissionIds));
      if (assertionIds.length) await tx.delete(partnerAssertions).where(inArray(partnerAssertions.id, assertionIds));
      await tx.delete(partnerIntakeJobs).where(inArray(partnerIntakeJobs.submissionId, submissionIds));
      await tx.delete(partnerObjectReferences).where(inArray(partnerObjectReferences.submissionId, submissionIds));
      await tx.delete(partnerSourceDocuments).where(inArray(partnerSourceDocuments.submissionId, submissionIds));
      await tx.delete(partnerSubmissions).where(inArray(partnerSubmissions.id, submissionIds));
    }
    await tx.delete(syntheticImportPlans).where(eq(syntheticImportPlans.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH));
    await tx.delete(passportDrafts).where(eq(passportDrafts.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH));
    await tx.delete(sourceImports).where(eq(sourceImports.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH));
    await tx.delete(partnerApiCredentials).where(eq(partnerApiCredentials.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH));
    await tx.delete(partnerOrganizations).where(eq(partnerOrganizations.testBatchKey, SPRINT6_SYNTHETIC_TEST_BATCH));
  });
  return { reset: true, actor: actor.label, activePropertyChanged: false };
}

const CSV_HEADERS = ["sourceSystem", "sourceAccountId", "documentId", "documentVersion", "documentType", "sourceLineId", "componentCode", "componentLabel", "scope", "offerState", "acceptanceState", "completionState", "reliabilityScore", "reliabilityBasis", "objectRefScheme", "objectRefValue", "street", "houseNumber", "postalCode", "city", "countryCode", "evidenceId", "evidenceVersion", "evidenceRole", "evidenceSha256", "evidenceMimeType"] as const;
export const PARTNER_CSV_HEADERS: readonly string[] = CSV_HEADERS;

/** RFC 4180-style tokenizer shared by partner intake and historical import. */
export function parseCsvRows(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let index = 0; index < csv.length; index += 1) {
    const char = csv[index]!;
    if (char === '"') {
      if (quoted && csv[index + 1] === '"') { cell += '"'; index += 1; } else quoted = !quoted;
    } else if (char === "," && !quoted) { row.push(cell); cell = ""; }
    else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && csv[index + 1] === "\n") index += 1;
      row.push(cell); cell = "";
      if (row.some((value) => value.length)) rows.push(row);
      row = [];
    } else cell += char;
  }
  if (quoted) error("BAD_REQUEST", "CSV bevat een niet-gesloten quote.");
  row.push(cell); if (row.some((value) => value.length)) rows.push(row);
  return rows;
}

export function parsePartnerCsvToEnvelope(csv: string, principal: PartnerPrincipal): PartnerIntakeEnvelope {
  if (Buffer.byteLength(csv, "utf8") > 256 * 1024) error("BAD_REQUEST", "CSV-bestand is groter dan 256 KB.");
  const [headers, ...dataRows] = parseCsvRows(csv);
  if (!headers || dataRows.length === 0 || dataRows.length > PARTNER_MAX_CSV_ROWS || headers.length !== CSV_HEADERS.length || headers.some((header, index) => header.trim() !== CSV_HEADERS[index])) error("BAD_REQUEST", "CSV-header of rijen voldoen niet aan partnercontract v1.");
  const records = dataRows.map((values) => Object.fromEntries(headers.map((header, index) => [header, values[index]?.trim() ?? ""])) as Record<string, string>);
  return partnerCsvRecordsToEnvelope(records, principal);
}

/** Validates partner-contract v1 records of exactly one source document version. */
export function partnerCsvRecordsToEnvelope(records: Record<string, string>[], principal: PartnerPrincipal): PartnerIntakeEnvelope {
  if (records.length === 0 || records.length > PARTNER_MAX_CSV_ROWS) error("BAD_REQUEST", "CSV-header of rijen voldoen niet aan partnercontract v1.");
  for (const record of records) if (Object.values(record).some((value) => value.length > PARTNER_MAX_FIELD_LENGTH)) error("BAD_REQUEST", "CSV bevat een te lang veld.");
  const first = records[0]!;
  if (records.some((record) => record.documentId !== first.documentId || record.documentVersion !== first.documentVersion)) error("BAD_REQUEST", "Eén CSV-request mag slechts één brondocumentversie bevatten.");
  const addressPresent = Boolean(first.street && first.houseNumber && first.postalCode && first.city);
  // Synthetic CSV fixtures must remain valid as the test suite ages; this does not alter the partner policy.
  const requestedUntil = syntheticPartnerRetentionUntil();
  return validateEnvelope({
    contractVersion: PARTNER_CONTRACT_VERSION, tenantId: principal.tenantKey, partnerOrganizationId: principal.organizationId,
    submissionId: `${principal.organizationId}-${first.documentId}-${first.documentVersion}`, purpose: PARTNER_PURPOSE,
    allowedFields: [...PARTNER_ALLOWED_FIELDS], retention: { class: "partner_concept_standard", requestedUntil },
    source: { system: first.sourceSystem, accountId: first.sourceAccountId, documentId: first.documentId, documentVersion: first.documentVersion, documentType: first.documentType as PartnerEnvelope["source"]["documentType"], issuedAt: "2026-10-17T12:00:00.000Z" },
    object: { objectRef: { scheme: first.objectRefScheme, value: first.objectRefValue }, ...(addressPresent ? { workAddress: { street: first.street, houseNumber: first.houseNumber, postalCode: first.postalCode, city: first.city, countryCode: "NL" as const } } : {}) },
    workItems: records.map((record) => ({
      sourceLineId: record.sourceLineId, component: { code: record.componentCode, label: record.componentLabel }, scope: record.scope,
      offerState: record.offerState as PartnerEnvelope["workItems"][number]["offerState"], acceptanceState: record.acceptanceState as PartnerEnvelope["workItems"][number]["acceptanceState"], completionState: record.completionState as PartnerEnvelope["workItems"][number]["completionState"],
      reliability: { score: Number(record.reliabilityScore), basis: record.reliabilityBasis },
      evidenceRefs: [{ evidenceId: record.evidenceId, evidenceVersion: record.evidenceVersion, role: record.evidenceRole as PartnerEvidenceRole, sha256: record.evidenceSha256, mimeType: record.evidenceMimeType as "application/pdf" }],
    })),
  });
}
