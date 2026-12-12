import { afterEach, describe, expect, it, vi } from "vitest";
import { once } from "node:events";
import { request } from "node:http";
const forbiddenDb = vi.hoisted(() => vi.fn(() => { throw new Error("UNEXPECTED_DATABASE_ACCESS"); }));
vi.mock("./db", () => ({ getDb: forbiddenDb }));
vi.mock("./privacyRestore", async importOriginal => ({ ...await importOriginal<any>(), configurePrivacyRestoreRuntime: vi.fn(), privacyRestoreRuntime: () => undefined }));
vi.mock("resend", () => ({ Resend: class { emails = { send: () => { throw new Error("EXTERNAL_EMAIL_FORBIDDEN"); } }; } }));
import { createApplication } from "./index";

async function probe(options: Parameters<typeof createApplication>[0], path: string, method = "GET", body?: string) {
  const server = createApplication(options).listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = (server.address() as any).port;
  try { return await new Promise<{ status: number; body: string }>((resolve, reject) => {
    const r = request({ host: "127.0.0.1", port, path, method, headers: body === undefined ? {} : { "Content-Type": "application/json" } }, res => {
      let text = ""; res.on("data", b => text += b); res.on("end", () => resolve({ status: res.statusCode!, body: text }));
    }); r.on("error", reject); r.end(body);
  }); } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
}
afterEach(() => { forbiddenDb.mockClear(); vi.unstubAllEnvs(); });
describe("Execution003 actual application API boundary", () => {
  for (const [path, method] of [["/api/auth/login", "POST"], ["/api/auth/me", "GET"], ["/api/upload", "POST"], ["/api/partner", "POST"], ["/api/webhooks/moneybird", "POST"], ["/api/reports", "GET"], ["/api/chat", "POST"], ["/api/trpc/subscriptions.moneybirdPilotAvailable", "GET"], ["/api/trpc/subscriptions.reconcileBilling", "POST"]]) {
    it(`startup restore quarantines ${method} ${path} before any DB/provider`, async () => {
      const r = await probe({ restoreMode: "restore" }, path, method); expect(r.status).toBe(503); expect(JSON.parse(r.body).error).toBe("PRIVACY_RESTORE_QUARANTINE"); expect(forbiddenDb).not.toHaveBeenCalled();
    });
  }
  it("non-sensitive build identity stays reachable in quarantine", async () => {
    expect((await probe({ restoreMode: "quarantine" }, "/api/build-info")).status).toBe(200); expect(forbiddenDb).not.toHaveBeenCalled();
  });
  it("invalid trusted startup mode fails closed", async () => {
    expect((await probe({ restoreMode: "invalid" as any }, "/api/webhooks/moneybird", "POST")).status).toBe(503);
  });
  it("a normal-mode service cannot bypass an explicit startup restore mode", async () => {
    expect((await probe({ restoreMode: "restore", privacyRestoreService: { accessDecision: async () => ({ open: true }) } as any }, "/api/auth/me")).status).toBe(503);
  });
  it("configured journal quarantine also blocks a normal-mode replica", async () => {
    expect((await probe({ privacyRestoreService: { accessDecision: async () => ({ open: false, code: "RESTORE_QUARANTINED" }) } as any }, "/api/auth/me")).status).toBe(503);
  });
  it("normal mode retains zero-byte Moneybird handshake without any DB", async () => {
    vi.stubEnv("BILLING_V2_ENABLED", "false"); expect((await probe({}, "/api/webhooks/moneybird", "POST")).status).toBe(200); expect(forbiddenDb).not.toHaveBeenCalled();
  });
  it("anonymous account readiness is unauthorized", async () => {
    expect((await probe({}, "/api/trpc/subscriptions.moneybirdPilotAvailable")).status).toBe(401); expect(forbiddenDb).not.toHaveBeenCalled();
  });
  it("anonymous bounded reconciliation is unauthorized", async () => {
    expect((await probe({}, "/api/trpc/subscriptions.reconcileBilling", "POST", '{"json":{"limit":1}}')).status).toBe(401); expect(forbiddenDb).not.toHaveBeenCalled();
  });
  it("administrative restore path cannot bypass authentication", async () => {
    const options = { restoreMode: "restore" as const, restoreAdminOrigin: "https://synthetic.invalid", privacyRestoreService: { accessDecision: async () => ({ open: false }) } as any };
    expect((await probe(options, "/api/privacy-restore-admin/unquarantine", "POST", "{}")).status).toBe(503); expect(forbiddenDb).not.toHaveBeenCalled();
  });
});
