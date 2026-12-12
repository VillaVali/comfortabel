import { count, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  customers,
  documents,
  emailLogs,
  evidenceRecords,
  invitations,
  passportDrafts,
  properties,
  propertyMembers,
  sourceImports,
  syntheticOnboardingAuthorizations,
  syntheticOnboardingCases,
  users,
} from "../drizzle/schema";
import { SPRINT7A_SYNTHETIC_TEST_BATCH } from "../shared/invoercentrum";
import { getDb } from "./db";
import {
  authorizeSprint7aSeparateRelease,
  checkSprint7aActivationReadiness,
  resetSprint7aCases,
  reviewSprint7aCase,
  seedSprint7aCases,
  sprint7aDashboard,
} from "./invoercentrumOnboarding";

const reviewer = { label: "admin_reviewer_101" };
const authorizer = { label: "admin_authorizer_202" };
const activeTables = { users, customers, properties, propertyMembers, invitations, emailLogs, documents };
const conceptTables = { sourceImports, passportDrafts, evidenceRecords };
let db: NonNullable<Awaited<ReturnType<typeof getDb>>>;
let activeBaseline: Record<keyof typeof activeTables, number>;
let conceptBaseline: Record<keyof typeof conceptTables, number>;

async function tableCounts<T extends Record<string, unknown>>(tables: T) {
  return Object.fromEntries(await Promise.all(Object.entries(tables).map(async ([key, table]) => {
    const result = await db.select({ total: count() }).from(table as any);
    return [key, Number(result[0]?.total ?? 0)];
  }))) as Record<keyof T, number>;
}

describe("Sprint 7A — vijf volledig fictieve onboardingdossiers", () => {
  beforeAll(async () => {
    db = await getDb() as NonNullable<Awaited<ReturnType<typeof getDb>>>;
    if (!db) throw new Error("Database required for Sprint 7A verification");
    await resetSprint7aCases(db, { label: "sprint7a_setup" });
    activeBaseline = await tableCounts(activeTables);
    conceptBaseline = await tableCounts(conceptTables);
  });

  afterAll(async () => {
    await resetSprint7aCases(db, { label: "sprint7a_cleanup" });
  });

  it("O01 seeds exactly dossier 001 through 005 in a private staging plane and is idempotent", async () => {
    const first = await seedSprint7aCases(db, { label: "admin_seed_1" });
    const replay = await seedSprint7aCases(db, { label: "admin_seed_2" });
    const dashboard = await sprint7aDashboard(db);
    expect(first).toMatchObject({ seeded: true, caseCount: 5, activePropertyChanged: false, emailSent: false, providerCall: false });
    expect(replay).toMatchObject({ seeded: false, caseCount: 5 });
    expect(dashboard.cases.map((item) => item.caseKey)).toEqual(["001", "002", "003", "004", "005"]);
    expect(dashboard.cases.every((item) => item.releaseStatus !== "production_gate_disabled")).toBe(true);
    expect(await tableCounts(activeTables)).toEqual(activeBaseline);
    expect(await tableCounts(conceptTables)).toEqual(conceptBaseline);
  });

  it("O02 keeps incomplete, conflicted and rejected source cases blocked before concept review", async () => {
    await expect(reviewSprint7aCase(db, { caseKey: "002", decision: "approved" }, reviewer)).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(reviewSprint7aCase(db, { caseKey: "003", decision: "approved" }, reviewer)).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(reviewSprint7aCase(db, { caseKey: "004", decision: "approved" }, reviewer)).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(authorizeSprint7aSeparateRelease(db, { caseKey: "002", reason: "independent_synthetic_review" }, authorizer)).rejects.toMatchObject({ code: "CONFLICT" });
    const dashboard = await sprint7aDashboard(db);
    expect(dashboard.cases.filter((item) => ["002", "003", "004"].includes(item.caseKey)).map((item) => item.releaseStatus))
      .toEqual(["blocked_object", "blocked_object", "blocked_source"]);
  });

  it("O03 separates human concept review from a second actor's authorization and simulated readiness", async () => {
    const review = await reviewSprint7aCase(db, { caseKey: "001", decision: "approved" }, reviewer);
    expect(review).toMatchObject({ reviewStatus: "approved", releaseStatus: "blocked_authorization", activePropertyChanged: false });
    await expect(authorizeSprint7aSeparateRelease(db, { caseKey: "001", reason: "independent_synthetic_review" }, reviewer)).rejects.toMatchObject({ code: "FORBIDDEN" });
    const authorization = await authorizeSprint7aSeparateRelease(db, { caseKey: "001", reason: "independent_synthetic_review" }, authorizer);
    expect(authorization).toMatchObject({ authorizationStatus: "granted", releaseStatus: "ready_for_separate_release", activePropertyChanged: false, emailSent: false, providerCall: false });
    const readiness = await checkSprint7aActivationReadiness(db, "001", authorizer);
    expect(readiness).toMatchObject({ readiness: "customer_activation_readiness_simulated", productionGate: "disabled", released: false, activePropertyChanged: false, customerFacingChanges: 0, invitationCount: 0 });
    expect(await tableCounts(activeTables)).toEqual(activeBaseline);
    expect(await tableCounts(conceptTables)).toEqual(conceptBaseline);
  });

  it("O04 persists rejection, blocks readiness without authorization and never creates a real activation path", async () => {
    const rejected = await reviewSprint7aCase(db, { caseKey: "005", decision: "rejected" }, reviewer);
    expect(rejected).toMatchObject({ reviewStatus: "rejected", releaseStatus: "blocked_review" });
    await expect(checkSprint7aActivationReadiness(db, "005", authorizer)).rejects.toMatchObject({ code: "FORBIDDEN" });
    const cases = await db.select().from(syntheticOnboardingCases).where(eq(syntheticOnboardingCases.testBatchKey, SPRINT7A_SYNTHETIC_TEST_BATCH));
    expect(cases.every((item) => item.conceptStatus === "inactive_concept" || item.conceptStatus === "not_created")).toBe(true);
    expect(await tableCounts(activeTables)).toEqual(activeBaseline);
  });

  it("O05 keeps authorization isolated and reset removes only Sprint 7A staging records", async () => {
    expect(await db.select().from(syntheticOnboardingAuthorizations)).toHaveLength(1);
    const reset = await resetSprint7aCases(db, authorizer);
    expect(reset).toMatchObject({ reset: true, removedCaseCount: 5, activePropertyChanged: false, emailSent: false, providerCall: false });
    expect(await db.select().from(syntheticOnboardingCases).where(eq(syntheticOnboardingCases.testBatchKey, SPRINT7A_SYNTHETIC_TEST_BATCH))).toHaveLength(0);
    expect(await db.select().from(syntheticOnboardingAuthorizations)).toHaveLength(0);
    expect(await tableCounts(activeTables)).toEqual(activeBaseline);
    expect(await tableCounts(conceptTables)).toEqual(conceptBaseline);
  });

  it("O06 has no active-data, mail or provider import path in the Sprint 7A service", () => {
    const source = readFileSync(new URL("./invoercentrumOnboarding.ts", import.meta.url), "utf8");
    expect(source).toContain("syntheticOnboardingCases");
    expect(source).not.toMatch(/\b(customers|properties|propertyMembers|invitations|documents|emailLogs)\b/);
    expect(source).not.toMatch(/processSyntheticOffer|moneybird|sendMail|sendEmail|fetch\(/);
  });
});
