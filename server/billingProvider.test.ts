import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./db", () => ({ getDb: vi.fn(() => { throw new Error("DATABASE_FORBIDDEN"); }) }));
import { getDb } from "./db";
import { billingProvider } from "./billingProvider";

const endDate = new Date("2027-01-01T00:00:00.000Z");
const url = "https://moneybird.com/api/v2/601/subscriptions/901.json";
const remote = { id: "901", administration_id: "601", contact_id: "401", product_id: "501", frequency: 1, frequency_type: "month", start_date: "2026-12-01", end_date: null, cancelled_at: null, recurring_sales_invoice_id: "902" };
const stopped = { ...remote, end_date: "2027-01-01" };
const forbiddenFetch = vi.fn(() => { throw new Error("REAL_PROVIDER_FORBIDDEN"); });
const setup = () => {
  for (const [key, value] of Object.entries({ MONEYBIRD_ADMINISTRATION_ID: "601", MONEYBIRD_DIGITAL_PRODUCT_ID: "501", MONEYBIRD_LINK_SETUP_TOKEN: "synthetic-settings", MONEYBIRD_API_TOKEN: "synthetic-invoice", MONEYBIRD_WEBHOOK_SECRET: "synthetic-secret" })) vi.stubEnv(key, value);
};
const stop = (mock: typeof fetch) => billingProvider(mock).stop("401", "901", endDate);
const assertRequest = (input: RequestInfo | URL, init: RequestInit | undefined, method: string) => {
  expect(String(input)).toBe(url);
  expect(init?.method).toBe(method);
  expect(init?.redirect).toBe("error");
  expect(init?.headers).toMatchObject({ Authorization: "Bearer synthetic-invoice", Accept: "application/json" });
  expect(init?.signal).toBeInstanceOf(AbortSignal);
  if (method === "DELETE") {
    expect(init?.headers).toMatchObject({ "Content-Type": "application/json" });
    expect(JSON.parse(String(init?.body))).toEqual({ subscription: { end_date: "2027-01-01" } });
  } else expect(init?.body).toBeUndefined();
};
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", forbiddenFetch);
  vi.stubEnv("BILLING_V2_ENABLED", "true");
  vi.stubEnv("BILLING_V2_PROVIDER_WRITES_ENABLED", "false");
  setup();
});
afterEach(() => {
  expect(getDb).not.toHaveBeenCalled();
  expect(forbiddenFetch).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("billing provider stop exact subscription resource MOCK only", () => {
  it.each([null, "2026-12-10T12:00:00.000Z", undefined]) ("confirms preexisting future end_date with cancelled_at=%j while writeflag false", async cancelled_at => {
    const mock = vi.fn<typeof fetch>().mockImplementationOnce(async (input, init) => {
      assertRequest(input, init, "GET");
      return Response.json({ ...stopped, cancelled_at });
    });
    await expect(stop(mock)).resolves.toEqual({ confirmed: true, wrote: false });
    expect(mock).toHaveBeenCalledOnce();
  });
  it.each([undefined, "false", "1", "TRUE"]) ("writeflag %j prevents DELETE on active subscription", async flag => {
    vi.stubEnv("BILLING_V2_PROVIDER_WRITES_ENABLED", flag);
    const mock = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(remote));
    await expect(stop(mock)).rejects.toThrow("BILLING_PROVIDER_WRITES_DISABLED");
    expect(mock).toHaveBeenCalledOnce();
    expect(mock.mock.calls[0][1]?.method).toBe("GET");
  });
  it.each([null, "2026-12-10T12:00:00.000Z", undefined]) ("DELETE then full exact GET readback with cancelled_at=%j", async cancelled_at => {
    vi.stubEnv("BILLING_V2_PROVIDER_WRITES_ENABLED", "true");
    let state: object = remote;
    const mock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      assertRequest(input, init, init?.method === "DELETE" ? "DELETE" : "GET");
      if (init?.method === "DELETE") { state = { ...stopped, cancelled_at }; return Response.json({}); }
      return Response.json(state);
    });
    await expect(stop(mock)).resolves.toEqual({ confirmed: true, wrote: true });
    vi.stubEnv("BILLING_V2_PROVIDER_WRITES_ENABLED", "false");
    await expect(stop(mock)).resolves.toEqual({ confirmed: true, wrote: false });
    expect(mock.mock.calls.map(([, init]) => init?.method)).toEqual(["GET", "DELETE", "GET", "GET"]);
  });
  const wrongIdentities = [
    ["administration_id", "999"], ["contact_id", "999"], ["product_id", "999"], ["id", "999"],
    ["frequency_type", "year"], ["frequency", 2], ["frequency", "1"],
  ] as const;
  it.each(wrongIdentities)("rejects preexisting stopped wrong %s=%s before DELETE", async (field, value) => {
    vi.stubEnv("BILLING_V2_PROVIDER_WRITES_ENABLED", "true");
    const mock = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ ...stopped, [field]: value }));
    await expect(stop(mock)).rejects.toThrow("BILLING_STOP_READBACK_SCOPE_INVALID");
    expect(mock).toHaveBeenCalledOnce();
  });
  it.each(wrongIdentities)("rejects post-DELETE wrong %s=%s despite exact end_date", async (field, value) => {
    vi.stubEnv("BILLING_V2_PROVIDER_WRITES_ENABLED", "true");
    const mock = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(remote)).mockResolvedValueOnce(Response.json({})).mockResolvedValueOnce(Response.json({ ...stopped, [field]: value }));
    await expect(stop(mock)).rejects.toThrow("BILLING_STOP_READBACK_SCOPE_INVALID");
    expect(mock).toHaveBeenCalledTimes(3);
  });
  it.each(["administration_id", "contact_id", "product_id", "id", "frequency_type", "frequency"])("rejects missing identity field %s", async field => {
    const mock = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ ...stopped, [field]: undefined }));
    await expect(stop(mock)).rejects.toThrow("BILLING_STOP_READBACK_SCOPE_INVALID");
    expect(mock).toHaveBeenCalledOnce();
  });
  it.each([null, "2026-12-31", "2027-01-02"]) ("rejects wrong readback end_date %j after HTTP200", async end_date => {
    vi.stubEnv("BILLING_V2_PROVIDER_WRITES_ENABLED", "true");
    const mock = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(remote)).mockResolvedValueOnce(Response.json({})).mockResolvedValueOnce(Response.json({ ...stopped, end_date }));
    await expect(stop(mock)).rejects.toThrow("BILLING_STOP_READBACK_FAILED");
    expect(mock).toHaveBeenCalledTimes(3);
  });
  it("does not treat a different preexisting stop date as idempotent confirmation", async () => {
    const mock = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ ...stopped, end_date: "2026-12-31" }));
    await expect(stop(mock)).rejects.toThrow("BILLING_PROVIDER_WRITES_DISABLED");
    expect(mock).toHaveBeenCalledOnce();
  });
  const missingResponses = [
    ["404", () => new Response(null, { status: 404 })],
    ["204", () => new Response(null, { status: 204 })],
    ["null", () => Response.json(null)],
    ["empty body", () => new Response("")],
  ] as const;
  it.each(missingResponses)("rejects initial missing readback %s without DELETE", async (_name, response) => {
    vi.stubEnv("BILLING_V2_PROVIDER_WRITES_ENABLED", "true");
    const mock = vi.fn<typeof fetch>().mockResolvedValueOnce(response());
    await expect(stop(mock)).rejects.toThrow("BILLING_STOP_READBACK_MISSING");
    expect(mock).toHaveBeenCalledOnce();
  });
  it.each(missingResponses)("rejects post-DELETE missing readback %s", async (_name, response) => {
    vi.stubEnv("BILLING_V2_PROVIDER_WRITES_ENABLED", "true");
    const mock = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(remote)).mockResolvedValueOnce(Response.json({})).mockResolvedValueOnce(response());
    await expect(stop(mock)).rejects.toThrow("BILLING_STOP_READBACK_MISSING");
    expect(mock).toHaveBeenCalledTimes(3);
  });
  it("rejects a list or empty object where the exact resource is required", async () => {
    for (const body of [[stopped], {}]) {
      const mock = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(body));
      await expect(stop(mock)).rejects.toThrow("BILLING_STOP_READBACK_SCOPE_INVALID");
      expect(mock).toHaveBeenCalledOnce();
    }
  });
  it("rejects invalid calendar end_date and invalid populated cancelled_at", async () => {
    for (const body of [{ ...stopped, end_date: "2026-02-30" }, { ...stopped, cancelled_at: "not-a-timestamp" }]) {
      const mock = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(body));
      await expect(stop(mock)).rejects.toThrow("BILLING_STOP_READBACK_SCOPE_INVALID");
    }
  });
  it("rejects initial provider HTTP failure without DELETE", async () => {
    const mock = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null, { status: 500 }));
    await expect(stop(mock)).rejects.toThrow("BILLING_STOP_READBACK_HTTP_500");
    expect(mock).toHaveBeenCalledOnce();
  });
  it("rejects DELETE failure without claiming confirmation", async () => {
    vi.stubEnv("BILLING_V2_PROVIDER_WRITES_ENABLED", "true");
    const mock = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(remote)).mockResolvedValueOnce(new Response(null, { status: 400 }));
    await expect(stop(mock)).rejects.toThrow("MONEYBIRD_SUBSCRIPTION_CANCEL_HTTP_400");
    expect(mock).toHaveBeenCalledTimes(2);
  });
  it("rejects post-DELETE network failure instead of confirming HTTP200", async () => {
    vi.stubEnv("BILLING_V2_PROVIDER_WRITES_ENABLED", "true");
    const mock = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(remote)).mockResolvedValueOnce(Response.json({})).mockRejectedValueOnce(new Error("MOCK_READBACK_OFFLINE"));
    await expect(stop(mock)).rejects.toThrow("MOCK_READBACK_OFFLINE");
  });
  it("rejects malformed contact/subscription ids before any request", async () => {
    const mock = vi.fn<typeof fetch>();
    await expect(billingProvider(mock).stop("401?x=1", "901", endDate)).rejects.toThrow("BILLING_STOP_ID_INVALID");
    await expect(billingProvider(mock).stop("401", "901/other", endDate)).rejects.toThrow("BILLING_STOP_ID_INVALID");
    expect(mock).not.toHaveBeenCalled();
  });
  it("rejects invalid end date before any request", async () => {
    const mock = vi.fn<typeof fetch>();
    await expect(billingProvider(mock).stop("401", "901", new Date(NaN))).rejects.toThrow();
    expect(mock).not.toHaveBeenCalled();
  });
  it("fails closed when provider configuration is absent", async () => {
    vi.stubEnv("MONEYBIRD_ADMINISTRATION_ID", undefined);
    const mock = vi.fn<typeof fetch>();
    await expect(stop(mock)).rejects.toThrow("BILLING_PROVIDER_CONFIG_MISSING");
    expect(mock).not.toHaveBeenCalled();
  });
});
