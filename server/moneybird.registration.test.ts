import { createHmac } from "node:crypto";
import { once } from "node:events";
import { request, type Server } from "node:http";
import express from "express";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Fail before any network database access, irrespective of inherited env vars.
vi.mock("./db", () => ({ getDb: vi.fn(() => { throw new Error("UNEXPECTED_DATABASE_ACCESS"); }) }));
import { getDb } from "./db";
import { moneybirdRouter } from "./moneybird";

const administration = "900000000000101";
const contact = "900000000000102";
const secret = "synthetic-registration-secret";
const financialEvent = {
  administration_id: administration,
  entity_type: "SalesInvoice",
  entity_id: "900000000000103",
  action: "sales_invoice_state_changed_to_paid",
  entity: { contact_id: contact, subscription_id: "900000000000104" },
};
const nativeFetch = globalThis.fetch;

function signature(body: string) {
  const timestamp = Math.floor(Date.now() / 1000);
  return `t=${timestamp},v1=${createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")}`;
}

describe("Moneybird registration bootstrap — no database or provider access", () => {
  let server: Server;
  let url: string;
  let providerFetch: ReturnType<typeof vi.fn>;

  beforeAll(async () => {
    const app = express().use("/moneybird", moneybirdRouter);
    app.use((error: { status?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      res.sendStatus(error.status ?? 500);
    });
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing loopback address");
    url = `http://127.0.0.1:${address.port}/moneybird`;
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("MONEYBIRD_PILOT_ENABLED", "false");
    vi.stubEnv("MONEYBIRD_WEBHOOK_SECRET", "");
    providerFetch = vi.fn(() => { throw new Error("UNEXPECTED_PROVIDER_ACCESS"); });
    vi.stubGlobal("fetch", providerFetch);
  });

  afterEach(() => {
    expect(getDb).not.toHaveBeenCalled();
    expect(providerFetch).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  });

  it.each(["application/json", "application/x-www-form-urlencoded", "text/plain", undefined])(
    "acknowledges zero-byte and bootstrap metadata probes for %s, with or without signature",
    async contentType => {
      for (const body of ["", "test", "ping", JSON.stringify({ action: "test", administration_id: administration, webhook_id: "900000000000105" })]) {
        for (const signed of [false, true]) {
          const headers: Record<string, string> = {};
          if (contentType) headers["Content-Type"] = contentType;
          // Deliberately unknown signing key: a health response is not authentication.
          if (signed) headers["Moneybird-Signature"] = "t=1,v1=" + "0".repeat(64);
          expect((await nativeFetch(url, { method: "POST", headers, body: Buffer.from(body) })).status).toBe(200);
        }
      }
    },
  );

  it("acknowledges chunked bootstrap requests on the exact bytes", async () => {
    const status = await new Promise<number>((resolve, reject) => {
      const req = request(url, { method: "POST", headers: { "Transfer-Encoding": "chunked", "Moneybird-Signature": "unknown-bootstrap-signature" } }, res => {
        res.resume();
        res.on("end", () => resolve(res.statusCode ?? 0));
      });
      req.on("error", reject);
      req.write('{"administration_id":"' + administration + '",');
      req.end('"action":"test"}');
    });
    expect(status).toBe(200);
  });

  function enableSyntheticPilot() {
    vi.stubEnv("MONEYBIRD_PILOT_ENABLED", "true");
    vi.stubEnv("MONEYBIRD_ADMINISTRATION_ID", administration);
    vi.stubEnv("MONEYBIRD_DIGITAL_PRODUCT_ID", "900000000000106");
    vi.stubEnv("MONEYBIRD_API_TOKEN", "synthetic-api-token");
    vi.stubEnv("MONEYBIRD_WEBHOOK_SECRET", secret);
    vi.stubEnv("MONEYBIRD_PILOT_EMAIL", "pilot@example.test");
    vi.stubEnv("MONEYBIRD_PILOT_CONTACT_ID", contact);
    vi.stubEnv("MONEYBIRD_DIGITAL_CHECKOUT_URL", "https://mnbrd.com/s/synthetic-registration-test");
  }

  it.each([
    financialEvent,
    { action: "test", entity: financialEvent.entity },
    { action: "test", payload: financialEvent },
    { action: "test", extra: [{ payments: [{ price: "9.95" }] }] },
    { action: "sales_invoice_state_changed_to_paid", administration_id: administration },
    { action: "test", CONTACT_ID: contact },
  ])("never treats event/payment data as a registration probe: %#", async payload => {
    enableSyntheticPilot();
    const body = JSON.stringify(payload);
    for (const contentType of ["application/json", "text/plain", "application/x-www-form-urlencoded"]) {
      for (const header of [undefined, "t=1,v1=" + "0".repeat(64)]) {
        const headers: Record<string, string> = { "Content-Type": contentType };
        if (header) headers["Moneybird-Signature"] = header;
        expect((await nativeFetch(url, { method: "POST", headers, body })).status).toBe(401);
      }
    }
  });

  it("keeps financial deliveries closed without bootstrap settings", async () => {
    const body = JSON.stringify(financialEvent);
    expect((await nativeFetch(url, { method: "POST", headers: { "Content-Type": "application/json", "Moneybird-Signature": signature(body) }, body })).status).toBe(404);
  });

  it("retains valid signature verification and filters non-pilot contacts before database access", async () => {
    enableSyntheticPilot();
    const body = JSON.stringify({ ...financialEvent, entity: { ...financialEvent.entity, contact_id: "900000000000199" } });
    expect((await nativeFetch(url, { method: "POST", headers: { "Content-Type": "application/json", "Moneybird-Signature": signature(body) }, body })).status).toBe(200);
    expect((await nativeFetch(url, { method: "POST", headers: { "Content-Type": "application/json", "Moneybird-Signature": signature(body + " ") }, body })).status).toBe(401);
  });

  it("does not classify malformed JSON or large metadata objects as probes", async () => {
    enableSyntheticPilot();
    for (const body of ['{"action":"test"', "not-a-probe", JSON.stringify({ probe: "x".repeat(4096) })]) {
      expect((await nativeFetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body })).status).toBe(401);
    }
    expect((await nativeFetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: "x".repeat(256 * 1024 + 1) })).status).toBe(413);
  });
});
