import { request as httpRequest, type Server } from "node:http";
import { createHmac, randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName } from "drizzle-orm";
import type { Express } from "express";
import { MySqlDialect } from "drizzle-orm/mysql-core";

const { fallbackDb, externalMail } = vi.hoisted(() => ({ fallbackDb: vi.fn(), externalMail: vi.fn() }));
// Only external adapters are replaced; actual app, routers, parsers, session
// signatures, service authorization, quota middleware and Moneybird HMAC run.
vi.mock("./db", () => ({ getDb: fallbackDb }));
vi.mock("./email", () => ({ sendEmailVerificationEmail: externalMail }));
import { createApplication } from "./index";
import { createSessionToken, verifySessionToken, type SessionUser } from "./context";
import { signQuickActivateAddress } from "./quickActivate";
import { REGISTRATION_PRIVACY_VERSION, REGISTRATION_TERMS_VERSION } from "../shared/registrationContract";
import { quickActivateRequests } from "../drizzle/quickActivateSchema";
import { users } from "../drizzle/schema";
import { createBoundedQuota } from "./quickActivateRateLimit";

const running: Server[] = [];
const address = { street: "Synthetische Teststraat", houseNumber: "1", houseLetter: null, addition: null,
  postalCode: "1234 AB", city: "Teststad", bagObjectId: "SYN-OBJECT", bagNumberDesignationId: "SYN-NUMMER", source: "bag" as const };
const staff = (id: number, patch: Partial<SessionUser> = {}): SessionUser => ({ id, name: "Synthetisch", email: "staff@synthetisch.invalid",
  role: "comfortabel_employee", isActive: true, createdAt: new Date(), updatedAt: new Date(), lastSignedIn: null, ...patch });
const requestBody = async (patch: Record<string, unknown> = {}) => ({ addressToken: await signQuickActivateAddress(address),
  firstName: "Test", lastName: "Bewoner", email: "bewoner@synthetisch.invalid", termsAccepted: true,
  privacyVersion: REGISTRATION_PRIVACY_VERSION, termsVersion: REGISTRATION_TERMS_VERSION,
  requestKey: randomUUID(), mode: "assisted", residentConsent: true, ...patch });
const eventBody = () => ({ eventId: randomUUID(), funnelId: randomUUID(), event: "landing_page_view", pageSlug: "free-passport",
  campaignId: "organic", analyticsConsent: true });

async function listen(app: Express) {
  const server = app.listen(0, "127.0.0.1"); running.push(server);
  await new Promise<void>(resolve => server.once("listening", resolve));
  const port = (server.address() as { port: number }).port;
  return async (path: string, body: unknown, headers: Record<string, string> = {}) => {
    const raw = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === "string" ? body : JSON.stringify(body));
    return new Promise<{ status: number; headers: import("node:http").IncomingHttpHeaders; text: string; body: any }>((resolve, reject) => {
      const req = httpRequest({ host: "127.0.0.1", port, path, method: "POST", headers: {
        "Content-Type": "application/json", "Content-Length": String(raw.length), Connection: "close", ...headers,
      } }, res => {
        const chunks: Buffer[] = [];
        res.on("data", chunk => chunks.push(Buffer.from(chunk)));
        res.on("end", () => { const text = Buffer.concat(chunks).toString(); let parsed: unknown;
          try { parsed = JSON.parse(text); } catch { /* Moneybird intentionally returns plain status text. */ }
          resolve({ status: res.statusCode!, headers: res.headers, text, body: parsed }); });
      });
      req.on("error", reject); req.end(raw);
    });
  };
}
function adapters() {
  const database = vi.fn(async () => ({ transaction: vi.fn(async () => { throw Error("SYNTHETIC_DB_SENTINEL"); }) }));
  const lookupAddress = vi.fn(async () => []);
  const sendVerification = vi.fn(async () => ({ success: true }));
  const resolveSession = vi.fn(async (_token: string | undefined): Promise<SessionUser | null> => null);
  const insert = vi.fn(() => ({ values: vi.fn(async () => [{ insertId: 1 }]) }));
  const app = createApplication({ quickActivate: { db: database, lookupAddress, sendVerification, resolveSession,
    appOrigin: "https://comfortabel.example" }, acquisition: { db: { insert, execute: vi.fn() } as any, resolveSession } });
  return { app, database, lookupAddress, sendVerification, resolveSession, insert };
}
const signedResolver = (roles: Map<number, SessionUser>) => vi.fn(async (token: string | undefined) => {
  const parsed = token ? await verifySessionToken(token) : null;
  return parsed ? roles.get(parsed.userId) ?? null : null;
});
const cookie = async (id: number) => ({ Cookie: `mc_session=${await createSessionToken(id)}` });

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "test"); vi.stubEnv("TEST_ISOLATED", "true"); vi.stubEnv("QUICK_ACTIVATE_ENABLED", "true");
  vi.stubEnv("QUICK_ACTIVATE_PILOT_AUTHORIZED", "false");
  vi.stubEnv("ACQUISITION_PREVIEW", "true"); vi.stubEnv("QUICK_ACTIVATE_PREVIEW", "false");
  vi.stubEnv("QUICK_ACTIVATE_SIGNING_SECRET", "synthetic-only-address-signing-secret-32-chars");
  vi.stubEnv("COMFORTABEL_SESSION_SECRET", "synthetic-only-session-signing-secret-32-chars");
  vi.stubEnv("BILLING_V2_ENABLED", "false");
  fallbackDb.mockReset().mockImplementation(() => { throw Error("RUNTIME_DB_FORBIDDEN"); });
  externalMail.mockReset().mockImplementation(() => { throw Error("EXTERNAL_MAIL_FORBIDDEN"); });
});
afterEach(async () => {
  await Promise.all(running.splice(0).map(server => new Promise<void>(resolve => server.close(() => resolve()))));
  expect(fallbackDb).not.toHaveBeenCalled(); expect(externalMail).not.toHaveBeenCalled();
  vi.unstubAllEnvs(); vi.restoreAllMocks();
});

describe("Quick Activate release safety on real local HTTP application", () => {
  it.each(["/api/acquisition/events", "/api/quick-activate/address", "/api/quick-activate/requests", "/api/quick-activate/confirm"])
  ("returns sanitized malformed JSON 400 at actual mount %s", async path => {
    const a = adapters(), post = await listen(a.app);
    const result = await post(path, '{"SYNTHETIC_PRIVATE_BODY":');
    expect(result.status).toBe(400); expect(result.body.code).toBe("INVALID_JSON");
    expect(result.headers["content-type"]).toContain("application/json");
    expect(result.text).not.toMatch(/SYNTHETIC_PRIVATE_BODY|SyntaxError|stack|node_modules|<html/i);
    expect(a.database).not.toHaveBeenCalled(); expect(a.insert).not.toHaveBeenCalled(); expect(a.lookupAddress).not.toHaveBeenCalled();
  });
  it.each([["/api/acquisition/events", 4096], ["/api/quick-activate/address", 16384],
    ["/api/quick-activate/requests", 16384], ["/api/quick-activate/confirm", 16384]] as const)
  ("enforces own body limit at actual mount %s", async (path, limit) => {
    const a = adapters(), post = await listen(a.app);
    const result = await post(path, JSON.stringify({ SYNTHETIC_PRIVATE_BODY: "x".repeat(limit) }));
    expect(result.status).toBe(413); expect(result.body.code).toBe("PAYLOAD_TOO_LARGE");
    expect(result.text).not.toMatch(/SYNTHETIC_PRIVATE_BODY|PayloadTooLarge|stack|node_modules|<html/i);
    expect(a.database).not.toHaveBeenCalled(); expect(a.insert).not.toHaveBeenCalled(); expect(a.lookupAddress).not.toHaveBeenCalled();
  });
  it("accepts acquisition input for validation but closes Quick Activate before domain validation, not 413", async () => {
    const a = adapters(), post = await listen(a.app);
    expect((await post("/api/acquisition/events", JSON.stringify({ pad: "x".repeat(3900) }))).status).toBe(400);
    expect((await post("/api/quick-activate/requests", JSON.stringify({ pad: "x".repeat(16000) }))).status).toBe(503);
  });
  it.each(["quarantine", "restore", "invalid"])("quarantine mode %s wins before parsing or any adapters", async mode => {
    const a = adapters();
    const app = createApplication({ restoreMode: mode as any, quickActivate: { db: a.database,
      lookupAddress: a.lookupAddress, resolveSession: a.resolveSession, sendVerification: a.sendVerification },
      acquisition: { db: { insert: a.insert, execute: vi.fn() } as any, resolveSession: a.resolveSession } });
    const post = await listen(app);
    for (const path of ["/api/acquisition/events", "/api/quick-activate/address", "/api/quick-activate/requests",
      "/api/quick-activate/confirm", "/api/webhooks/moneybird"]) {
      const result = await post(path, '{"SYNTHETIC_PRIVATE_BODY":' + "x".repeat(20000));
      expect(result.status).toBe(503); expect(result.body.error).toBe("PRIVACY_RESTORE_QUARANTINE");
    }
    expect(a.database).not.toHaveBeenCalled(); expect(a.resolveSession).not.toHaveBeenCalled();
    expect(a.insert).not.toHaveBeenCalled(); expect(a.lookupAddress).not.toHaveBeenCalled(); expect(a.sendVerification).not.toHaveBeenCalled();
  });
  it.each([false, true])("general flag does not authorize forwarded HTTPS with trust=%s", async trust => {
    const a = adapters(); a.app.set("trust proxy", trust); const post = await listen(a.app);
    const result = await post("/api/quick-activate/confirm", { token: "a".repeat(96) }, { Host: "mijncomfortabel.nl", Origin: "https://mijncomfortabel.nl", "X-Forwarded-Proto": "https" });
    expect(result.status).toBe(503); expect(result.body.code).toBe("QUICK_ACTIVATE_DISABLED");
    expect(a.database).not.toHaveBeenCalled(); expect(a.resolveSession).not.toHaveBeenCalled(); expect(result.headers["set-cookie"]).toBeUndefined();
  });
  it("retains existing app trust=1 without treating it as ingress proof", () => { expect(adapters().app.get("trust proxy")).toBe(1); });
  it.each(["test", "production"])("loopback never bypasses closed pilot policy in %s", async environment => {
    vi.stubEnv("NODE_ENV", environment); const a = adapters(); const post = await listen(a.app);
    expect((await post("/api/quick-activate/confirm", { token: "a".repeat(96) }, { Host: "localhost" })).body.code).toBe("QUICK_ACTIVATE_DISABLED");
    expect(a.database).not.toHaveBeenCalled(); expect(a.resolveSession).not.toHaveBeenCalled();
  });
  it("events retain 60/min/IP and reject before JSON/session/DB with Retry-After", async () => {
    const a = adapters(); a.app.set("trust proxy", false); const post = await listen(a.app);
    for (let i = 0; i < 60; i++) expect((await post("/api/acquisition/events", eventBody())).status).toBe(202);
    const result = await post("/api/acquisition/events", '{"SYNTHETIC_PRIVATE_BODY":', { "X-Forwarded-For": "198.51.100.50" });
    expect(result.status).toBe(429); expect(result.body.code).toBe("RATE_LIMITED"); expect(Number(result.headers["retry-after"])).toBeGreaterThan(0);
    expect(a.insert).toHaveBeenCalledTimes(60); expect(a.resolveSession).toHaveBeenCalledTimes(60); expect(result.text).not.toContain("SYNTHETIC_PRIVATE_BODY");
  });
  it.each(["/api/quick-activate/address", "/api/quick-activate/confirm"])("preserves 20/IP/15min preparse cap while closed at %s", async path => {
    const a = adapters(), post = await listen(a.app);
    for (let i = 0; i < 20; i++) expect((await post(path, "{}")).status).toBe(503);
    const result = await post(path, '{"SYNTHETIC_PRIVATE_BODY":');
    expect(result.status).toBe(429); expect(result.body.code).toBe("RATE_LIMITED"); expect(Number(result.headers["retry-after"])).toBeGreaterThan(0);
    expect(a.database).not.toHaveBeenCalled(); expect(a.lookupAddress).not.toHaveBeenCalled(); expect(a.resolveSession).not.toHaveBeenCalled();
  });
  it.each(["anonymous", "forged", "resident", "inactive", "staff"])("%s cannot turn staff access into participant authorization", async kind => {
    const roles = new Map([[10, staff(10, { role: "user" })], [11, staff(11, { isActive: false })], [12, staff(12)]]);
    const resolveSession = signedResolver(roles), db = { transaction: vi.fn(async () => { throw Error("MUST_NOT_EXECUTE"); }) };
    const post = await listen(createApplication({ quickActivate: { db, resolveSession } }));
    const headers = kind === "anonymous" ? {} : kind === "forged" ? { Cookie: "mc_session=pretend-admin", "X-Staff-Id": "99" } : await cookie(kind === "resident" ? 10 : kind === "inactive" ? 11 : 12);
    const result = await post("/api/quick-activate/requests", await requestBody(), headers);
    expect(result.status).toBe(503); expect(result.body.code).toBe("QUICK_ACTIVATE_DISABLED"); expect(resolveSession).not.toHaveBeenCalled(); expect(db.transaction).not.toHaveBeenCalled();
  });
  it("body/query/header actor cannot reopen pilot or access account data", async () => {
    const a = adapters(), post = await listen(a.app);
    const result = await post("/api/quick-activate/requests?actorId=9", await requestBody({ actorId: 9, role: "admin" }), { "X-Staff-Id": "9" });
    expect(result.status).toBe(503); expect(a.database).not.toHaveBeenCalled(); expect(a.resolveSession).not.toHaveBeenCalled(); expect(a.sendVerification).not.toHaveBeenCalled();
  });
  it("100/IP preauth cap remains independent of staff identities and closed policy", async () => {
    const a = adapters(), post = await listen(a.app);
    for (let i = 0; i < 100; i++) expect((await post("/api/quick-activate/requests", {})).status).toBe(503);
    const result = await post("/api/quick-activate/requests", '{"SYNTHETIC_PRIVATE_BODY":', await cookie(35));
    expect(result.status).toBe(429); expect(result.body.code).toBe("RATE_LIMITED"); expect(a.database).not.toHaveBeenCalled(); expect(a.resolveSession).not.toHaveBeenCalled();
  });
  it("preserves signed Moneybird raw bytes with whitespace, UTF8 and >16kb payload", async () => {
    // Synthetic env values only; irrelevant action prevents DB/provider work.
    vi.stubEnv("MONEYBIRD_PILOT_ENABLED", "true"); vi.stubEnv("MONEYBIRD_ADMINISTRATION_ID", "1");
    vi.stubEnv("MONEYBIRD_PILOT_EMAIL", "pilot@synthetisch.invalid"); vi.stubEnv("MONEYBIRD_PILOT_CONTACT_ID", "4");
    vi.stubEnv("MONEYBIRD_DIGITAL_PRODUCT_ID", "2"); vi.stubEnv("MONEYBIRD_API_TOKEN", "synthetic-not-a-provider-token");
    vi.stubEnv("MONEYBIRD_WEBHOOK_SECRET", "synthetic-only-webhook-secret");
    const raw = Buffer.from('{\n "administration_id":"1", "entity_type":"SalesInvoice", "entity_id":"3", "action":"ignored_synthetic",\n'
      + ' "entity":{"contact_id":"4"}, "pad":"' + "é".repeat(9000) + '"\n}\n');
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = createHmac("sha256", "synthetic-only-webhook-secret").update(timestamp + ".").update(raw).digest("hex");
    const post = await listen(adapters().app);
    const headers = { "Moneybird-Signature": `t=${timestamp},v1=${signature}` };
    expect((await post("/api/webhooks/moneybird", raw, headers)).status).toBe(200);
    // Same parsed object, different bytes must fail the original signature.
    expect((await post("/api/webhooks/moneybird", JSON.stringify(JSON.parse(raw.toString())), headers)).status).toBe(401);
  });
});

describe("Bounded quota storage and expiration", () => {
  it("fails closed on storage capacity, does not evict live keys, resets expired windows", () => {
    let now = 1_000; vi.spyOn(Date, "now").mockImplementation(() => now);
    const headers = new Map<string, string>(); const res = { setHeader: (key: string, value: string) => headers.set(key, value),
      status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() } as any;
    const quota = createBoundedQuota(60_000, 2, 2);
    expect(quota("a", res)).toBe(true); expect(quota("b", res)).toBe(true); expect(quota("c", res)).toBe(false);
    expect(quota("a", res)).toBe(true); expect(quota("a", res)).toBe(false); expect(headers.get("Retry-After")).toBe("60");
    now += 60_000; expect(quota("c", res)).toBe(true); expect(quota("a", res)).toBe(true);
  });
});
