import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertIsolatedTestDatabaseUrl, createIsolatedTestPool } from "./test/isolatedDatabaseGuard";
import { getAcquisitionSummary, recordAcquisitionEvent, type AcquisitionDb, type RecordAcquisitionEventInput } from "./acquisition";

/** Opt-in ONLY. Parent runs after isolated migration/configuration approval:
 * NODE_ENV=test TEST_ISOLATED=true ACQUISITION_DB_TEST=true
 * ACQUISITION_PREVIEW=true TEST_DATABASE_URL=mysql://...@127.0.0.1/...
 * DATABASE_URL and DRIZZLE_DATABASE_URL MUST be unset. Never a production DSN.
 * No users, mail, providers, existing business tables or production APIs touched.
 */
const enabled = process.env.ACQUISITION_DB_TEST === "true";
const describeDb = enabled ? describe : describe.skip;

describeDb("acquisition: real guarded MySQL durability and aggregate integration", () => {
  let pool: ReturnType<typeof createIsolatedTestPool> | undefined;
  let db: AcquisitionDb;
  const ownFunnels = Array.from({ length: 8 }, () => randomUUID());
  const makeInput = (funnelIndex: number, patch: Partial<RecordAcquisitionEventInput> = {}): RecordAcquisitionEventInput => {
    const eventId = randomUUID();
    return { eventId, funnelId: ownFunnels[funnelIndex], event: "landing_page_view", pageSlug: "free-passport", campaignId: "instagram", analyticsConsent: true, ...patch };
  };
  beforeAll(async () => {
    // Guard before any connection factory; never fall back to runtime getDb().
    const config = assertIsolatedTestDatabaseUrl(process.env.TEST_DATABASE_URL);
    if (process.env.ACQUISITION_PREVIEW !== "true") throw Error("Explicit acquisition preview required for draft synthetic fixtures");
    pool = createIsolatedTestPool(config.url);
    const { drizzle } = await import("drizzle-orm/mysql2");
    db = drizzle(pool);
    // The parent applies the reviewed migration before opting in. No DDL here.
    const [columns]: any = await pool.query("SHOW COLUMNS FROM acquisitionEvents");
    expect(columns.map((column: any) => column.Field)).toEqual(["id", "eventId", "funnelId", "event", "pageSlug", "campaignId", "utmSource", "utmMedium", "utmContent", "staffId", "createdAt"]);
  });
  afterAll(async () => {
    if (!pool) return;
    try {
      // Delete exactly this run's synthetic UUID namespace; no TRUNCATE/reset.
      await pool.execute(`DELETE FROM acquisitionEvents WHERE funnelId IN (${ownFunnels.map(() => "?").join(",")})`, ownFunnels);
    } finally { await pool.end(); }
  });

  it("stores consented minimal events and deduplicates funnel+stage after reconnect", async () => {
    const first = makeInput(0);
    expect(await recordAcquisitionEvent(db, first)).toEqual({ recorded: true, duplicate: false });
    const { drizzle } = await import("drizzle-orm/mysql2");
    const secondDb = drizzle(pool!);
    expect(await recordAcquisitionEvent(secondDb, makeInput(0))).toEqual({ recorded: false, duplicate: true });
    const [rows]: any = await pool!.execute("SELECT eventId,funnelId,event,campaignId,staffId FROM acquisitionEvents WHERE funnelId=?", [ownFunnels[0]]);
    expect(rows).toHaveLength(1); expect(rows[0].eventId).toBe(first.eventId); expect(rows[0].staffId).toBeNull();
  });
  it("does not overwrite original attribution when a duplicate changes campaign or staff", async () => {
    expect(await recordAcquisitionEvent(db, makeInput(1, { campaignId: "qr" }))).toMatchObject({ recorded: true });
    expect(await recordAcquisitionEvent(db, makeInput(1, { campaignId: "facebook", sessionUser: { id: 70001, role: "admin", isActive: true } }))).toMatchObject({ duplicate: true });
    const [rows]: any = await pool!.execute("SELECT campaignId,staffId FROM acquisitionEvents WHERE funnelId=?", [ownFunnels[1]]);
    expect(rows).toEqual([{ campaignId: "qr", staffId: null }]);
  });
  it("keeps separate trusted server stages, no account or request PII", async () => {
    expect(await recordAcquisitionEvent(db, makeInput(2, { event: "registration_submitted", sessionUser: { id: 70002, role: "manager", isActive: true } }))).toMatchObject({ recorded: true });
    expect(await recordAcquisitionEvent(db, makeInput(2, { event: "activation_confirmed", sessionUser: { id: 70002, role: "manager", isActive: true } }))).toMatchObject({ recorded: true });
    const [rows]: any = await pool!.execute("SELECT event,staffId FROM acquisitionEvents WHERE funnelId=? ORDER BY event", [ownFunnels[2]]);
    expect(rows).toHaveLength(2); expect(rows.every((row: any) => row.staffId === 70002)).toBe(true);
    const [columns]: any = await pool!.query("SHOW COLUMNS FROM acquisitionEvents");
    expect(columns.map((column: any) => column.Field)).toEqual(["id", "eventId", "funnelId", "event", "pageSlug", "campaignId", "utmSource", "utmMedium", "utmContent", "staffId", "createdAt"]);
  });
  it("consent-off stores no row and unique event IDs cannot be replayed into a new funnel", async () => {
    expect(await recordAcquisitionEvent(db, makeInput(3, { analyticsConsent: false }))).toMatchObject({ reason: "consent_required" });
    const [none]: any = await pool!.execute("SELECT id FROM acquisitionEvents WHERE funnelId=?", [ownFunnels[3]]); expect(none).toHaveLength(0);
    const first = makeInput(4);
    expect(await recordAcquisitionEvent(db, first)).toMatchObject({ recorded: true });
    expect(await recordAcquisitionEvent(db, { ...first, funnelId: ownFunnels[5] })).toMatchObject({ duplicate: true });
    const [replay]: any = await pool!.execute("SELECT id FROM acquisitionEvents WHERE funnelId=?", [ownFunnels[5]]); expect(replay).toHaveLength(0);
  });
  it("bounded SQL summary excludes older-than-90-days and future records", async () => {
    await recordAcquisitionEvent(db, makeInput(6, { event: "passport_completed", campaignId: "villa-vali" }));
    await recordAcquisitionEvent(db, makeInput(7, { event: "subscription_started", campaignId: "villa-vali" }));
    await pool!.execute("UPDATE acquisitionEvents SET createdAt=DATE_SUB(UTC_TIMESTAMP(), INTERVAL 91 DAY) WHERE funnelId=?", [ownFunnels[6]]);
    await pool!.execute("UPDATE acquisitionEvents SET createdAt=DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 DAY) WHERE funnelId=?", [ownFunnels[7]]);
    const now = new Date();
    const summary = await getAcquisitionSummary(db, 90, now);
    const from = new Date(now.getTime() - 90 * 86_400_000).toISOString().slice(0, 19).replace("T", " ");
    const to = now.toISOString().slice(0, 19).replace("T", " ");
    const [rows]: any = await pool!.execute("SELECT event,COUNT(*) AS count FROM acquisitionEvents WHERE createdAt>=? AND createdAt<=? GROUP BY event", [from, to]);
    for (const event of Object.keys(summary.totals)) expect(summary.totals[event as keyof typeof summary.totals]).toBe(Number(rows.find((row: any) => row.event === event)?.count ?? 0));
    expect(summary.byEmployee.find(employee => employee.staffId === 70002)?.totals.activation_confirmed).toBeGreaterThanOrEqual(1);
    expect(summary.byCampaign).toHaveLength(9);
  });
});
