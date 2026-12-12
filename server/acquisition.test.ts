import { request } from "node:http";
import { randomUUID } from "node:crypto";
import express from "express";
import cookieParser from "cookie-parser";
import { MySqlDialect } from "drizzle-orm/mysql-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CAMPAIGNS, LANDING_PAGES, getLandingPage, isLandingPageVisible,
  sanitizeAcquisitionUtm,
} from "../shared/landingPages";
import { ACQUISITION_SERVER_EVENTS } from "../drizzle/acquisitionSchema";

const { fallbackDb } = vi.hoisted(() => ({ fallbackDb: vi.fn() }));
vi.mock("./db", () => ({ getDb: fallbackDb }));
import { createSessionToken, resolveActiveSessionUser } from "./context";
import {
  createAcquisitionRouter, getAcquisitionRetentionDays, getAcquisitionStaffId,
  getAcquisitionSummary, getMetricoolConfiguration, recordAcquisitionEvent,
  type AcquisitionDb, type AcquisitionRouterOptions, type RecordAcquisitionEventInput,
} from "./acquisition";

function eventInput(patch: Partial<RecordAcquisitionEventInput> = {}): RecordAcquisitionEventInput {
  return { eventId: randomUUID(), funnelId: randomUUID(), event: "landing_page_view", pageSlug: "free-passport", campaignId: "organic", analyticsConsent: true, ...patch };
}
function fakeDatabase() {
  const rows: any[] = [];
  const insert = vi.fn(() => ({ values: vi.fn(async (row: any) => {
    if (rows.some(existing => existing.eventId === row.eventId || (existing.funnelId === row.funnelId && existing.event === row.event))) {
      throw Object.assign(new Error("synthetic duplicate"), { code: "ER_DUP_ENTRY", errno: 1062 });
    }
    rows.push(row);
    return [{ affectedRows: 1, insertId: rows.length }];
  }) }));
  const execute = vi.fn(async (_query: unknown) => [[], []]);
  return { rows, insert, execute, db: { insert, execute } as unknown as AcquisitionDb };
}
async function probe(options: AcquisitionRouterOptions, path: string, method = "GET", body?: unknown, cookie?: string) {
  const app = express();
  app.use(cookieParser());
  app.use("/api/acquisition", createAcquisitionRouter(options));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const port = (server.address() as { port: number }).port;
  try {
    return await new Promise<{ status: number; text: string; headers: Record<string, any>; json: any }>((resolve, reject) => {
      const req = request({ host: "127.0.0.1", port, path: `/api/acquisition${path}`, method,
        headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}) } }, res => {
        let text = "";
        res.on("data", chunk => { text += chunk; });
        res.on("end", () => {
          let json: any; try { json = JSON.parse(text); } catch { /* HTML/empty response */ }
          resolve({ status: res.statusCode!, text, headers: res.headers, json });
        });
      });
      req.on("error", reject);
      req.end(body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body));
    });
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
}

beforeEach(() => {
  fallbackDb.mockReset();
  fallbackDb.mockImplementation(() => { throw Error("unexpected runtime DB access"); });
  vi.stubEnv("METRICOOL_ENABLED", "false");
  vi.stubEnv("METRICOOL_TRACKER_HASH", "");
  vi.stubEnv("ACQUISITION_RETENTION_DAYS", "90");
  vi.stubEnv("ACQUISITION_PREVIEW", "true");
  vi.stubEnv("NODE_ENV", "test");
});
afterEach(() => vi.unstubAllEnvs());
const anonymous = async () => null;
const admin = async () => ({ id: 7, role: "admin" as const, isActive: true });

describe("content-only registry and strict UTM", () => {
  it("publishes the exact first landing copy, five USPs and optional consents", () => {
    const page = getLandingPage("free-passport", { preview: true, environment: "test" })!;
    expect(page).toMatchObject({ id: "free-passport", slug: "free-passport", path: "/activeer", status: "published", title: "Jouw woning. Alles geregeld.",
      subtitle: "Alle belangrijke informatie over jouw woning overzichtelijk op één plek. Ontdek het gratis WoningPaspoort van Comfortabel®.",
      cta: { label: "Activeer mijn gratis WoningPaspoort" }, form: { marketingConsent: "optional", analyticsConsent: "optional-default-off" } });
    expect(page.usps).toHaveLength(5);
    expect(CAMPAIGNS.map(campaign => campaign.id)).toEqual(["inner-circle", "instagram", "facebook", "patrick", "manon", "villa-vali", "qr", "referrals", "organic"]);
    expect(Object.isFrozen(LANDING_PAGES)).toBe(true);
    expect(Object.isFrozen(page.form.fields)).toBe(true);
    expect(getLandingPage("activeer")).toBeUndefined();
  });
  it("never exposes drafts by default, in production or on implicit preview", () => {
    const draft = { ...LANDING_PAGES[0], status: "draft" as const };
    expect(getLandingPage("free-passport")?.status).toBe("published");
    expect(getLandingPage("free-passport", { preview: true, environment: "production" })?.status).toBe("published");
    expect(isLandingPageVisible(draft)).toBe(false);
    expect(isLandingPageVisible(draft, { environment: "development" })).toBe(false);
    expect(isLandingPageVisible(draft, { environment: "production", preview: true })).toBe(false);
    expect(isLandingPageVisible(draft, { environment: "test", preview: true })).toBe(true);
    expect(isLandingPageVisible(draft, { environment: "development", preview: true })).toBe(true);
  });
  it.each(["missing", "../activeer", "free-passport\n", "a@b.invalid", "free-passport?token=x", "free-passport#email"]) ("rejects unknown/unsafe page %s", slug => {
    expect(getLandingPage(slug)).toBeUndefined();
  });
  it("keeps exact registry values only and strips arbitrary safe-looking PII slugs", () => {
    expect(sanitizeAcquisitionUtm({ utm_source: "instagram", utm_medium: "social", utm_campaign: "instagram", utm_content: "story", email: "private@example.invalid" }))
      .toEqual({ source: "instagram", medium: "social", campaign: "instagram", content: "story" });
    expect(sanitizeAcquisitionUtm({ source: "jane-doe", medium: "1234-ab", campaign: "street-12", content: "private@example.invalid", token: "secret", referrer: "private" })).toEqual({});
    expect(sanitizeAcquisitionUtm({ source: ["instagram"], campaign: "instagram\n", content: "story?email=x" })).toEqual({});
    expect(sanitizeAcquisitionUtm({ source: "instagram", utm_source: "facebook" })).toEqual({});
    expect(sanitizeAcquisitionUtm(new URLSearchParams("utm_source=instagram&utm_source=facebook&utm_campaign=qr&utm_content=qr"))).toEqual({ campaign: "qr", content: "qr" });
  });
});

describe("actual Express acquisition boundary", () => {
  it("serves approved content but never lets a preview query open unknown pages or events", async () => {
    const fake = fakeDatabase();
    const options = { db: fake.db, resolveSession: anonymous };
    vi.stubEnv("ACQUISITION_PREVIEW", "false");
    expect((await probe(options, "/pages/free-passport?preview=true")).status).toBe(200);
    expect((await probe(options, "/pages/unknown-draft?preview=true")).status).toBe(404);
    expect((await probe(options, "/events", "POST", eventInput({ pageSlug: "unknown-draft" }))).status).toBe(400);
    vi.stubEnv("ACQUISITION_PREVIEW", "true");
    vi.stubEnv("NODE_ENV", "production");
    expect((await probe(options, "/pages/free-passport?preview=true")).status).toBe(200);
    expect((await probe(options, "/pages/unknown-draft?preview=true")).status).toBe(404);
    expect((await probe(options, "/events", "POST", eventInput({ pageSlug: "unknown-draft" }))).status).toBe(400);
    expect(fake.insert).not.toHaveBeenCalled();
  });
  it("returns published page config and noindex 404 for an unknown slug", async () => {
    const r = await probe({ db: null, resolveSession: anonymous }, "/pages/free-passport");
    expect(r.status).toBe(200); expect(r.json.slug).toBe("free-passport");
    expect(r.headers["referrer-policy"]).toBe("no-referrer");
    const missing = await probe({ db: null }, "/pages/missing?preview=true");
    expect(missing.status).toBe(404); expect(missing.headers["x-robots-tag"]).toContain("noindex");
    expect(fallbackDb).not.toHaveBeenCalled();
  });
  it("requires an authenticated active session, returns no user PII", async () => {
    const r = await probe({ db: null, resolveSession: anonymous }, "/session?staffId=7&role=admin");
    expect(r.status).toBe(401);
    const resident = await probe({ db: null, resolveSession: async () => ({ id: 1, isActive: true, role: "user" }) }, "/session");
    expect(resident.json).toEqual({ authenticated: true, assistedAllowed: false });
    const inactive = await probe({ db: null, resolveSession: async () => ({ id: 7, isActive: false, role: "admin" }) }, "/session");
    expect(inactive.status).toBe(401);
  });
  it.each(["comfortabel_employee", "manager", "admin"] as const)("allows assisted mode only for active %s", async role => {
    const r = await probe({ db: null, resolveSession: async () => ({ id: 12, role, isActive: true }) }, "/session");
    expect(r.json).toEqual({ authenticated: true, assistedAllowed: true });
  });
  it("checks a real signed cookie against the active DB account and rejects a forged signature", async () => {
    vi.stubEnv("COMFORTABEL_SESSION_SECRET", "synthetic-session-secret-32-bytes-not-production");
    fallbackDb.mockResolvedValue({ select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ id: 14, role: "comfortabel_employee", isActive: true }] }) }) }) });
    const token = await createSessionToken(14);
    const signed = await probe({ db: null, resolveSession: resolveActiveSessionUser }, "/session", "GET", undefined, `mc_session=${token}`);
    expect(signed.json.assistedAllowed).toBe(true);
    const forged = await probe({ db: null, resolveSession: resolveActiveSessionUser }, "/session", "GET", undefined, `mc_session=${token.slice(0, -4)}fake`);
    expect(forged.status).toBe(401);
    fallbackDb.mockResolvedValue({ select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ id: 14, role: "admin", isActive: false }] }) }) }) });
    expect((await probe({ db: null, resolveSession: resolveActiveSessionUser }, "/session", "GET", undefined, `mc_session=${token}`)).status).toBe(401);
  });
  it.each([undefined, false])("records nothing without analytics consent %s, including no session or DB work", async analyticsConsent => {
    const fake = fakeDatabase(); const resolver = vi.fn(anonymous);
    const r = await probe({ db: fake.db, resolveSession: resolver }, "/events", "POST", eventInput({ analyticsConsent }));
    expect(r.status).toBe(202); expect(r.json.reason).toBe("consent_required");
    expect(fake.insert).not.toHaveBeenCalled(); expect(resolver).not.toHaveBeenCalled();
  });
  it.each(ACQUISITION_SERVER_EVENTS)("cannot forge the server-only stage %s", async event => {
    const fake = fakeDatabase();
    const r = await probe({ db: fake.db, resolveSession: anonymous }, "/events", "POST", eventInput({ event }));
    expect(r.status).toBe(400); expect(fake.rows).toHaveLength(0);
  });
  it("deduplicates a stage by funnel, even with a different event UUID; later stages remain independent", async () => {
    const fake = fakeDatabase(); const options = { db: fake.db, resolveSession: anonymous };
    const input = eventInput();
    expect((await probe(options, "/events", "POST", input)).json.recorded).toBe(true);
    expect((await probe(options, "/events", "POST", { ...input, eventId: randomUUID(), campaignId: "facebook" })).json.duplicate).toBe(true);
    expect((await probe(options, "/events", "POST", { ...input, eventId: randomUUID(), event: "activation_started" })).json.recorded).toBe(true);
    expect(fake.rows).toHaveLength(2); expect(fake.rows[0].campaignId).toBe("organic");
  });
  it("rejects body/query staff attribution and PII; trusted active cookie alone sets staffId", async () => {
    const fake = fakeDatabase();
    const resolveSession = vi.fn(async token => token === "staff-cookie" ? { id: 42, role: "manager" as const, isActive: true } : null);
    const options = { db: fake.db, resolveSession };
    expect((await probe(options, "/events", "POST", { ...eventInput(), staffId: 9 })).status).toBe(400);
    expect((await probe(options, "/events?staffId=9", "POST", eventInput())).status).toBe(400);
    expect((await probe(options, "/events", "POST", { ...eventInput(), email: "private@example.invalid", address: "private street" })).status).toBe(400);
    const good = await probe(options, "/events", "POST", eventInput({ utm: { source: "instagram", medium: "social", content: "story" } }), "mc_session=staff-cookie");
    expect(good.status).toBe(202); expect(fake.rows).toHaveLength(1);
    expect(fake.rows[0]).toMatchObject({ staffId: 42, utmSource: "instagram" });
    expect(Object.keys(fake.rows[0]).sort()).toEqual(["campaignId", "event", "eventId", "funnelId", "pageSlug", "staffId", "utmContent", "utmMedium", "utmSource"].sort());
    expect(resolveSession).toHaveBeenCalledWith("staff-cookie");
  });
  it.each([{ eventId: "bad" }, { funnelId: "bad" }, { pageSlug: "missing" }, { campaignId: "jane-doe" }, { utm: { campaign: "facebook" } }, { analyticsConsent: "true" }])("rejects malformed/unregistered input %j", async patch => {
    const fake = fakeDatabase();
    const r = await probe({ db: fake.db, resolveSession: anonymous }, "/events", "POST", { ...eventInput(), ...patch });
    expect(r.status).toBe(400); expect(fake.rows).toHaveLength(0);
    expect(r.text).not.toContain("jane-doe");
  });
  it("returns safe errors for unavailable DB, bad JSON, oversized input or storage errors", async () => {
    const options = { db: null, resolveSession: anonymous };
    expect((await probe(options, "/events", "POST", eventInput())).status).toBe(503);
    expect((await probe(options, "/events", "POST", "{broken-json")).status).toBe(400);
    expect((await probe(options, "/events", "POST", { payload: "x".repeat(6000) })).status).toBe(413);
    const fake = fakeDatabase(); fake.insert.mockImplementation(() => { throw Error("private@example.invalid token=secret"); });
    const r = await probe({ db: fake.db, resolveSession: anonymous }, "/events", "POST", eventInput());
    expect(r.status).toBe(503); expect(r.text).not.toMatch(/private|token|secret/);
  });
});

describe("trusted server facts, bounded aggregation and admin access", () => {
  it.each(ACQUISITION_SERVER_EVENTS)("accepts consented trusted %s through the exported helper only", async event => {
    const fake = fakeDatabase(); const input = eventInput({ event });
    expect(await recordAcquisitionEvent(fake.db, input)).toEqual({ recorded: true, duplicate: false });
    expect(await recordAcquisitionEvent(fake.db, { ...input, eventId: randomUUID() })).toEqual({ recorded: false, duplicate: true });
    expect(fake.rows[0].staffId).toBeNull();
  });
  it("server facts remain consent-gated and never accept a resident/inactive staff identity", async () => {
    const fake = fakeDatabase();
    expect(await recordAcquisitionEvent(fake.db, eventInput({ event: "activation_confirmed", analyticsConsent: false }))).toMatchObject({ reason: "consent_required" });
    expect(fake.insert).not.toHaveBeenCalled();
    expect(getAcquisitionStaffId({ id: 9, role: "user", isActive: true })).toBeNull();
    expect(getAcquisitionStaffId({ id: 9, role: "admin", isActive: false })).toBeNull();
    expect(getAcquisitionStaffId({ id: -1, role: "admin", isActive: true })).toBeNull();
    expect(getAcquisitionStaffId({ id: 9, role: "admin", isActive: true })).toBe(9);
  });
  it("summarizes aggregates using exactly one bounded GROUP BY query, including zero campaigns", async () => {
    const fake = fakeDatabase();
    fake.execute.mockResolvedValue([[{ pageSlug: "free-passport", campaignId: "instagram", staffId: 42, event: "landing_page_view", count: "5", email: "private@example.invalid" },
      { pageSlug: "free-passport", campaignId: "organic", staffId: null, event: "activation_confirmed", count: "2" }], []] as any);
    const summary = await getAcquisitionSummary(fake.db, 30, new Date("2026-12-12T12:00:00Z"));
    expect(summary.totals.landing_page_view).toBe(5); expect(summary.totals.activation_confirmed).toBe(2);
    expect(summary.byEmployee).toEqual([{ staffId: 42, totals: { ...summary.byEmployee[0].totals, landing_page_view: 5 } }]);
    expect(summary.byCampaign).toHaveLength(9); expect(summary.pages[0].totals.activation_confirmed).toBe(2);
    expect(JSON.stringify(summary)).not.toMatch(/private@|"email"/);
    expect(fake.execute).toHaveBeenCalledTimes(1);
    const query = new MySqlDialect().sqlToQuery(fake.execute.mock.calls[0][0] as any);
    expect(query.sql).toMatch(/COUNT\(\*\)/); expect(query.sql).toMatch(/GROUP BY/);
    expect(query.sql).toMatch(/`createdAt` >= \?/); expect(query.sql).toMatch(/`createdAt` <= \?/);
    expect(query.params).toEqual(["2026-11-12 12:00:00", "2026-12-12 12:00:00"]);
  });
  it("requires active admin, not manager/employee/resident; auth runs before DB", async () => {
    const fake = fakeDatabase();
    expect((await probe({ db: fake.db, resolveSession: anonymous }, "/admin/summary")).status).toBe(401);
    for (const role of ["user", "comfortabel_employee", "manager"] as const) {
      expect((await probe({ db: fake.db, resolveSession: async () => ({ id: 1, role, isActive: true }) }, "/admin/summary?role=admin")).status).toBe(403);
    }
    expect(fake.execute).not.toHaveBeenCalled();
    const r = await probe({ db: fake.db, resolveSession: admin }, "/admin/summary?days=90");
    expect(r.status).toBe(200); expect(r.json.metricool.status).toBe("disabled"); expect(r.json.totals.landing_page_view).toBe(0);
  });
  it.each(["days=91", "days=0", "days=-1", "days=1.5", "days=30&days=90", "days=all", "email=private@example.invalid"]) ("rejects unbounded/private admin queries %s", async query => {
    const fake = fakeDatabase();
    expect((await probe({ db: fake.db, resolveSession: admin }, `/admin/summary?${query}`)).status).toBe(400);
    expect(fake.execute).not.toHaveBeenCalled();
  });
  it("caps configured retention without claiming a scheduler; excludes windows beyond configured maximum", async () => {
    expect(getAcquisitionRetentionDays({ ACQUISITION_RETENTION_DAYS: "365" })).toBe(90);
    expect(getAcquisitionRetentionDays({ ACQUISITION_RETENTION_DAYS: "0" })).toBe(1);
    expect(getAcquisitionRetentionDays({ ACQUISITION_RETENTION_DAYS: "bad" })).toBe(90);
    vi.stubEnv("ACQUISITION_RETENTION_DAYS", "14");
    const fake = fakeDatabase();
    expect((await probe({ db: fake.db, resolveSession: admin }, "/admin/summary?days=30")).status).toBe(400);
    expect((await probe({ db: fake.db, resolveSession: admin }, "/admin/summary")).json.window.days).toBe(14);
  });
});

describe("optional Metricool neutral frame, never a raw page tracker", () => {
  it("is disabled by default, rejects missing/invalid hashes, and never accesses DB", async () => {
    expect((await probe({ db: null }, "/metricool/free-passport")).status).toBe(404);
    vi.stubEnv("METRICOOL_ENABLED", "true");
    expect(getMetricoolConfiguration().status).toBe("missing_or_invalid_hash");
    for (const hash of ["", "private@example.invalid", "0".repeat(32) + "\n", '<script>alert(1)</script>']) {
      vi.stubEnv("METRICOOL_TRACKER_HASH", hash);
      expect((await probe({ db: null }, "/metricool/free-passport")).status).toBe(404);
    }
    expect(fallbackDb).not.toHaveBeenCalled();
  });
  it("serves only a clean neutral URL with response-enforced opaque sandbox and consent handshake", async () => {
    vi.stubEnv("METRICOOL_ENABLED", "true"); vi.stubEnv("METRICOOL_TRACKER_HASH", "a".repeat(32));
    expect((await probe({ db: null }, "/metricool/missing")).status).toBe(404);
    expect((await probe({ db: null }, "/metricool/free-passport?token=private")).status).toBe(400);
    const r = await probe({ db: null }, "/metricool/free-passport");
    expect(r.status).toBe(200);
    expect(r.headers["content-security-policy"]).toContain("sandbox allow-scripts;");
    expect(r.headers["content-security-policy"]).not.toContain("allow-same-origin");
    expect(r.headers["content-security-policy"]).toContain("https://tracker.metricool.com/resources/be.js");
    expect(r.headers["referrer-policy"]).toBe("no-referrer");
    expect(r.headers["cache-control"]).toBe("no-store");
    expect(r.headers["x-robots-tag"]).toContain("noindex");
    // Inspect delivered response contract; tests do NOT load/run the remote JS.
    expect(r.text).toContain('event.source !== window.parent');
    expect(r.text).toContain('event.data.analyticsConsent !== true');
    expect(r.text).toContain('location.search || location.hash || document.referrer');
    expect(r.text).toContain('window.beTracker.t({ hash: "' + "a".repeat(32) + '" })');
    expect(r.text).toContain('/api/acquisition/metricool/free-passport');
    expect(r.text).not.toContain('<script src=');
    expect(fallbackDb).not.toHaveBeenCalled();
  });
});
