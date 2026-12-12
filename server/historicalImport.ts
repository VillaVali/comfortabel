import { createHash } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, eq, inArray, isNotNull, ne, or, sql, type SQL } from "drizzle-orm";
import type { MySql2Database } from "drizzle-orm/mysql2";
import { z } from "zod";
import {
  customers,
  historicalImportCustomerBindings,
  historicalImportLines,
  historicalImportRuns,
  maintenanceIssues,
  properties,
  propertyMembers,
  users,
} from "../drizzle/schema";
import { canonicalJson } from "../shared/invoercentrum";
import { validateMaintenanceLifecycle } from "../shared/maintenanceLifecycle";
import { assertCapabilityOpen } from "./featureGates";
import {
  PARTNER_CSV_HEADERS,
  parseCsvRows,
  partnerCsvRecordsToEnvelope,
  type PartnerPrincipal,
} from "./invoercentrumPartner";
import { writeCriticalAudit } from "./lib/audit";
import { isValidDutchPostalCode, normalizeAddressKey, normalizeDutchPostalCode } from "./lib/passport";

/**
 * VV-2026-007 historical customer import.
 *
 * CSV (partner contract v1 + four identity/date columns)
 *   -> customer identity -> users -> customers -> properties -> propertyMembers
 *   -> maintenanceIssues, with a relational source ledger per CSV line.
 *
 * - Real customer data: blocked by the closed `historical_import` capability.
 * - Synthetic data: only under NODE_ENV=test against a database whose name ends
 *   with `_import_test`; never against the project database.
 * - One transaction per source customer. A rejection or technical fault rolls
 *   back that customer completely; committed customers are replay-safe.
 * - Accounts are created inactive and without password: no activation, no mail.
 * - An existing account is never linked automatically (human decision).
 */

type Db = MySql2Database<Record<string, never>>;

export type HistoricalImportMode = "synthetic_test" | "real";
export const HISTORICAL_IMPORT_CONTRACT = "comfortabel.historical-import/v1" as const;
export const HISTORICAL_IMPORT_EXTRA_HEADERS = ["customerName", "customerEmail", "workDate", "workDateCertainty"] as const;
export const HISTORICAL_IMPORT_CSV_HEADERS: readonly string[] = [...PARTNER_CSV_HEADERS, ...HISTORICAL_IMPORT_EXTRA_HEADERS];
export const SYNTHETIC_HISTORY_SOURCE_SYSTEM = "vv7_synthetic_history";
const MAX_BYTES = 256 * 1024;
const MAX_ROWS = 2_000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const HISTORICAL_PRINCIPAL: PartnerPrincipal = {
  credentialId: 0,
  tenantKey: "comfortabel-historical-import",
  partnerOrganizationId: 0,
  organizationId: "COMFORTABEL-HISTORICAL-IMPORT",
  scopes: [],
  keyId: "historical-import",
};

type FaultStage = "user" | "customer" | "property" | "membership" | "line";
export type HistoricalImportOptions = {
  mode: HistoricalImportMode;
  actorUserId: number;
  /** Test-only fault injection for rollback evidence. */
  testFault?: { sourceAccountId: string; after: FaultStage };
};

export type RejectionReason =
  | "contract_invalid"
  | "address_invalid"
  | "identity_inconsistent"
  | "identity_conflict_existing_account"
  | "identity_conflict_other_source"
  | "property_claim_conflict"
  | "source_line_changed"
  | "source_line_duplicate_conflict"
  | "concurrent_duplicate";

export type HistoricalImportCustomerResult = {
  sourceAccountId: string;
  outcome: "created" | "extended" | "replayed" | "rejected";
  reason?: RejectionReason;
  message?: string;
  userId: number | null;
  customerId: number | null;
  propertyIds: number[];
  newLines: number;
  replayedLines: number;
  duplicateLinesInFile: number;
  maintenanceCreated: number;
  needsReview: number;
  sourceRecorded: number;
};

type CreatedEntities = {
  userIds: number[];
  customerIds: number[];
  bindingIds: number[];
  propertyIds: number[];
  memberIds: number[];
  issueIds: number[];
};

export type HistoricalImportResult = {
  runId: number;
  status: "completed" | "completed_with_rejections";
  csvSha256: string;
  customers: HistoricalImportCustomerResult[];
  totals: { customers: number; rejected: number; newLines: number; replayedLines: number; maintenanceCreated: number; needsReview: number };
  created: CreatedEntities;
  accountsActivated: 0;
  emailsSent: 0;
  providerCalls: 0;
};

type ParsedAddress = { street: string; houseNumber: string; postalCode: string; city: string; key: string };
type ParsedLine = {
  lineKey: string;
  payloadSha256: string;
  addressKey: string;
  documentId: string;
  documentVersion: string;
  documentType: "offer" | "invoice" | "acceptance" | "completion_report" | "inspection_report" | "other";
  sourceLineId: string;
  componentCode: string;
  componentLabel: string;
  scope: string;
  completionState: string;
  evidenceId: string;
  evidenceVersion: string;
  evidenceRole: string;
  evidenceSha256: string;
  workDate: Date | null;
  certainty: "exact" | "approximate" | "unknown";
};
type ParsedCustomer = {
  sourceSystem: string;
  sourceAccountId: string;
  identity: { name: string; email: string } | null;
  addresses: Map<string, ParsedAddress>;
  lines: ParsedLine[];
  duplicateLinesInFile: number;
  invalid?: { reason: RejectionReason; message: string };
};

class CustomerRejection extends Error {
  constructor(readonly reason: RejectionReason, message: string) {
    super(message);
    this.name = "CustomerRejection";
  }
}

class InjectedTestFault extends Error {}

function fail(code: "BAD_REQUEST" | "FORBIDDEN" | "CONFLICT" | "NOT_FOUND", message: string): never {
  throw new TRPCError({ code, message });
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function insertId(result: unknown): number {
  const header = Array.isArray(result) ? result[0] : result;
  const id = Number((header as { insertId?: number } | undefined)?.insertId);
  if (!Number.isInteger(id) || id <= 0) throw new Error("Database leverde geen insertId.");
  return id;
}

function mysqlErrno(error: unknown): number | null {
  let current: any = error;
  for (let depth = 0; current && depth < 5; depth += 1) {
    if (typeof current.errno === "number") return current.errno;
    current = current.cause;
  }
  return null;
}

function emptyCreated(): CreatedEntities {
  return { userIds: [], customerIds: [], bindingIds: [], propertyIds: [], memberIds: [], issueIds: [] };
}

function mergeCreated(target: CreatedEntities, source: CreatedEntities) {
  for (const key of Object.keys(target) as Array<keyof CreatedEntities>) target[key].push(...source[key]);
}

export function isIsolatedImportTestDatabase(name: unknown): boolean {
  return typeof name === "string" && /^[a-z0-9_]+_import_test$/.test(name);
}

async function assertImportModeAllowed(db: Db, mode: HistoricalImportMode) {
  if (mode === "real") {
    // Throws ReleaseGateError while real historical imports are not released.
    assertCapabilityOpen("historical_import");
    return;
  }
  if (process.env.NODE_ENV !== "test") fail("FORBIDDEN", "Synthetische importtests zijn uitsluitend tijdens geautomatiseerde tests toegestaan.");
  const [rows] = (await db.execute(sql`SELECT DATABASE() AS name`)) as unknown as [Array<{ name: string | null }>];
  if (!isIsolatedImportTestDatabase(rows?.[0]?.name)) {
    fail("FORBIDDEN", "Synthetische importtests mogen uitsluitend in een geïsoleerde *_import_test-database draaien.");
  }
}

const identitySchema = z.object({
  name: z.string().trim().min(2).max(200),
  email: z.string().trim().toLowerCase().email().max(320),
});

function enforceModeMarkers(records: Record<string, string>[], mode: HistoricalImportMode) {
  const isSynthetic = (record: Record<string, string>) =>
    record.sourceSystem === SYNTHETIC_HISTORY_SOURCE_SYSTEM &&
    record.sourceAccountId.startsWith("SYN-") &&
    record.customerEmail.toLowerCase().endsWith("@synthetic.invalid");
  if (mode === "synthetic_test" && !records.every(isSynthetic)) {
    fail("FORBIDDEN", "De synthetische testmodus accepteert uitsluitend gemarkeerde fictieve records.");
  }
  if (mode === "real" && records.some((record) => record.sourceSystem === SYNTHETIC_HISTORY_SOURCE_SYSTEM || record.customerEmail.toLowerCase().endsWith("@synthetic.invalid"))) {
    fail("FORBIDDEN", "Een echte import mag geen synthetische testrecords bevatten.");
  }
}

function pick(record: Record<string, string>, keys: readonly string[]) {
  return Object.fromEntries(keys.map((key) => [key, record[key] ?? ""])) as Record<string, string>;
}

function parseCustomer(sourceSystem: string, sourceAccountId: string, records: Record<string, string>[]): ParsedCustomer {
  const customer: ParsedCustomer = { sourceSystem, sourceAccountId, identity: null, addresses: new Map(), lines: [], duplicateLinesInFile: 0 };
  const invalid = (reason: RejectionReason, message: string) => {
    customer.invalid = { reason, message };
    customer.lines = [];
    return customer;
  };
  if (sourceAccountId.length < 2 || sourceAccountId.length > 160) return invalid("contract_invalid", "Bronklantnummer ontbreekt of is te lang.");
  const identities = new Set(records.map((record) => `${record.customerName}\u0000${record.customerEmail.toLowerCase()}`));
  if (identities.size !== 1) return invalid("identity_inconsistent", "Regels van één bronklant bevatten verschillende naam- of e-mailgegevens.");
  const identity = identitySchema.safeParse({ name: records[0]!.customerName, email: records[0]!.customerEmail });
  if (!identity.success) return invalid("contract_invalid", "Naam of e-mailadres van de bronklant is ongeldig.");
  customer.identity = identity.data;

  const documents = new Map<string, Record<string, string>[]>();
  const seen = new Map<string, string>();
  for (const record of records) {
    const lineKey = sha256([HISTORICAL_IMPORT_CONTRACT, sourceSystem, sourceAccountId, record.documentId, record.documentVersion, record.sourceLineId].join("|"));
    const payload = sha256(canonicalJson(record));
    const previous = seen.get(lineKey);
    if (previous) {
      if (previous !== payload) return invalid("source_line_duplicate_conflict", "Dezelfde bronregel komt met afwijkende inhoud meerdere keren voor.");
      customer.duplicateLinesInFile += 1;
      continue;
    }
    seen.set(lineKey, payload);
    const documentKey = `${record.documentId}\u0000${record.documentVersion}`;
    if (!documents.has(documentKey)) documents.set(documentKey, []);
    documents.get(documentKey)!.push(record);
  }

  for (const documentRecords of Array.from(documents.values())) {
    const first = documentRecords[0]!;
    const addressSignatures = new Set(documentRecords.map((record) => [record.street, record.houseNumber, record.postalCode, record.city].join("|").toUpperCase()));
    if (addressSignatures.size !== 1) return invalid("address_invalid", "Eén brondocument verwijst naar meerdere adressen.");
    if (!first.street || !first.houseNumber || !first.city || first.countryCode !== "NL" || !isValidDutchPostalCode(first.postalCode)) {
      return invalid("address_invalid", "Werkadres ontbreekt of is geen geldig Nederlands adres.");
    }
    let envelope: ReturnType<typeof partnerCsvRecordsToEnvelope>;
    try {
      envelope = partnerCsvRecordsToEnvelope(documentRecords.map((record) => pick(record, PARTNER_CSV_HEADERS)), HISTORICAL_PRINCIPAL);
    } catch (error) {
      return invalid("contract_invalid", error instanceof TRPCError ? error.message : "Bronregel voldoet niet aan partnercontract v1.");
    }
    const address: ParsedAddress = {
      street: first.street,
      houseNumber: first.houseNumber,
      postalCode: normalizeDutchPostalCode(first.postalCode),
      city: first.city,
      key: normalizeAddressKey({ postalCode: first.postalCode, houseNumber: first.houseNumber }),
    };
    customer.addresses.set(address.key, address);
    for (let index = 0; index < documentRecords.length; index += 1) {
      const record = documentRecords[index]!;
      const item = envelope.workItems[index]!;
      const certainty = record.workDateCertainty;
      if (certainty !== "exact" && certainty !== "approximate" && certainty !== "unknown") {
        return invalid("contract_invalid", "workDateCertainty moet exact, approximate of unknown zijn.");
      }
      let workDate: Date | null = null;
      if (certainty === "unknown") {
        if (record.workDate) return invalid("contract_invalid", "Bij een onbekende uitvoerdatum mag geen datum worden opgegeven.");
      } else {
        if (!DATE_RE.test(record.workDate)) return invalid("contract_invalid", "Een exacte of geschatte uitvoerdatum vereist JJJJ-MM-DD.");
        workDate = new Date(`${record.workDate}T12:00:00.000Z`);
        // MySQL TIMESTAMP starts in 1970; older work is recorded as "unknown".
        if (Number.isNaN(workDate.getTime()) || workDate.toISOString().slice(0, 10) !== record.workDate || workDate.getTime() > Date.now() || workDate.getUTCFullYear() < 1971) {
          return invalid("contract_invalid", "De uitvoerdatum is ongeldig of ligt in de toekomst.");
        }
      }
      const evidence = item.evidenceRefs[0]!;
      customer.lines.push({
        lineKey: sha256([HISTORICAL_IMPORT_CONTRACT, sourceSystem, sourceAccountId, record.documentId, record.documentVersion, record.sourceLineId].join("|")),
        payloadSha256: sha256(canonicalJson(record)),
        addressKey: address.key,
        documentId: envelope.source.documentId,
        documentVersion: envelope.source.documentVersion,
        documentType: envelope.source.documentType,
        sourceLineId: item.sourceLineId,
        componentCode: item.component.code,
        componentLabel: item.component.label,
        scope: item.scope,
        completionState: item.completionState,
        evidenceId: evidence.evidenceId,
        evidenceVersion: evidence.evidenceVersion,
        evidenceRole: evidence.role,
        evidenceSha256: evidence.sha256.toLowerCase(),
        workDate,
        certainty,
      });
    }
  }
  return customer;
}

/** Parses and validates the whole file; never touches the database. */
export function parseHistoricalImportCsv(csv: string, mode: HistoricalImportMode) {
  if (typeof csv !== "string" || !csv.trim()) fail("BAD_REQUEST", "Het CSV-bestand is leeg.");
  if (Buffer.byteLength(csv, "utf8") > MAX_BYTES) fail("BAD_REQUEST", "Het CSV-bestand is groter dan 256 KB.");
  const [headers, ...rows] = parseCsvRows(csv.replace(/^\uFEFF/, ""));
  if (!headers || headers.length !== HISTORICAL_IMPORT_CSV_HEADERS.length || headers.some((header, index) => header.trim() !== HISTORICAL_IMPORT_CSV_HEADERS[index])) {
    fail("BAD_REQUEST", `CSV-header voldoet niet aan ${HISTORICAL_IMPORT_CONTRACT}.`);
  }
  if (rows.length === 0 || rows.length > MAX_ROWS) fail("BAD_REQUEST", `Een importbestand bevat 1 tot ${MAX_ROWS} regels.`);
  const records = rows.map((values) => {
    if (values.length !== headers.length) fail("BAD_REQUEST", "Een CSV-regel heeft een afwijkend aantal kolommen.");
    return Object.fromEntries(headers.map((header, index) => [header.trim(), values[index]?.trim() ?? ""])) as Record<string, string>;
  });
  const systems = new Set(records.map((record) => record.sourceSystem));
  if (systems.size !== 1) fail("BAD_REQUEST", "Eén importbestand mag slechts één bronsysteem bevatten.");
  enforceModeMarkers(records, mode);
  const sourceSystem = records[0]!.sourceSystem;
  const byAccount = new Map<string, Record<string, string>[]>();
  for (const record of records) {
    if (!byAccount.has(record.sourceAccountId)) byAccount.set(record.sourceAccountId, []);
    byAccount.get(record.sourceAccountId)!.push(record);
  }
  return {
    csvSha256: sha256(csv),
    sourceSystem,
    customers: Array.from(byAccount.entries()).map(([accountId, accountRecords]) => parseCustomer(sourceSystem, accountId, accountRecords)),
  };
}

function splitName(name: string) {
  const [firstName, ...rest] = name.trim().split(/\s+/);
  return { firstName: (firstName ?? "").slice(0, 100) || null, lastName: rest.join(" ").slice(0, 100) || null };
}

function dispositionFor(line: ParsedLine): "work_projected" | "needs_review" | "source_recorded" {
  // Completion is never invented: a claimed completion without a known date
  // and any disputed line require human review instead of a maintenance row.
  if (line.completionState === "completed_claimed") return line.workDate ? "work_projected" : "needs_review";
  if (line.completionState === "disputed") return "needs_review";
  return "source_recorded";
}

function evidenceText(line: ParsedLine) {
  return `Bron: ${line.documentType} ${line.documentId} v${line.documentVersion}, regel ${line.sourceLineId}; bewijs ${line.evidenceId} v${line.evidenceVersion} (sha256 ${line.evidenceSha256.slice(0, 12)}…)`;
}

function emptyResult(customer: ParsedCustomer): HistoricalImportCustomerResult {
  return {
    sourceAccountId: customer.sourceAccountId,
    outcome: "rejected",
    userId: null,
    customerId: null,
    propertyIds: [],
    newLines: 0,
    replayedLines: 0,
    duplicateLinesInFile: customer.duplicateLinesInFile,
    maintenanceCreated: 0,
    needsReview: 0,
    sourceRecorded: 0,
  };
}

async function projectCustomer(db: Db, runId: number, customer: ParsedCustomer, options: HistoricalImportOptions) {
  const identity = customer.identity!;
  return db.transaction(async (tx) => {
    const created = emptyCreated();
    const fault = (stage: FaultStage) => {
      if (options.testFault?.sourceAccountId === customer.sourceAccountId && options.testFault.after === stage) {
        throw new InjectedTestFault(`HISTORICAL_IMPORT_TEST_FAULT_${stage}`);
      }
    };
    const binding = (await tx.select().from(historicalImportCustomerBindings).where(and(
      eq(historicalImportCustomerBindings.sourceSystem, customer.sourceSystem),
      eq(historicalImportCustomerBindings.sourceAccountId, customer.sourceAccountId),
    )).limit(1))[0];
    let userId: number;
    let customerId: number;
    let bindingId: number;
    const isNewCustomer = !binding;
    if (binding) {
      const user = (await tx.select({ id: users.id, email: users.email }).from(users).where(eq(users.id, binding.userId)).limit(1))[0];
      const customerRow = (await tx.select({ id: customers.id, userId: customers.userId }).from(customers).where(eq(customers.id, binding.customerId)).limit(1))[0];
      if (!user || !customerRow || customerRow.userId !== user.id) {
        throw new CustomerRejection("identity_inconsistent", "De eerdere importkoppeling is niet meer consistent; handmatige controle nodig.");
      }
      if (user.email.toLowerCase() !== identity.email) {
        throw new CustomerRejection("identity_inconsistent", "Het e-mailadres wijkt af van de eerdere import; correctie vereist een menselijke beslissing.");
      }
      userId = user.id;
      customerId = customerRow.id;
      bindingId = binding.id;
    } else {
      const existing = (await tx.select({ id: users.id }).from(users).where(eq(users.email, identity.email)).limit(1))[0];
      if (existing) {
        const other = (await tx.select({ id: historicalImportCustomerBindings.id }).from(historicalImportCustomerBindings).where(eq(historicalImportCustomerBindings.userId, existing.id)).limit(1))[0];
        throw other
          ? new CustomerRejection("identity_conflict_other_source", "Deze klant is al onder een ander bronklantnummer geïmporteerd (dubbel aangeboden).")
          : new CustomerRejection("identity_conflict_existing_account", "Er bestaat al een account met dit e-mailadres; koppelen vereist een menselijke beslissing.");
      }
      userId = insertId(await tx.insert(users).values({
        name: identity.name,
        email: identity.email,
        role: "user",
        isActive: false,
        passwordHash: null,
        loginMethod: "historical_import",
      }));
      created.userIds.push(userId);
      fault("user");
      const { firstName, lastName } = splitName(identity.name);
      customerId = insertId(await tx.insert(customers).values({
        userId,
        type: "particulier",
        firstName,
        lastName,
        email: identity.email,
        isActive: true,
        createdBy: options.actorUserId,
      }));
      created.customerIds.push(customerId);
      fault("customer");
      bindingId = insertId(await tx.insert(historicalImportCustomerBindings).values({
        sourceSystem: customer.sourceSystem,
        sourceAccountId: customer.sourceAccountId,
        userId,
        customerId,
        firstRunId: runId,
        identitySha256: sha256(`${identity.name}\u0000${identity.email}`),
      }));
      created.bindingIds.push(bindingId);
    }

    const targets = new Map<string, { propertyId: number; memberId: number }>();
    for (const address of Array.from(customer.addresses.values())) {
      const property = (await tx.select({ id: properties.id }).from(properties).where(eq(properties.normalizedAddressKey, address.key)).limit(1))[0];
      if (property) {
        const member = (await tx.select().from(propertyMembers).where(and(eq(propertyMembers.propertyId, property.id), eq(propertyMembers.userId, userId))).limit(1))[0];
        if (!member || member.status !== "active" || member.role !== "owner") {
          throw new CustomerRejection("property_claim_conflict", "Dit adres hoort al bij een woningpaspoort van een andere of niet-bevestigde eigenaar.");
        }
        targets.set(address.key, { propertyId: property.id, memberId: member.id });
        continue;
      }
      const propertyId = insertId(await tx.insert(properties).values({
        customerId,
        street: address.street,
        houseNumber: address.houseNumber,
        postalCode: address.postalCode,
        city: address.city,
        normalizedAddressKey: address.key,
        addressSource: "import",
        addressValidationStatus: "unvalidated",
        status: "concept",
        createdByRole: "migration",
        createdByUserId: options.actorUserId,
        isActive: true,
      }));
      created.propertyIds.push(propertyId);
      fault("property");
      const memberId = insertId(await tx.insert(propertyMembers).values({
        propertyId,
        userId,
        role: "owner",
        status: "active",
        confirmedBy: options.actorUserId,
        confirmedAt: new Date(),
      }));
      created.memberIds.push(memberId);
      fault("membership");
      targets.set(address.key, { propertyId, memberId });
    }

    let newLines = 0, replayedLines = 0, maintenanceCreated = 0, needsReview = 0, sourceRecorded = 0;
    for (const line of customer.lines) {
      const existing = (await tx.select({ id: historicalImportLines.id, payloadSha256: historicalImportLines.payloadSha256 })
        .from(historicalImportLines).where(eq(historicalImportLines.lineKey, line.lineKey)).limit(1))[0];
      if (existing) {
        if (existing.payloadSha256 !== line.payloadSha256) {
          throw new CustomerRejection("source_line_changed", "Een eerder geïmporteerde bronregel is gewijzigd zonder nieuwe documentversie.");
        }
        replayedLines += 1;
        continue;
      }
      const target = targets.get(line.addressKey)!;
      const disposition = dispositionFor(line);
      let maintenanceIssueId: number | null = null;
      if (disposition === "work_projected") {
        const lifecycleError = validateMaintenanceLifecycle({ currentStatus: "gepland", nextStatus: "uitgevoerd", executedAt: line.workDate });
        if (lifecycleError) throw new CustomerRejection("contract_invalid", lifecycleError);
        maintenanceIssueId = insertId(await tx.insert(maintenanceIssues).values({
          propertyId: target.propertyId,
          title: `Uitgevoerd onderhoud — ${line.componentLabel}`.slice(0, 300),
          description: [line.scope, line.certainty === "approximate" ? "Uitvoerdatum bij benadering." : null].filter(Boolean).join("\n"),
          category: line.componentCode.slice(0, 100),
          priority: "normaal",
          status: "uitgevoerd",
          executedAt: line.workDate,
          completionEvidence: evidenceText(line),
          notes: null,
        }));
        created.issueIds.push(maintenanceIssueId);
        maintenanceCreated += 1;
      } else if (disposition === "needs_review") {
        needsReview += 1;
      } else {
        sourceRecorded += 1;
      }
      await tx.insert(historicalImportLines).values({
        runId,
        bindingId,
        lineKey: line.lineKey,
        payloadSha256: line.payloadSha256,
        sourceSystem: customer.sourceSystem,
        sourceAccountId: customer.sourceAccountId,
        documentId: line.documentId,
        documentVersion: line.documentVersion,
        documentType: line.documentType,
        sourceLineId: line.sourceLineId,
        componentCode: line.componentCode,
        completionState: line.completionState,
        evidenceId: line.evidenceId,
        evidenceVersion: line.evidenceVersion,
        evidenceRole: line.evidenceRole,
        evidenceSha256: line.evidenceSha256,
        workDate: line.workDate,
        workDateCertainty: line.certainty,
        propertyId: target.propertyId,
        propertyMemberId: target.memberId,
        maintenanceIssueId,
        disposition,
      });
      newLines += 1;
      fault("line");
    }

    const outcome: HistoricalImportCustomerResult["outcome"] = isNewCustomer
      ? "created"
      : newLines > 0 || created.propertyIds.length > 0 ? "extended" : "replayed";
    const propertyIds = Array.from(targets.values()).map((target) => target.propertyId);
    await writeCriticalAudit(tx, {
      actorUserId: options.actorUserId,
      action: "historical_import.customer_projected",
      entityType: "historical_import_binding",
      entityId: bindingId,
      newValue: { runId, mode: options.mode, outcome, propertyIds, newLines, replayedLines, maintenanceCreated, needsReview, sourceRecorded, accountActivated: false },
    });
    const result: HistoricalImportCustomerResult = {
      sourceAccountId: customer.sourceAccountId,
      outcome,
      userId,
      customerId,
      propertyIds,
      newLines,
      replayedLines,
      duplicateLinesInFile: customer.duplicateLinesInFile,
      maintenanceCreated,
      needsReview,
      sourceRecorded,
    };
    return { result, created };
  });
}

async function finalizeRun(
  db: Db,
  runId: number,
  status: "completed" | "completed_with_rejections" | "failed",
  results: HistoricalImportCustomerResult[],
  created: CreatedEntities,
  actorUserId: number,
) {
  const totals = {
    customers: results.length,
    rejected: results.filter((result) => result.outcome === "rejected").length,
    newLines: results.reduce((sum, result) => sum + result.newLines, 0),
    replayedLines: results.reduce((sum, result) => sum + result.replayedLines, 0),
    maintenanceCreated: results.reduce((sum, result) => sum + result.maintenanceCreated, 0),
    needsReview: results.reduce((sum, result) => sum + result.needsReview, 0),
  };
  await db.transaction(async (tx) => {
    await tx.update(historicalImportRuns).set({
      status,
      customerCount: totals.customers,
      rejectedCustomerCount: totals.rejected,
      newLineCount: totals.newLines,
      replayedLineCount: totals.replayedLines,
      maintenanceCreatedCount: totals.maintenanceCreated,
      resultJson: JSON.stringify({ contract: HISTORICAL_IMPORT_CONTRACT, customers: results, created }),
      completedAt: new Date(),
    }).where(eq(historicalImportRuns.id, runId));
    await writeCriticalAudit(tx, {
      actorUserId,
      action: "historical_import.run_finalized",
      entityType: "historical_import_run",
      entityId: runId,
      newValue: { status, totals, accountsActivated: 0, emailsSent: 0, providerCalls: 0 },
    });
  });
  return totals;
}

export async function runHistoricalImport(db: Db, csv: string, options: HistoricalImportOptions): Promise<HistoricalImportResult> {
  await assertImportModeAllowed(db, options.mode);
  if (options.testFault && (options.mode !== "synthetic_test" || process.env.NODE_ENV !== "test")) {
    fail("FORBIDDEN", "Foutinjectie is uitsluitend in de synthetische testmodus beschikbaar.");
  }
  const parsed = parseHistoricalImportCsv(csv, options.mode);
  const runId = insertId(await db.insert(historicalImportRuns).values({
    mode: options.mode,
    csvSha256: parsed.csvSha256,
    sourceSystem: parsed.sourceSystem,
    actorUserId: options.actorUserId,
    status: "running",
  }));
  const results: HistoricalImportCustomerResult[] = [];
  const created = emptyCreated();
  const recordRejection = async (customer: ParsedCustomer, reason: RejectionReason, message: string) => {
    results.push({ ...emptyResult(customer), reason, message });
    await writeCriticalAudit(db, {
      actorUserId: options.actorUserId,
      action: "historical_import.customer_rejected",
      entityType: "historical_import_run",
      entityId: runId,
      newValue: { sourceAccountRef: sha256(`${customer.sourceSystem}|${customer.sourceAccountId}`).slice(0, 16), reason },
    });
  };
  for (const customer of parsed.customers) {
    if (customer.invalid) {
      await recordRejection(customer, customer.invalid.reason, customer.invalid.message);
      continue;
    }
    try {
      const projected = await projectCustomer(db, runId, customer, options);
      results.push(projected.result);
      mergeCreated(created, projected.created);
    } catch (error) {
      if (error instanceof CustomerRejection) {
        await recordRejection(customer, error.reason, error.message);
        continue;
      }
      if (mysqlErrno(error) === 1062) {
        await recordRejection(customer, "concurrent_duplicate", "Een gelijktijdige of dubbele invoer is door de database geweigerd.");
        continue;
      }
      await finalizeRun(db, runId, "failed", results, created, options.actorUserId);
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Import afgebroken. De klant in verwerking is volledig teruggedraaid; herhaal de import na herstel zonder risico op dubbele records.",
        cause: error,
      });
    }
  }
  const status = results.some((result) => result.outcome === "rejected") ? "completed_with_rejections" : "completed";
  const totals = await finalizeRun(db, runId, status, results, created, options.actorUserId);
  return {
    runId,
    status,
    csvSha256: parsed.csvSha256,
    customers: results,
    totals,
    created,
    accountsActivated: 0,
    emailsSent: 0,
    providerCalls: 0,
  };
}

function parseCreated(resultJson: string | null): CreatedEntities {
  const created = emptyCreated();
  try {
    const parsed = JSON.parse(resultJson ?? "{}")?.created ?? {};
    for (const key of Object.keys(created) as Array<keyof CreatedEntities>) {
      created[key] = Array.isArray(parsed[key]) ? parsed[key].filter((value: unknown) => Number.isInteger(value)) : [];
    }
  } catch {
    // An unreadable ledger cannot be reverted automatically.
    fail("CONFLICT", "De importregistratie is onleesbaar; terugdraaien vereist handmatige controle.");
  }
  return created;
}

/** Removes exactly the records first created by one run, if nothing depends on them. */
export async function revertHistoricalImportRun(db: Db, runId: number, options: { mode: HistoricalImportMode; actorUserId: number }) {
  await assertImportModeAllowed(db, options.mode);
  const run = (await db.select().from(historicalImportRuns).where(eq(historicalImportRuns.id, runId)).limit(1))[0];
  if (!run) fail("NOT_FOUND", "Importrun niet gevonden.");
  if (run.mode !== options.mode) fail("FORBIDDEN", "Deze importrun hoort bij een andere importmodus.");
  if (run.status !== "completed" && run.status !== "completed_with_rejections" && run.status !== "failed") {
    fail("CONFLICT", "Alleen een afgeronde of afgebroken importrun kan worden teruggedraaid.");
  }
  const created = parseCreated(run.resultJson);
  const dependencyConditions: SQL[] = [];
  if (created.bindingIds.length) dependencyConditions.push(inArray(historicalImportLines.bindingId, created.bindingIds));
  if (created.propertyIds.length) dependencyConditions.push(inArray(historicalImportLines.propertyId, created.propertyIds));
  if (dependencyConditions.length) {
    const dependent = await db.select({ id: historicalImportLines.id }).from(historicalImportLines)
      .where(and(ne(historicalImportLines.runId, runId), or(...dependencyConditions))).limit(1);
    if (dependent.length) fail("CONFLICT", "Een latere importrun bouwt voort op deze run; draai eerst die run terug.");
  }
  if (created.userIds.length) {
    const activated = await db.select({ id: users.id }).from(users)
      .where(and(inArray(users.id, created.userIds), or(eq(users.isActive, true), isNotNull(users.passwordHash)))).limit(1);
    if (activated.length) fail("CONFLICT", "Een geïmporteerd account is inmiddels geactiveerd; terugdraaien vereist de privacy-/accountprocedure.");
  }
  const removed = {
    lines: 0,
    maintenanceIssues: created.issueIds.length,
    propertyMembers: created.memberIds.length,
    properties: created.propertyIds.length,
    customers: created.customerIds.length,
    users: created.userIds.length,
  };
  try {
    await db.transaction(async (tx) => {
      const lines = await tx.select({ id: historicalImportLines.id }).from(historicalImportLines).where(eq(historicalImportLines.runId, runId));
      removed.lines = lines.length;
      await tx.delete(historicalImportLines).where(eq(historicalImportLines.runId, runId));
      if (created.issueIds.length) await tx.delete(maintenanceIssues).where(inArray(maintenanceIssues.id, created.issueIds));
      if (created.memberIds.length) await tx.delete(propertyMembers).where(inArray(propertyMembers.id, created.memberIds));
      if (created.bindingIds.length) await tx.delete(historicalImportCustomerBindings).where(inArray(historicalImportCustomerBindings.id, created.bindingIds));
      if (created.propertyIds.length) await tx.delete(properties).where(inArray(properties.id, created.propertyIds));
      if (created.customerIds.length) await tx.delete(customers).where(inArray(customers.id, created.customerIds));
      if (created.userIds.length) await tx.delete(users).where(inArray(users.id, created.userIds));
      await tx.update(historicalImportRuns).set({ status: "reverted", revertedAt: new Date() }).where(eq(historicalImportRuns.id, runId));
      await writeCriticalAudit(tx, {
        actorUserId: options.actorUserId,
        action: "historical_import.run_reverted",
        entityType: "historical_import_run",
        entityId: runId,
        newValue: { removed },
      });
    });
  } catch (error) {
    if (mysqlErrno(error) === 1451) {
      fail("CONFLICT", "Er zijn inmiddels andere gegevens aan deze klant of woning gekoppeld; terugdraaien is geblokkeerd.");
    }
    throw error;
  }
  return { runId, reverted: true as const, removed };
}
