import { createHash } from "node:crypto";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { drizzle, type MySql2Database } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { eq, inArray, like, sql } from "drizzle-orm";
import mysql from "mysql2/promise";
import {
  auditLog,
  customers,
  emailLogs,
  historicalImportCustomerBindings,
  historicalImportLines,
  historicalImportRuns,
  invitations,
  maintenanceIssues,
  properties,
  propertyMembers,
  users,
} from "../drizzle/schema";
import { ReleaseGateError } from "./featureGates";
import {
  HISTORICAL_IMPORT_CSV_HEADERS,
  SYNTHETIC_HISTORY_SOURCE_SYSTEM,
  isIsolatedImportTestDatabase,
  revertHistoricalImportRun,
  runHistoricalImport,
} from "./historicalImport";
import { normalizeAddressKey } from "./lib/passport";

// VV-2026-007 — complete synthetic customer import against a real, separate,
// loopback-only MySQL 8 test database. Opt-in: set
// HISTORICAL_IMPORT_TEST_DATABASE_URL. All records are fictitious
// (SYN- ids, @synthetic.invalid, test street names). Never the project DB.

const TEST_URL = process.env.HISTORICAL_IMPORT_TEST_DATABASE_URL;
const describeMysql = TEST_URL ? describe : describe.skip;

type Db = MySql2Database<Record<string, never>>;
let pool: mysql.Pool;
let db: Db;
let adminId = 0;
let existingAccountId = 0;
const CONFLICT_ADDRESS = { street: "Bezetstraat", houseNumber: "40", postalCode: "9999 ZZ", city: "Teststad" };

const RESET_TABLES = [
  "auditLog", "historicalImportLines", "historicalImportCustomerBindings", "historicalImportRuns",
  "maintenanceIssues", "documents", "propertyMembers", "properties", "invitations", "emailLogs", "customers", "users",
];

type CsvRow = Record<string, string>;
const hex = (value: string) => createHash("sha256").update(value).digest("hex");

function row(overrides: Partial<CsvRow> & { sourceAccountId: string; documentId: string; sourceLineId: string }): CsvRow {
  const account = overrides.sourceAccountId;
  return {
    sourceSystem: SYNTHETIC_HISTORY_SOURCE_SYSTEM,
    documentVersion: "1",
    documentType: "offer",
    componentCode: "roof.covering",
    componentLabel: "Dakbedekking",
    scope: "Synthetisch historisch werk",
    offerState: "offered",
    acceptanceState: "accepted",
    completionState: "not_completed",
    reliabilityScore: "80",
    reliabilityBasis: "synthetic_history_fixture",
    objectRefScheme: "synthetic_history_project",
    objectRefValue: `${account}-PROJECT`,
    street: "Testlaan",
    houseNumber: "1",
    postalCode: "9999 AA",
    city: "Teststad",
    countryCode: "NL",
    evidenceId: `${overrides.documentId}-EV-${overrides.sourceLineId}`,
    evidenceVersion: "1",
    evidenceRole: "offer",
    evidenceSha256: hex(`${overrides.documentId}:${overrides.sourceLineId}`),
    evidenceMimeType: "application/pdf",
    customerName: `Testklant ${account}`,
    customerEmail: `${account.toLowerCase()}@synthetic.invalid`,
    workDate: "",
    workDateCertainty: "unknown",
    ...overrides,
  };
}

function toCsv(rows: CsvRow[]): string {
  const cell = (value: string) => (/[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
  return [HISTORICAL_IMPORT_CSV_HEADERS.join(","), ...rows.map((r) => HISTORICAL_IMPORT_CSV_HEADERS.map((h) => cell(r[h] ?? "")).join(","))].join("\n");
}

const SYN001 = { sourceAccountId: "SYN-001", street: "Testlaan", houseNumber: "1", postalCode: "9999 AA" };
const SYN005 = { sourceAccountId: "SYN-005", street: "Historieweg", houseNumber: "5", postalCode: "9999 AE" };
const SYN007 = { sourceAccountId: "SYN-007", street: "Terugdraailaan", houseNumber: "7", postalCode: "9999 AG" };

function syn005History(): CsvRow[] {
  return [
    row({ ...SYN005, documentId: "OFF-005", sourceLineId: "1", componentCode: "roof.covering", componentLabel: "Dakbedekking" }),
    row({ ...SYN005, documentId: "OFF-005", sourceLineId: "2", componentCode: "roof.gutter", componentLabel: "Dakgoten" }),
    row({ ...SYN005, documentId: "INV-005", documentType: "invoice", sourceLineId: "1", completionState: "unknown", evidenceRole: "invoice" }),
    row({ ...SYN005, documentId: "CMP-005", documentType: "completion_report", sourceLineId: "1", completionState: "completed_claimed", evidenceRole: "completion", workDate: "2025-06-12", workDateCertainty: "exact" }),
    row({ ...SYN005, documentId: "CMP-005", documentType: "completion_report", sourceLineId: "2", componentCode: "roof.gutter", componentLabel: "Dakgoten", completionState: "completed_claimed", evidenceRole: "completion", workDate: "2024-09-01", workDateCertainty: "approximate" }),
    row({ ...SYN005, documentId: "CMP-005", documentType: "completion_report", sourceLineId: "3", componentCode: "paint.exterior", componentLabel: "Buitenschilderwerk", completionState: "completed_claimed", evidenceRole: "completion" }),
    row({ ...SYN005, documentId: "CMP-005", documentType: "completion_report", sourceLineId: "4", componentCode: "frame.window", componentLabel: "Kozijn", completionState: "disputed", evidenceRole: "supporting" }),
  ];
}

/** Run 1: five synthetic customers covering new, double-offered, claim conflict, history and existing account. */
function run1Csv() {
  return toCsv([
    row({ ...SYN001, documentId: "OFF-001", sourceLineId: "1" }),
    row({ ...SYN001, documentId: "OFF-001", sourceLineId: "1" }), // identical in-file duplicate
    row({ sourceAccountId: "SYN-003", customerEmail: "syn-001@synthetic.invalid", customerName: "Testklant SYN-001", street: "Dubbelstraat", houseNumber: "3", postalCode: "9999 AC", documentId: "OFF-003", sourceLineId: "1" }),
    row({ sourceAccountId: "SYN-004", ...CONFLICT_ADDRESS, documentId: "OFF-004", sourceLineId: "1" }),
    ...syn005History(),
    row({ sourceAccountId: "SYN-006", customerEmail: "bestaand.account@synthetic.invalid", street: "Accountweg", houseNumber: "6", postalCode: "9999 AF", documentId: "OFF-006", sourceLineId: "1" }),
  ]);
}

async function counts() {
  const count = async (table: any) => Number((await db.select({ n: sql<number>`count(*)` }).from(table))[0]!.n);
  return {
    users: await count(users),
    customers: await count(customers),
    properties: await count(properties),
    propertyMembers: await count(propertyMembers),
    maintenanceIssues: await count(maintenanceIssues),
    lines: await count(historicalImportLines),
    bindings: await count(historicalImportCustomerBindings),
    invitations: await count(invitations),
    emailLogs: await count(emailLogs),
  };
}

async function resetAndSeed() {
  const [rows] = await pool.query("SELECT DATABASE() AS name");
  if (!isIsolatedImportTestDatabase((rows as Array<{ name: string }>)[0]?.name)) throw new Error("Reset geweigerd: geen *_import_test-database.");
  const connection = await pool.getConnection();
  try {
    await connection.query("SET FOREIGN_KEY_CHECKS=0");
    for (const table of RESET_TABLES) await connection.query(`TRUNCATE TABLE \`${table}\``);
    await connection.query("SET FOREIGN_KEY_CHECKS=1");
  } finally {
    connection.release();
  }
  const id = (result: any) => Number(result[0].insertId);
  adminId = id(await db.insert(users).values({ name: "Synthetische beheerder", email: "admin@synthetic.invalid", role: "admin", isActive: true }));
  existingAccountId = id(await db.insert(users).values({ name: "Bestaand account", email: "bestaand.account@synthetic.invalid", role: "user", isActive: true }));
  const otherUser = id(await db.insert(users).values({ name: "Andere eigenaar", email: "andere.eigenaar@synthetic.invalid", role: "user", isActive: true }));
  const otherCustomer = id(await db.insert(customers).values({ userId: otherUser, type: "particulier", firstName: "Andere", lastName: "Eigenaar", email: "andere.eigenaar@synthetic.invalid", isActive: true, createdBy: adminId }));
  const otherProperty = id(await db.insert(properties).values({
    customerId: otherCustomer, ...CONFLICT_ADDRESS, normalizedAddressKey: normalizeAddressKey(CONFLICT_ADDRESS),
    addressSource: "import", addressValidationStatus: "unvalidated", status: "concept", createdByRole: "migration", createdByUserId: adminId, isActive: true,
  }));
  await db.insert(propertyMembers).values({ propertyId: otherProperty, userId: otherUser, role: "owner", status: "active", confirmedBy: adminId, confirmedAt: new Date() });
}

const SEED = { users: 3, customers: 1, properties: 1, propertyMembers: 1, maintenanceIssues: 0, lines: 0, bindings: 0, invitations: 0, emailLogs: 0 };
const opts = () => ({ mode: "synthetic_test" as const, actorUserId: adminId });

describeMysql("VV-2026-007 historical import — persistent MySQL test database", () => {
  beforeAll(async () => {
    if (TEST_URL === process.env.DATABASE_URL) throw new Error("Testdatabase mag niet de projectdatabase zijn.");
    const parsed = new URL(TEST_URL!);
    if (parsed.hostname !== "127.0.0.1" || !isIsolatedImportTestDatabase(parsed.pathname.slice(1))) {
      throw new Error("Alleen een loopback *_import_test-database is toegestaan.");
    }
    pool = mysql.createPool({ uri: TEST_URL!, connectionLimit: 4 });
    db = drizzle(pool) as unknown as Db;
    await migrate(db as any, { migrationsFolder: path.resolve(import.meta.dirname, "../drizzle/migrations") });
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
  });

  beforeEach(async () => {
    await resetAndSeed();
  });

  it("imports five synthetic customers: new customer/property, double-offered, claim conflict, history and existing account", async () => {
    const result = await runHistoricalImport(db, run1Csv(), opts());
    const byId = Object.fromEntries(result.customers.map((c) => [c.sourceAccountId, c]));

    expect(result.status).toBe("completed_with_rejections");
    expect(byId["SYN-001"]).toMatchObject({ outcome: "created", newLines: 1, duplicateLinesInFile: 1, sourceRecorded: 1 });
    expect(byId["SYN-003"]).toMatchObject({ outcome: "rejected", reason: "identity_conflict_other_source", userId: null });
    expect(byId["SYN-004"]).toMatchObject({ outcome: "rejected", reason: "property_claim_conflict", userId: null });
    expect(byId["SYN-005"]).toMatchObject({ outcome: "created", newLines: 7, maintenanceCreated: 2, needsReview: 2, sourceRecorded: 3 });
    expect(byId["SYN-006"]).toMatchObject({ outcome: "rejected", reason: "identity_conflict_existing_account" });
    expect(result.totals).toEqual({ customers: 5, rejected: 3, newLines: 8, replayedLines: 0, maintenanceCreated: 2, needsReview: 2 });
    expect(result).toMatchObject({ accountsActivated: 0, emailsSent: 0, providerCalls: 0 });

    expect(await counts()).toEqual({ ...SEED, users: 5, customers: 3, properties: 3, propertyMembers: 3, maintenanceIssues: 2, lines: 8, bindings: 2 });

    // Chain: user -> customer -> property -> propertyMembers(active owner) -> maintenance.
    for (const account of ["SYN-001", "SYN-005"]) {
      const c = byId[account]!;
      const user = (await db.select().from(users).where(eq(users.id, c.userId!)))[0]!;
      expect(user).toMatchObject({ isActive: false, passwordHash: null, role: "user", loginMethod: "historical_import" });
      const customer = (await db.select().from(customers).where(eq(customers.id, c.customerId!)))[0]!;
      expect(customer.userId).toBe(user.id);
      expect(c.propertyIds).toHaveLength(1);
      const property = (await db.select().from(properties).where(eq(properties.id, c.propertyIds[0]!)))[0]!;
      expect(property).toMatchObject({ customerId: customer.id, addressSource: "import", status: "concept" });
      const members = await db.select().from(propertyMembers).where(eq(propertyMembers.propertyId, property.id));
      expect(members).toEqual([expect.objectContaining({ userId: user.id, role: "owner", status: "active" })]);
    }

    // Persistent source lineage, including offers, invoices and completion reports.
    const lines = await db.select().from(historicalImportLines).where(eq(historicalImportLines.sourceAccountId, "SYN-005"));
    expect(lines.map((l) => `${l.documentId}:${l.sourceLineId}:${l.disposition}`).sort()).toEqual([
      "CMP-005:1:work_projected", "CMP-005:2:work_projected", "CMP-005:3:needs_review", "CMP-005:4:needs_review",
      "INV-005:1:source_recorded", "OFF-005:1:source_recorded", "OFF-005:2:source_recorded",
    ]);
    for (const line of lines) {
      expect(line.evidenceSha256).toMatch(/^[a-f0-9]{64}$/);
      expect(line.propertyId).toBe(byId["SYN-005"]!.propertyIds[0]);
      expect(Boolean(line.maintenanceIssueId)).toBe(line.disposition === "work_projected");
    }
    const issues = await db.select().from(maintenanceIssues).where(eq(maintenanceIssues.propertyId, byId["SYN-005"]!.propertyIds[0]!));
    expect(issues).toHaveLength(2);
    for (const issue of issues) {
      expect(issue.status).toBe("uitgevoerd");
      expect(issue.executedAt).toBeInstanceOf(Date);
      expect(issue.completionEvidence).toContain("CMP-005");
      expect(issue.notes).toBeNull();
    }
    expect(issues.some((issue) => issue.description?.includes("bij benadering"))).toBe(true);

    // Rejected customers left nothing behind.
    expect(await db.select().from(users).where(like(users.email, "syn-004%"))).toHaveLength(0);
    expect(await db.select().from(properties).where(eq(properties.normalizedAddressKey, normalizeAddressKey({ postalCode: "9999 AC", houseNumber: "3" })))).toHaveLength(0);
    expect((await db.select().from(users).where(eq(users.id, existingAccountId)))[0]).toMatchObject({ isActive: true, email: "bestaand.account@synthetic.invalid" });

    const actions = (await db.select({ action: auditLog.action }).from(auditLog)).map((a) => a.action);
    expect(actions.filter((a) => a === "historical_import.customer_projected")).toHaveLength(2);
    expect(actions.filter((a) => a === "historical_import.customer_rejected")).toHaveLength(3);
    expect(actions).toContain("historical_import.run_finalized");
  }, 60_000);

  it("replays the identical file without any duplicate record", async () => {
    await runHistoricalImport(db, run1Csv(), opts());
    const before = await counts();
    const replay = await runHistoricalImport(db, run1Csv(), opts());
    expect(replay.customers.filter((c) => c.outcome === "replayed").map((c) => c.sourceAccountId).sort()).toEqual(["SYN-001", "SYN-005"]);
    expect(replay.totals).toMatchObject({ newLines: 0, replayedLines: 8, maintenanceCreated: 0, rejected: 3 });
    expect(await counts()).toEqual(before);
  }, 60_000);

  it("extends an existing customer on the existing property and refuses silently changed source lines", async () => {
    const first = await runHistoricalImport(db, run1Csv(), opts());
    const syn001 = first.customers.find((c) => c.sourceAccountId === "SYN-001")!;
    const before = await counts();
    const second = await runHistoricalImport(db, toCsv([
      row({ ...SYN001, documentId: "OFF-001", sourceLineId: "1" }),
      row({ ...SYN001, documentId: "INV-001", documentType: "invoice", sourceLineId: "1", completionState: "unknown", evidenceRole: "invoice" }),
      row({ ...SYN005, documentId: "OFF-005", sourceLineId: "1", scope: "Achteraf gewijzigde omschrijving" }),
    ]), opts());
    const byId = Object.fromEntries(second.customers.map((c) => [c.sourceAccountId, c]));
    expect(byId["SYN-001"]).toMatchObject({ outcome: "extended", userId: syn001.userId, customerId: syn001.customerId, propertyIds: syn001.propertyIds, newLines: 1, replayedLines: 1 });
    expect(byId["SYN-005"]).toMatchObject({ outcome: "rejected", reason: "source_line_changed" });
    expect(await counts()).toEqual({ ...before, lines: before.lines + 1 });
  }, 60_000);

  it.each(["user", "customer", "property", "membership", "line"] as const)(
    "rolls a customer back completely after a fault at stage %s and recovers on re-import",
    async (after) => {
      const csv = toCsv([
        row({ ...SYN001, documentId: "OFF-001", sourceLineId: "1" }),
        row({ ...SYN007, documentId: "CMP-007", documentType: "completion_report", sourceLineId: "1", completionState: "completed_claimed", evidenceRole: "completion", workDate: "2023-03-15", workDateCertainty: "exact" }),
      ]);
      await expect(runHistoricalImport(db, csv, { ...opts(), testFault: { sourceAccountId: "SYN-007", after } }))
        .rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
      expect(await db.select().from(users).where(eq(users.email, "syn-007@synthetic.invalid"))).toHaveLength(0);
      expect(await db.select().from(historicalImportCustomerBindings).where(eq(historicalImportCustomerBindings.sourceAccountId, "SYN-007"))).toHaveLength(0);
      expect(await db.select().from(properties).where(eq(properties.street, SYN007.street))).toHaveLength(0);
      expect(await db.select().from(historicalImportLines).where(eq(historicalImportLines.sourceAccountId, "SYN-007"))).toHaveLength(0);
      const failedRun = (await db.select().from(historicalImportRuns))[0]!;
      expect(failedRun.status).toBe("failed");
      expect(await counts()).toEqual({ ...SEED, users: 4, customers: 2, properties: 2, propertyMembers: 2, lines: 1, bindings: 1 });

      const retry = await runHistoricalImport(db, csv, opts());
      expect(retry.customers.map((c) => `${c.sourceAccountId}:${c.outcome}`)).toEqual(["SYN-001:replayed", "SYN-007:created"]);
      expect(await counts()).toEqual({ ...SEED, users: 5, customers: 3, properties: 3, propertyMembers: 3, maintenanceIssues: 1, lines: 2, bindings: 2 });
    },
    60_000,
  );

  it("reverts runs in reverse order only, and refuses once an imported account is activated", async () => {
    const first = await runHistoricalImport(db, run1Csv(), opts());
    const second = await runHistoricalImport(db, toCsv([
      row({ ...SYN001, documentId: "INV-001", documentType: "invoice", sourceLineId: "1", completionState: "unknown", evidenceRole: "invoice" }),
    ]), opts());
    await expect(revertHistoricalImportRun(db, first.runId, opts())).rejects.toMatchObject({ code: "CONFLICT" });

    const revertedSecond = await revertHistoricalImportRun(db, second.runId, opts());
    expect(revertedSecond.removed).toMatchObject({ lines: 1, users: 0, properties: 0 });
    const revertedFirst = await revertHistoricalImportRun(db, first.runId, opts());
    expect(revertedFirst.removed).toMatchObject({ lines: 8, users: 2, customers: 2, properties: 2, propertyMembers: 2, maintenanceIssues: 2 });
    expect(await counts()).toEqual(SEED);
    const runs = await db.select().from(historicalImportRuns).where(inArray(historicalImportRuns.id, [first.runId, second.runId]));
    expect(runs.every((r) => r.status === "reverted" && r.revertedAt instanceof Date)).toBe(true);
    await expect(revertHistoricalImportRun(db, first.runId, opts())).rejects.toMatchObject({ code: "CONFLICT" });
    const actions = (await db.select({ action: auditLog.action }).from(auditLog)).map((a) => a.action);
    expect(actions.filter((a) => a === "historical_import.run_reverted")).toHaveLength(2);

    // Re-import after revert, then activation blocks a further revert.
    const third = await runHistoricalImport(db, run1Csv(), opts());
    const imported = third.customers.find((c) => c.sourceAccountId === "SYN-001")!;
    await db.update(users).set({ isActive: true }).where(eq(users.id, imported.userId!));
    await expect(revertHistoricalImportRun(db, third.runId, opts())).rejects.toMatchObject({ code: "CONFLICT" });
  }, 90_000);

  it("keeps real imports behind the closed historical_import gate and rejects unmarked or malformed files", async () => {
    await expect(runHistoricalImport(db, run1Csv(), { mode: "real", actorUserId: adminId })).rejects.toBeInstanceOf(ReleaseGateError);
    await expect(revertHistoricalImportRun(db, 1, { mode: "real", actorUserId: adminId })).rejects.toBeInstanceOf(ReleaseGateError);
    const unmarked = run1Csv().replace(/syn-006@synthetic\.invalid|bestaand\.account@synthetic\.invalid/, "iemand@example.com");
    await expect(runHistoricalImport(db, unmarked, opts())).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(runHistoricalImport(db, "a,b\n1,2", opts())).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(runHistoricalImport(db, run1Csv(), { ...opts(), mode: "real", testFault: { sourceAccountId: "SYN-001", after: "user" } })).rejects.toBeInstanceOf(ReleaseGateError);
    expect(await db.select().from(historicalImportRuns)).toHaveLength(0);
    expect(await counts()).toEqual(SEED);
    expect(isIsolatedImportTestDatabase("comfortabel")).toBe(false);
    expect(isIsolatedImportTestDatabase("a8mtknzoqhqb2xc9nthsme")).toBe(false);
    expect(isIsolatedImportTestDatabase("comfortabel_import_test")).toBe(true);
  }, 60_000);
});
