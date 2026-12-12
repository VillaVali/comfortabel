import { randomBytes } from "node:crypto";
import { Router, json, type Request } from "express";
import { sql } from "drizzle-orm";
import type { MySql2Database } from "drizzle-orm/mysql2";
import { z } from "zod";
import {
  CAMPAIGNS, LANDING_PAGES, getLandingPage, isCampaignId,
  sanitizeAcquisitionUtm, type AcquisitionUtm, type CampaignId,
} from "../shared/landingPages";
import {
  ACQUISITION_CLIENT_EVENTS, ACQUISITION_EVENT_NAMES, acquisitionEvents,
  type AcquisitionEventName,
} from "../drizzle/acquisitionSchema";
import { getDb } from "./db";
import { COOKIE_NAME, resolveActiveSessionUser, type SessionUser } from "./context";
import { createBoundedIpRateLimit } from "./quickActivateRateLimit";

export type AcquisitionDb = Pick<MySql2Database, "insert" | "execute">;
export type AcquisitionSessionUser = Pick<SessionUser, "id" | "role" | "isActive">;
export type AcquisitionSessionResolver = (token: string | undefined) => Promise<AcquisitionSessionUser | null>;

/** Explicit nonproduction deployment preview only; unknown env fails closed. */
export function getAcquisitionLandingPage(slug: unknown) {
  const environment = process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test" ? process.env.NODE_ENV : "production";
  return getLandingPage(slug, { preview: process.env.ACQUISITION_PREVIEW === "true", environment });
}

/** This is a SERVER integration contract, not a public request body. The caller
 * must supply sessionUser only from resolveActiveSessionUser (or a transaction's
 * verified active session); never copy body/query staffId, employeeId or roles.
 * Consent remains required even for server-owned conversion facts. Keep this
 * analytics projection separate from essential activation/billing persistence.
 */
export interface RecordAcquisitionEventInput {
  eventId: string;
  funnelId: string;
  event: AcquisitionEventName;
  pageSlug: string;
  campaignId?: CampaignId;
  utm?: AcquisitionUtm;
  analyticsConsent?: boolean;
  sessionUser?: AcquisitionSessionUser | null;
}
export type RecordAcquisitionEventResult =
  | { recorded: true; duplicate: false }
  | { recorded: false; duplicate: true }
  | { recorded: false; duplicate: false; reason: "consent_required" | "database_unavailable" };

const eventSchema = z.object({
  eventId: z.uuid(),
  funnelId: z.uuid(),
  event: z.enum(ACQUISITION_EVENT_NAMES),
  pageSlug: z.string().min(1).max(64),
  campaignId: z.string().min(1).max(32).optional(),
  utm: z.object({
    source: z.string().max(64).optional(),
    medium: z.string().max(64).optional(),
    campaign: z.string().max(64).optional(),
    content: z.string().max(64).optional(),
  }).strict().optional(),
  analyticsConsent: z.boolean().optional(),
}).strict();
const clientEventSchema = eventSchema.extend({ event: z.enum(ACQUISITION_CLIENT_EVENTS) });

export class AcquisitionInputError extends Error {
  readonly code = "ACQUISITION_INPUT_INVALID";
  constructor() { super("ACQUISITION_INPUT_INVALID"); this.name = "AcquisitionInputError"; }
}

/** Explicitly active staff only; the return value is the sole allowed identifier. */
export function getAcquisitionStaffId(user: AcquisitionSessionUser | null | undefined): number | null {
  return user?.isActive === true && Number.isSafeInteger(user.id) && user.id > 0 && user.id <= 2_147_483_647 &&
    ["comfortabel_employee", "manager", "admin"].includes(user.role) ? user.id : null;
}

export async function recordAcquisitionEvent(
  db: AcquisitionDb | null | undefined,
  input: RecordAcquisitionEventInput,
): Promise<RecordAcquisitionEventResult> {
  // No storage or URL/UTM processing before an explicit boolean opt-in.
  if (input?.analyticsConsent !== true) return { recorded: false, duplicate: false, reason: "consent_required" };
  const { sessionUser, ...eventInput } = input;
  const parsed = eventSchema.safeParse(eventInput);
  if (!parsed.success) throw new AcquisitionInputError();
  const data = parsed.data;
  const page = getAcquisitionLandingPage(data.pageSlug);
  const utm = sanitizeAcquisitionUtm(data.utm);
  const campaignId = data.campaignId ?? utm.campaign ?? page?.campaignId;
  if (!page || !isCampaignId(campaignId) || !page.campaignIds.includes(campaignId) ||
      (utm.campaign !== undefined && utm.campaign !== campaignId)) throw new AcquisitionInputError();
  if (!db) return { recorded: false, duplicate: false, reason: "database_unavailable" };
  // Projection deliberately does not spread a caller-provided object into DB.
  try {
    await db.insert(acquisitionEvents).values({
      eventId: data.eventId.toLowerCase(),
      funnelId: data.funnelId.toLowerCase(),
      event: data.event,
      pageSlug: page.slug,
      campaignId,
      utmSource: utm.source ?? null,
      utmMedium: utm.medium ?? null,
      utmContent: utm.content ?? null,
      staffId: getAcquisitionStaffId(sessionUser),
    });
    return { recorded: true, duplicate: false };
  } catch (error: unknown) {
    // Drizzle wraps a mysql error in cause; inspect codes only. No log/message,
    // SQL dump, request object, PII or original cause reaches the caller.
    const e = error as { code?: unknown; errno?: unknown; cause?: { code?: unknown; errno?: unknown } } | null;
    if (e?.code === "ER_DUP_ENTRY" || e?.errno === 1062 || e?.cause?.code === "ER_DUP_ENTRY" || e?.cause?.errno === 1062) {
      return { recorded: false, duplicate: true };
    }
    throw new Error("ACQUISITION_STORAGE_FAILED");
  }
}

export const ACQUISITION_MAX_RETENTION_DAYS = 90;
/** Configuration caps operational retention, but does NOT claim a job exists. */
export function getAcquisitionRetentionDays(env: NodeJS.ProcessEnv = process.env): number {
  const value = env.ACQUISITION_RETENTION_DAYS;
  if (!value || !/^[0-9]{1,3}(?![\s\S])/.test(value)) return ACQUISITION_MAX_RETENTION_DAYS;
  return Math.min(90, Math.max(1, Number(value)));
}

type Counts = Record<AcquisitionEventName, number>;
function emptyCounts(): Counts {
  return Object.fromEntries(ACQUISITION_EVENT_NAMES.map(event => [event, 0])) as Counts;
}
export function getMetricoolConfiguration(env: NodeJS.ProcessEnv = process.env) {
  const enabled = env.METRICOOL_ENABLED === "true";
  const configured = typeof env.METRICOOL_TRACKER_HASH === "string" && /^[a-fA-F0-9]{32}(?![\s\S])/.test(env.METRICOOL_TRACKER_HASH);
  return {
    enabled: enabled && configured,
    configured,
    status: !enabled ? "disabled" as const : configured ? "configured" as const : "missing_or_invalid_hash" as const,
    consentRequired: true,
    mode: "isolated-iframe" as const,
    utmAccuracy: "first-party-only" as const,
    limitation: "Metricool sees the neutral frame URL, not campaign UTM or funnel conversions. Its provider receives the visitor IP. First-party aggregates are authoritative; no live connection is verified here.",
  };
}

/** A single bounded-time GROUP BY SQL, not event-row loading or N+1 queries. */
export async function getAcquisitionSummary(db: AcquisitionDb, days: number, now = new Date()) {
  if (!Number.isInteger(days) || days < 1 || days > getAcquisitionRetentionDays() || !Number.isFinite(now.getTime())) throw new AcquisitionInputError();
  const from = new Date(now.getTime() - days * 86_400_000);
  const toSqlDate = (date: Date) => date.toISOString().slice(0, 19).replace("T", " ");
  const result = await db.execute(sql`
    SELECT ${acquisitionEvents.pageSlug} AS pageSlug,
           ${acquisitionEvents.campaignId} AS campaignId,
           ${acquisitionEvents.staffId} AS staffId,
           ${acquisitionEvents.event} AS event, COUNT(*) AS count
    FROM ${acquisitionEvents}
    WHERE ${acquisitionEvents.createdAt} >= ${toSqlDate(from)}
      AND ${acquisitionEvents.createdAt} <= ${toSqlDate(now)}
    GROUP BY ${acquisitionEvents.pageSlug}, ${acquisitionEvents.campaignId},
             ${acquisitionEvents.staffId}, ${acquisitionEvents.event}
  `);
  const totals = emptyCounts();
  const byCampaign = CAMPAIGNS.map(campaign => ({ campaignId: campaign.id, totals: emptyCounts() }));
  const pages = LANDING_PAGES.map(page => ({ slug: page.slug, pageSlug: page.slug, title: page.title, status: page.status, path: page.path, totals: emptyCounts() }));
  const employees = new Map<number, { staffId: number; totals: Counts }>();
  const rows = Array.isArray(result) && Array.isArray(result[0]) ? result[0] : [];
  for (const raw of rows as unknown as { pageSlug: string; campaignId: string; staffId: number | null; event: AcquisitionEventName; count: number | string }[]) {
    const page = pages.find(page => page.pageSlug === raw.pageSlug);
    const campaign = byCampaign.find(campaign => campaign.campaignId === raw.campaignId);
    const count = Number(raw.count);
    if (!page || !campaign || !ACQUISITION_EVENT_NAMES.includes(raw.event) || !Number.isSafeInteger(count) || count < 0) continue;
    totals[raw.event] += count;
    page.totals[raw.event] += count;
    campaign.totals[raw.event] += count;
    if (Number.isSafeInteger(raw.staffId) && raw.staffId! > 0 && raw.staffId! <= 2_147_483_647) {
      const staffId = raw.staffId!;
      const employee = employees.get(staffId) ?? { staffId, totals: emptyCounts() };
      employee.totals[raw.event] += count;
      employees.set(staffId, employee);
    }
  }
  return {
    window: { days, from: from.toISOString(), to: now.toISOString() },
    totals, pages, campaigns: CAMPAIGNS, byCampaign,
    byEmployee: Array.from(employees.values()).sort((a, b) => a.staffId - b.staffId),
    metricool: getMetricoolConfiguration(),
    retention: { maxDays: getAcquisitionRetentionDays(), cleanup: "operator-required" as const },
  };
}

export interface AcquisitionRouterOptions {
  db?: AcquisitionDb | null;
  resolveSession?: AcquisitionSessionResolver;
}

/** Parent mounts after cookie-parser at /api/acquisition. No import-time DB or
 * network access. Resolve active signed cookies; never use headers/query/body
 * identities. Optional DB/session dependencies make real HTTP tests local-only.
 * Draft preview requires ACQUISITION_PREVIEW=true AND NODE_ENV=development/test;
 * query preview flags cannot bypass the trusted deployment setting.
 */
export function createAcquisitionRouter(options: AcquisitionRouterOptions = {}) {
  const router = Router();
  const resolveSession = options.resolveSession ?? resolveActiveSessionUser;
  const database = () => options.db !== undefined ? Promise.resolve(options.db) : getDb();
  const activeSession = async (req: Request) => {
    const token: unknown = req.cookies?.[COOKIE_NAME];
    try {
      const user = await resolveSession(typeof token === "string" ? token : undefined);
      return user?.isActive === true && Number.isSafeInteger(user.id) && user.id > 0 ? user : null;
    } catch { return null; }
  };
  router.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    next();
  });

  router.get("/metricool-config", (_req, res) => {
    const configuration = getMetricoolConfiguration();
    // No owner hash, credentials, page URL or visitor data in public config.
    res.json({ enabled: configuration.enabled, consentRequired: true, mode: configuration.mode });
  });

  router.get("/pages/:slug", (req, res) => {
    const page = getAcquisitionLandingPage(req.params.slug);
    if (!page) { res.setHeader("X-Robots-Tag", "noindex, nofollow"); res.status(404).json({ error: "LANDING_PAGE_NOT_FOUND" }); return; }
    if (page.status === "draft") res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.json(page);
  });

  router.get("/session", async (req, res) => {
    const user = await activeSession(req);
    if (!user) { res.status(401).json({ error: "ACQUISITION_AUTHENTICATION_REQUIRED" }); return; }
    res.json({ authenticated: true, assistedAllowed: getAcquisitionStaffId(user) !== null });
  });

  router.get("/admin/summary", async (req, res) => {
    const user = await activeSession(req);
    if (!user) { res.status(401).json({ error: "ACQUISITION_AUTHENTICATION_REQUIRED" }); return; }
    if (user.role !== "admin") { res.status(403).json({ error: "ACQUISITION_ADMIN_REQUIRED" }); return; }
    const keys = Object.keys(req.query);
    const daysValue = req.query.days ?? String(Math.min(30, getAcquisitionRetentionDays()));
    if (keys.some(key => key !== "days") || typeof daysValue !== "string" || !/^[0-9]{1,2}(?![\s\S])/.test(daysValue) || Number(daysValue) < 1 || Number(daysValue) > getAcquisitionRetentionDays()) {
      res.status(400).json({ error: "ACQUISITION_WINDOW_INVALID" }); return;
    }
    try {
      const db = await database();
      if (!db) { res.status(503).json({ error: "ACQUISITION_DATABASE_UNAVAILABLE" }); return; }
      res.json(await getAcquisitionSummary(db, Number(daysValue)));
    } catch { res.status(503).json({ error: "ACQUISITION_SUMMARY_UNAVAILABLE" }); }
  });

  router.post("/events", createBoundedIpRateLimit(60_000, 60), json({ limit: "4kb", strict: true }), async (req, res) => {
    const parsed = clientEventSchema.safeParse(req.body);
    if (!parsed.success || Object.keys(req.query).length) { res.status(400).json({ error: "ACQUISITION_EVENT_INVALID" }); return; }
    if (parsed.data.analyticsConsent !== true) { res.status(202).json({ recorded: false, duplicate: false, reason: "consent_required" }); return; }
    // Explicit allowlisting is separate from parse: never echo attacker values.
    const page = getAcquisitionLandingPage(parsed.data.pageSlug);
    if (!page || (parsed.data.campaignId !== undefined && !isCampaignId(parsed.data.campaignId))) {
      res.status(400).json({ error: "ACQUISITION_EVENT_INVALID" }); return;
    }
    try {
      const user = await activeSession(req);
      const result = await recordAcquisitionEvent(await database(), {
        ...parsed.data,
        campaignId: parsed.data.campaignId as CampaignId | undefined,
        utm: sanitizeAcquisitionUtm(parsed.data.utm),
        sessionUser: user,
      });
      res.status("reason" in result && result.reason === "database_unavailable" ? 503 : 202).json(result);
    } catch (error) {
      res.status(error instanceof AcquisitionInputError ? 400 : 503).json({ error: error instanceof AcquisitionInputError ? "ACQUISITION_EVENT_INVALID" : "ACQUISITION_STORAGE_UNAVAILABLE" });
    }
  });

  router.get("/metricool/:pageSlug", (req, res) => {
    const page = getAcquisitionLandingPage(req.params.pageSlug);
    if (!page || !getMetricoolConfiguration().enabled) { res.status(404).end(); return; }
    // Fail closed rather than redirecting a sensitive URL through a tracker.
    if (Object.keys(req.query).length) { res.status(400).end(); return; }
    const nonce = randomBytes(18).toString("base64");
    const hash = process.env.METRICOOL_TRACKER_HASH!;
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    // Response-enforced sandbox remains opaque even if the parent forgets its
    // iframe sandbox attribute. No same-origin, forms, popups or navigation.
    res.setHeader("Content-Security-Policy", `sandbox allow-scripts; default-src 'none'; script-src 'nonce-${nonce}' https://tracker.metricool.com/resources/be.js; img-src https://tracker.metricool.com/c3po.jpg; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'`);
    res.type("html").send(`<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>Acquisitiemeting</title></head><body><script nonce="${nonce}">
(function () {
  "use strict";
  var expectedPath = "/api/acquisition/metricool/${page.slug}";
  // URL fragments never reach Express. Check again inside the isolated frame.
  if (window === window.parent || location.pathname !== expectedPath || location.search || location.hash || document.referrer) return;
  var loaded = false;
  window.addEventListener("message", function (event) {
    // Parent sends only this constant message AFTER explicit analytics consent,
    // only on the campaign page. Do not accept payloads, origin strings or UTM.
    if (loaded || event.source !== window.parent || !event.data || event.data.type !== "comfortabel:analytics-consent" || event.data.analyticsConsent !== true || Object.keys(event.data).length !== 2) return;
    if (location.pathname !== expectedPath || location.search || location.hash || document.referrer) return;
    loaded = true;
    var script = document.createElement("script");
    script.src = "https://tracker.metricool.com/resources/be.js";
    script.referrerPolicy = "no-referrer";
    script.onload = function () { if (window.beTracker && typeof window.beTracker.t === "function") window.beTracker.t({ hash: "${hash}" }); };
    document.head.appendChild(script);
  });
  window.parent.postMessage({ type: "comfortabel:metricool-ready" }, "*");
}());
</script></body></html>`);
  });
  // JSON body errors must not leak a parser exception or attacker body.
  router.use((error: unknown, _req: Request, res: import("express").Response, next: import("express").NextFunction) => {
    const status = (error as { status?: unknown } | null)?.status;
    if (status === 400 || status === 413) {
      res.status(status).json({ error: "ACQUISITION_EVENT_INVALID", code: status === 413 ? "PAYLOAD_TOO_LARGE" : "INVALID_JSON" }); return;
    }
    next(error);
  });
  return router;
}

export const acquisitionRouter = createAcquisitionRouter();

/** Sources checked 2026-12-12; no script was executed or live measurement sent:
 * https://help.metricool.com/how-to-connect-your-website-or-blog-to-metricool-ejuy1
 * https://help.metricool.com/use-of-cookies-in-metricool-v5dg7
 * https://tracker.metricool.com/resources/be.js
 * beTracker.t overwrites u with document.location.href, adds ref if available,
 * then sends an Image request to c3po.jpg. Thus do NOT load it globally, on
 * auth/resident/verification pages, or on the raw public campaign URL. Frontend
 * uses src=/api/acquisition/metricool/:slug, sandbox=allow-scripts,
 * referrerPolicy=no-referrer and sends the consent message after frame-ready.
 * Withdrawing consent removes the frame; missing hash/enabled is default OFF.
 */
