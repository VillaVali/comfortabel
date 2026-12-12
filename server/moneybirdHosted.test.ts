import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  generateNativeMoneybirdSalesLink,
  isNativeHostedUrl,
  listNativeMoneybirdInvoices,
  listNativeMoneybirdSubscriptions,
  nativeMoneybirdSettings,
  prepareNativeMoneybirdContext,
  selectNewNativeSubscription,
  verifyNativeMoneybirdContact,
  type NativeCheckoutContext,
  type NativeCheckoutSnapshot,
  type NativeMoneybirdSettings,
  type NativeMoneybirdSubscription,
} from "./moneybirdHosted";

// Entirely synthetic fixtures. Import only the adapter (and zod transitively):
// no router, database, dotenv, provider client, or real network is involved.
const SETTINGS: NativeMoneybirdSettings = {
  administration: "10001",
  product: "20002",
  settingsToken: "synthetic-settings-token-not-a-secret",
  invoiceToken: "synthetic-invoice-token-not-a-secret",
};
const CONTACT = "30003";
const EMAIL = "synthetic-person@example.invalid";
const TEMPLATE = "40004";
const WORKFLOW = "50005";
const TAX = "60006";
const RECURRING = "70007";
const API = `https://moneybird.com/api/v2/${SETTINGS.administration}`;
const HOSTED = "https://mnbrd.com/o/synthetic-checkout_1";
const ENVIRONMENT = {
  MONEYBIRD_ADMINISTRATION_ID: SETTINGS.administration,
  MONEYBIRD_DIGITAL_PRODUCT_ID: SETTINGS.product,
  MONEYBIRD_LINK_SETUP_TOKEN: SETTINGS.settingsToken,
  MONEYBIRD_API_TOKEN: SETTINGS.invoiceToken,
};

function product(overrides: Record<string, unknown> = {}) {
  return {
    id: SETTINGS.product,
    administration_id: SETTINGS.administration,
    currency: "EUR",
    price: "9.95",
    frequency: 1,
    frequency_type: "month",
    tax_rate_id: TAX,
    ...overrides,
  };
}

function template(overrides: Record<string, unknown> = {}) {
  return {
    id: TEMPLATE,
    administration_id: SETTINGS.administration,
    workflow_id: WORKFLOW,
    products: [product()],
    ...overrides,
  };
}

function workflow(overrides: Record<string, unknown> = {}) {
  return {
    id: WORKFLOW,
    administration_id: SETTINGS.administration,
    active: true,
    currency: "EUR",
    prices_are_incl_tax: true,
    payment_methods: ["adyen_ideal"],
    collection_method: "adyen_recurring",
    ...overrides,
  };
}

function tax(overrides: Record<string, unknown> = {}) {
  return {
    id: TAX,
    administration_id: SETTINGS.administration,
    percentage: "21.0",
    active: true,
    tax_rate_type: "sales_invoice",
    ...overrides,
  };
}

function subscription(overrides: Record<string, unknown> = {}) {
  return {
    id: "80008",
    administration_id: SETTINGS.administration,
    contact_id: CONTACT,
    product_id: SETTINGS.product,
    frequency: 1,
    frequency_type: "month",
    start_date: "2026-01-01",
    end_date: null,
    cancelled_at: null,
    recurring_sales_invoice_id: RECURRING,
    ...overrides,
  };
}

function context(): NativeCheckoutContext {
  return {
    settings: { ...SETTINGS },
    templateId: TEMPLATE,
    workflowId: WORKFLOW,
    baselineSubscriptionIds: ["80001"],
  };
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function requestUrl(input: Parameters<typeof fetch>[0]): URL {
  return new URL(input instanceof Request ? input.url : String(input));
}

const fetchMock = vi.fn<typeof fetch>();

type ApiFixtures = {
  templates: unknown;
  workflow: unknown;
  taxes: unknown;
  subscriptions: unknown;
};

function mockApi(overrides: Partial<ApiFixtures> = {}): ApiFixtures {
  const fixtures: ApiFixtures = {
    templates: [template()],
    workflow: workflow(),
    taxes: [tax()],
    subscriptions: [],
    ...overrides,
  };
  fetchMock.mockImplementation(async input => {
    const url = requestUrl(input);
    // Unknown requests fail closed; this mock never delegates to real fetch.
    switch (`${url.origin}${url.pathname}`) {
      case `${API}/subscription_templates.json`:
        return json(fixtures.templates);
      case `${API}/workflows/${WORKFLOW}.json`:
        return json(fixtures.workflow);
      case `${API}/tax_rates.json`:
        return json(fixtures.taxes);
      case `${API}/subscriptions.json`:
        return json(fixtures.subscriptions);
      default:
        throw new Error("UNEXPECTED_SYNTHETIC_REQUEST");
    }
  });
  return fixtures;
}

function expectRequestSafety(init: RequestInit | undefined, token: string) {
  expect(init).toMatchObject({
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    redirect: "error",
  });
  expect(init?.signal).toBeInstanceOf(AbortSignal);
  expect(init?.signal?.aborted).toBe(false);
}

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => {
    throw new Error("UNEXPECTED_SYNTHETIC_REQUEST");
  });
  vi.stubGlobal("fetch", fetchMock);
  for (const [key, value] of Object.entries(ENVIRONMENT)) vi.stubEnv(key, value);
  vi.stubEnv("DATABASE_URL", undefined);
  vi.stubEnv("DRIZZLE_DATABASE_URL", undefined);
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("TEST_ISOLATED", "true");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-01T10:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("verifyNativeMoneybirdContact — read-only identity gate", () => {
  function contact(overrides: Record<string, unknown> = {}) {
    return { id: CONTACT, administration_id: SETTINGS.administration, email: EMAIL, ...overrides };
  }

  it("GETs only the exact configured contact in its administration with the invoice/contact-read token", async () => {
    fetchMock.mockResolvedValueOnce(json(contact()));
    const before = structuredClone(SETTINGS);
    await expect(verifyNativeMoneybirdContact(SETTINGS, CONTACT, EMAIL)).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [input, init] = fetchMock.mock.calls[0];
    expect(requestUrl(input).toString()).toBe(`${API}/contacts/${CONTACT}.json`);
    expect(init?.method ?? "GET").toBe("GET");
    expect(init?.body).toBeUndefined();
    expectRequestSafety(init, SETTINGS.invoiceToken);
    expect(JSON.stringify(init?.headers)).not.toContain(SETTINGS.settingsToken);
    expect(SETTINGS).toEqual(before);
  });

  it("uses an explicitly injected fetch without invoking the global fetch", async () => {
    const injectedFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(json(contact()));
    await expect(verifyNativeMoneybirdContact(SETTINGS, CONTACT, EMAIL, injectedFetch)).resolves.toBeUndefined();
    expect(injectedFetch).toHaveBeenCalledTimes(1);
    expect(requestUrl(injectedFetch.mock.calls[0][0]).toString()).toBe(`${API}/contacts/${CONTACT}.json`);
    expectRequestSafety(injectedFetch.mock.calls[0][1], SETTINGS.invoiceToken);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [EMAIL, EMAIL],
    [EMAIL.toUpperCase(), EMAIL],
    [EMAIL, EMAIL.toUpperCase()],
  ])("accepts the same valid email case-insensitively (%s, %s)", async (providerEmail, expectedEmail) => {
    fetchMock.mockResolvedValueOnce(json(contact({ email: providerEmail })));
    await expect(verifyNativeMoneybirdContact(SETTINGS, CONTACT, expectedEmail)).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["another contact id", { id: "39999" }],
    ["another administration", { administration_id: "19999" }],
    ["another email", { email: "other-person@example.invalid" }],
    ["email alias instead of exact email", { email: "synthetic-person+alias@example.invalid" }],
    ["missing contact id", { id: undefined }],
    ["malformed contact id", { id: "not-a-contact" }],
    ["numeric contact id", { id: 30003 }],
    ["missing administration", { administration_id: undefined }],
    ["malformed administration", { administration_id: "not-an-administration" }],
    ["missing email", { email: undefined }],
    ["null email", { email: null }],
    ["empty email", { email: "" }],
    ["malformed email", { email: "not-an-email" }],
    ["numeric email", { email: 123 }],
    ["multiple emails", { email: `${EMAIL},other@example.invalid` }],
    ["email array", { email: [EMAIL] }],
    ["whitespace-padded email", { email: ` ${EMAIL} ` }],
  ])("fails closed for %s without exposing contact or token data", async (_label, overrides) => {
    fetchMock.mockResolvedValueOnce(json(contact(overrides)));
    const error = await verifyNativeMoneybirdContact(SETTINGS, CONTACT, EMAIL).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe("MONEYBIRD_NATIVE_CONTACT_IDENTITY_MISMATCH");
    for (const privateValue of [CONTACT, SETTINGS.administration, EMAIL, SETTINGS.settingsToken, SETTINGS.invoiceToken]) {
      expect(String(error)).not.toContain(privateValue);
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([null, [], {}, { contact: { id: CONTACT, administration_id: SETTINGS.administration, email: EMAIL } }])(
    "rejects a malformed contact response (%j)", async payload => {
      fetchMock.mockResolvedValueOnce(json(payload));
      await expect(verifyNativeMoneybirdContact(SETTINGS, CONTACT, EMAIL)).rejects.toThrow("MONEYBIRD_NATIVE_CONTACT_IDENTITY_MISMATCH");
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it.each(["", "invalid", "30003/other", "30003?admin=9", "1".repeat(31)])(
    "rejects invalid contact input %j before fetch", async contactId => {
      await expect(verifyNativeMoneybirdContact(SETTINGS, contactId, EMAIL)).rejects.toThrow("MONEYBIRD_NATIVE_CONTACT_INVALID");
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it.each(["", "invalid", "person@", "person.invalid", ` ${EMAIL} `, `${EMAIL},other@example.invalid`])(
    "rejects missing/malformed expected email %j before fetch", async email => {
      await expect(verifyNativeMoneybirdContact(SETTINGS, CONTACT, email)).rejects.toThrow("MONEYBIRD_NATIVE_CONTACT_INVALID");
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("rechecks contact identity on every call rather than caching prior permission", async () => {
    fetchMock.mockResolvedValueOnce(json(contact())).mockResolvedValueOnce(json(contact({ email: "other@example.invalid" })));
    await expect(verifyNativeMoneybirdContact(SETTINGS, CONTACT, EMAIL)).resolves.toBeUndefined();
    await expect(verifyNativeMoneybirdContact(SETTINGS, CONTACT, EMAIL)).rejects.toThrow("MONEYBIRD_NATIVE_CONTACT_IDENTITY_MISMATCH");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls.every(([input, init]) => requestUrl(input).pathname === `/api/v2/${SETTINGS.administration}/contacts/${CONTACT}.json`
      && (init?.method ?? "GET") === "GET" && init?.body === undefined)).toBe(true);
  });
});

describe("nativeMoneybirdSettings", () => {
  it("reads only the configured native settings, without fetch or database access", () => {
    expect(nativeMoneybirdSettings()).toEqual(SETTINGS);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(Object.keys(ENVIRONMENT))("fails closed when %s is absent", key => {
    vi.stubEnv(key, undefined);
    expect(nativeMoneybirdSettings()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(Object.keys(ENVIRONMENT))("fails closed when %s is empty", key => {
    vi.stubEnv(key, "");
    expect(nativeMoneybirdSettings()).toBeNull();
  });

  it.each(["MONEYBIRD_ADMINISTRATION_ID", "MONEYBIRD_DIGITAL_PRODUCT_ID"])(
    "rejects nonnumeric or overlong %s",
    key => {
      for (const value of ["not-an-id", "12/34", "123?x=1", "1".repeat(31)]) {
        vi.stubEnv(key, value);
        expect(nativeMoneybirdSettings()).toBeNull();
      }
    },
  );

  it("does not cache settings or require a webhook secret", () => {
    vi.stubEnv("MONEYBIRD_WEBHOOK_SECRET", undefined);
    expect(nativeMoneybirdSettings()).toEqual(SETTINGS);
    vi.stubEnv("MONEYBIRD_DIGITAL_PRODUCT_ID", "29999");
    expect(nativeMoneybirdSettings()?.product).toBe("29999");
    vi.stubEnv("MONEYBIRD_API_TOKEN", undefined);
    expect(nativeMoneybirdSettings()).toBeNull();
  });
});

describe("isNativeHostedUrl allowlist", () => {
  it.each([
    "https://mnbrd.com/o/abc_123-Z",
    "https://mnbrd.com/s/abc_123-Z",
    "https://checkout.moneybird.com/o/abc_123-Z",
    "https://checkout.moneybird.com/s/abc_123-Z",
  ])("accepts only the hosted checkout form: %s", url => {
    expect(isNativeHostedUrl(url)).toBe(true);
  });

  it.each([
    "not a url",
    "/o/abc",
    "//mnbrd.com/o/abc",
    "http://mnbrd.com/o/abc",
    "javascript:alert(1)",
    "https://moneybird.com/o/abc",
    "https://evil.example/o/abc",
    "https://mnbrd.com.evil.example/o/abc",
    "https://evil.mnbrd.com/o/abc",
    "https://checkout.moneybird.com.evil.example/s/abc",
    "https://mnbrd.com@evil.example/o/abc",
    "https://user@mnbrd.com/o/abc",
    "https://user:password@mnbrd.com/o/abc",
    "https://:password@checkout.moneybird.com/s/abc",
    "https://mnbrd.com:8443/o/abc",
    "https://mnbrd.com/o/abc?contact_id=30003",
    "https://checkout.moneybird.com/s/abc?redirect=https://evil.example",
    "https://mnbrd.com/o/abc#fragment",
    "https://mnbrd.com/o/abc?x=1#fragment",
    "https://mnbrd.com/",
    "https://mnbrd.com/o/",
    "https://mnbrd.com/x/abc",
    "https://mnbrd.com/O/abc",
    "https://mnbrd.com/o/abc/",
    "https://mnbrd.com/o/abc/def",
    "https://mnbrd.com/o/abc.def",
    "https://mnbrd.com/o/abc%2Fdef",
    "https://mnbrd.com/o/abc%3Fsecret",
    "https://mnbrd.com/o/%C3%A9",
  ])("rejects an untrusted checkout URL: %s", url => {
    expect(isNativeHostedUrl(url)).toBe(false);
  });
});

describe("generateNativeMoneybirdSalesLink", () => {
  it("POSTs the official endpoint with contact_id/product_id in QUERY, not a body", async () => {
    fetchMock.mockResolvedValueOnce(json(HOSTED, 201));
    const checkoutContext = context();
    const snapshot = structuredClone(checkoutContext);

    await expect(generateNativeMoneybirdSalesLink(checkoutContext, CONTACT)).resolves.toBe(HOSTED);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [input, init] = fetchMock.mock.calls[0];
    const url = requestUrl(input);
    expect(`${url.origin}${url.pathname}`).toBe(`${API}/subscription_templates/${TEMPLATE}/sales_link.json`);
    expect([...url.searchParams.entries()]).toEqual([
      ["contact_id", CONTACT],
      ["product_id", SETTINGS.product],
    ]);
    expect(init?.method).toBe("POST");
    expect(init?.body).toBeUndefined();
    expectRequestSafety(init, SETTINGS.settingsToken);
    expect(checkoutContext).toEqual(snapshot);
  });

  it.each([
    "https://mnbrd.com/o/first",
    "https://mnbrd.com/s/first",
    "https://checkout.moneybird.com/o/first",
    "https://checkout.moneybird.com/s/first",
  ])("accepts a 201 JSON-string, not a redirect: %s", link => {
    fetchMock.mockResolvedValueOnce(json(link, 201));
    return expect(generateNativeMoneybirdSalesLink(context(), CONTACT)).resolves.toBe(link);
  });

  it("upgrades the real production HTTP response to the exact same HTTPS resource", async () => {
    fetchMock.mockResolvedValueOnce(json("http://mnbrd.com/o/synthetic-real-shape", 201));
    await expect(generateNativeMoneybirdSalesLink(context(), CONTACT)).resolves.toBe("https://mnbrd.com/o/synthetic-real-shape");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(isNativeHostedUrl("http://mnbrd.com/o/synthetic-real-shape")).toBe(false);
  });

  it.each(["http://evil.example/o/abc", "http://user:password@mnbrd.com/o/abc", "http://mnbrd.com/o/abc?token=synthetic", "http://mnbrd.com/p/abc", "ftp://mnbrd.com/o/abc"])("never normalizes an unsafe provider URL into an accepted checkout: %s", async link => {
    fetchMock.mockResolvedValueOnce(json(link, 201));
    await expect(generateNativeMoneybirdSalesLink(context(), CONTACT)).rejects.toThrow("MONEYBIRD_NATIVE_LINK_INVALID");
  });

  it.each([200, 202, 204, 301, 302, 303, 307, 308])("requires exactly 201; rejects HTTP %s without following Location", async status => {
    const response = new Response(null, { status, headers: { Location: HOSTED } });
    const parse = vi.spyOn(response, "json");
    fetchMock.mockResolvedValueOnce(response);
    await expect(generateNativeMoneybirdSalesLink(context(), CONTACT)).rejects.toThrow(`MONEYBIRD_NATIVE_LINK_HTTP_${status}`);
    expect(parse).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1]?.redirect).toBe("error");
  });

  it.each([
    null,
    123,
    { url: HOSTED },
    { sales_link: HOSTED },
    [HOSTED],
    "https://evil.example/o/abc",
    "https://mnbrd.com/o/abc?secret=synthetic",
    "https://user:password@mnbrd.com/o/abc",
    "https://mnbrd.com/s/abc#fragment",
  ])("rejects anything other than an allowlisted JSON-string (%j)", async body => {
    fetchMock.mockResolvedValueOnce(json(body, 201));
    await expect(generateNativeMoneybirdSalesLink(context(), CONTACT)).rejects.toThrow("MONEYBIRD_NATIVE_LINK_INVALID");
  });

  it.each(["", "abc", "30003&product_id=9", "1".repeat(31)])("rejects invalid contact %j before fetch", async contact => {
    await expect(generateNativeMoneybirdSalesLink(context(), contact)).rejects.toThrow("MONEYBIRD_NATIVE_CONTACT_INVALID");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("generates a fresh short-lived link every time; no URL cache or subscription-creation request", async () => {
    const secondLink = "https://checkout.moneybird.com/s/second";
    fetchMock.mockResolvedValueOnce(json(HOSTED, 201)).mockResolvedValueOnce(json(secondLink, 201));
    const checkoutContext = context();
    expect(await generateNativeMoneybirdSalesLink(checkoutContext, CONTACT)).toBe(HOSTED);
    expect(await generateNativeMoneybirdSalesLink(checkoutContext, CONTACT)).toBe(secondLink);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const [input, init] of fetchMock.mock.calls) {
      expect(requestUrl(input).pathname).toBe(`/api/v2/${SETTINGS.administration}/subscription_templates/${TEMPLATE}/sales_link.json`);
      expect(init?.method).toBe("POST");
    }
  });
});

describe("prepareNativeMoneybirdContext", () => {
  it("checks the provider facts read-only, with separate settings and invoice tokens", async () => {
    mockApi();
    await expect(prepareNativeMoneybirdContext(SETTINGS, CONTACT)).resolves.toEqual({
      settings: SETTINGS,
      templateId: TEMPLATE,
      workflowId: WORKFLOW,
      baselineSubscriptionIds: [],
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    for (const [input, init] of fetchMock.mock.calls) {
      const url = requestUrl(input);
      expect(url.origin).toBe("https://moneybird.com");
      expect(init?.method ?? "GET").toBe("GET");
      expect(init?.body).toBeUndefined();
      expectRequestSafety(init, url.pathname.endsWith("/subscriptions.json") ? SETTINGS.invoiceToken : SETTINGS.settingsToken);
    }
  });

  it.each(["adyen_ideal", "adyen_credit_card"])("requires recurring collection plus online method %s", async method => {
    mockApi({ workflow: workflow({ payment_methods: ["bank_transfer", method] }) });
    await expect(prepareNativeMoneybirdContext(SETTINGS, CONTACT)).resolves.toMatchObject({ workflowId: WORKFLOW });
  });

  it.each([
    ["inactive", { active: false }],
    ["missing active", { active: undefined }],
    ["non-EUR", { currency: "USD" }],
    ["one-off collection", { collection_method: "adyen" }],
    ["manual collection", { collection_method: "manual" }],
    ["missing collection", { collection_method: undefined }],
    ["missing tax inclusion mode", { prices_are_incl_tax: undefined }],
  ])("rejects a workflow that is %s", async (_label, overrides) => {
    mockApi({ workflow: workflow(overrides) });
    await expect(prepareNativeMoneybirdContext(SETTINGS, CONTACT)).rejects.toThrow("MONEYBIRD_NATIVE_RECURRING_WORKFLOW_REQUIRED");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["wrong administration", { administration_id: "99999" }],
    ["wrong workflow id", { id: "99999" }],
    ["no online method", { payment_methods: [] }],
    ["manual methods only", { payment_methods: ["bank_transfer", "direct_debit"] }],
    ["wrong online method name", { payment_methods: ["ideal"] }],
  ])("rejects workflow scope or payment methods: %s", async (_label, overrides) => {
    mockApi({ workflow: workflow(overrides) });
    await expect(prepareNativeMoneybirdContext(SETTINGS, CONTACT)).rejects.toThrow("MONEYBIRD_NATIVE_WORKFLOW_SCOPE_INVALID");
  });

  it.each([
    ["wrong product", { id: "29999" }],
    ["wrong administration", { administration_id: "19999" }],
    ["wrong currency", { currency: "USD" }],
    ["quarterly quantity", { frequency: 3 }],
    ["yearly period", { frequency_type: "year" }],
    ["string frequency", { frequency: "1" }],
    ["negative price", { price: "-9.95" }],
    ["comma price", { price: "9,95" }],
    ["numeric price", { price: 9.95 }],
  ])("rejects an invalid/non-monthly product: %s", async (_label, overrides) => {
    mockApi({ templates: [template({ products: [product(overrides)] })] });
    await expect(prepareNativeMoneybirdContext(SETTINGS, CONTACT)).rejects.toThrow("MONEYBIRD_NATIVE_TEMPLATE_NOT_UNIQUE");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["no matching template", []],
    ["two matching templates", [template(), template({ id: "40005" })]],
    ["foreign administration", [template({ administration_id: "19999" })]],
    ["missing workflow", [template({ workflow_id: undefined })]],
    ["no products", [template({ products: [] })]],
  ])("requires exactly one scoped template: %s", async (_label, templates) => {
    mockApi({ templates });
    await expect(prepareNativeMoneybirdContext(SETTINGS, CONTACT)).rejects.toThrow("MONEYBIRD_NATIVE_TEMPLATE_NOT_UNIQUE");
  });

  it.each(["21", "21.0"])("accepts 995 cents inclusive with VAT percentage %s", async percentage => {
    mockApi({ taxes: [tax({ percentage })] });
    await expect(prepareNativeMoneybirdContext(SETTINGS, CONTACT)).resolves.toMatchObject({ templateId: TEMPLATE });
  });

  it("converts a tax-exclusive monthly price to 995 consumer cents with 21% VAT", async () => {
    mockApi({
      templates: [template({ products: [product({ price: (9.95 / 1.21).toFixed(8) })] })],
      workflow: workflow({ prices_are_incl_tax: false }),
    });
    await expect(prepareNativeMoneybirdContext(SETTINGS, CONTACT)).resolves.toMatchObject({ templateId: TEMPLATE });
  });

  it.each([
    ["inclusive price too low", "9.94", true],
    ["inclusive price too high", "9.96", true],
    ["zero consumer price", "0", true],
    ["gross price wrongly configured as net", "9.95", false],
  ])("rejects a monthly consumer price other than 995 cents: %s", async (_label, price, inclusive) => {
    mockApi({
      templates: [template({ products: [product({ price })] })],
      workflow: workflow({ prices_are_incl_tax: inclusive }),
    });
    await expect(prepareNativeMoneybirdContext(SETTINGS, CONTACT)).rejects.toThrow("MONEYBIRD_NATIVE_CONSUMER_PRICE_INVALID");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it.each([
    ["missing", []],
    ["wrong tax id", [tax({ id: "69999" })]],
    ["foreign administration", [tax({ administration_id: "19999" })]],
    ["inactive", [tax({ active: false })]],
    ["purchase tax", [tax({ tax_rate_type: "purchase_invoice" })]],
    ["9 percent", [tax({ percentage: "9.0" })]],
    ["zero percent", [tax({ percentage: "0" })]],
    ["numeric percentage", [tax({ percentage: 21 })]],
  ])("requires active sales-invoice VAT of 21 percent: %s", async (_label, taxes) => {
    mockApi({ taxes });
    await expect(prepareNativeMoneybirdContext(SETTINGS, CONTACT)).rejects.toThrow("MONEYBIRD_NATIVE_TAX_RATE_INVALID");
  });

  it.each([
    ["no end", null],
    ["ends today", "2026-12-01"],
    ["ends in the future", "2027-01-01"],
  ])("prevents a duplicate contract for the same product: %s", async (_label, endDate) => {
    mockApi({ subscriptions: [subscription({ end_date: endDate })] });
    await expect(prepareNativeMoneybirdContext(SETTINGS, CONTACT)).rejects.toThrow("MONEYBIRD_NATIVE_SUBSCRIPTION_ALREADY_EXISTS");
    expect(fetchMock.mock.calls.every(([, init]) => (init?.method ?? "GET") === "GET")).toBe(true);
  });

  it("does not treat cancelled_at alone as proof that the current contract ended", async () => {
    mockApi({ subscriptions: [subscription({ cancelled_at: "2026-11-30T12:00:00Z" })] });
    await expect(prepareNativeMoneybirdContext(SETTINGS, CONTACT)).rejects.toThrow("MONEYBIRD_NATIVE_SUBSCRIPTION_ALREADY_EXISTS");
  });

  it("records the full baseline, including expired contracts and a different product", async () => {
    const records = [
      subscription({ id: "80001", end_date: "2026-11-30" }),
      subscription({ id: "80002", product_id: "29999" }),
    ];
    mockApi({ subscriptions: records });
    await expect(prepareNativeMoneybirdContext(SETTINGS, CONTACT)).resolves.toMatchObject({
      baselineSubscriptionIds: ["80001", "80002"],
    });
  });

  it("rechecks provider facts and subscriptions instead of caching a prior successful preflight", async () => {
    const fixtures = mockApi();
    await prepareNativeMoneybirdContext(SETTINGS, CONTACT);
    fixtures.subscriptions = [subscription()];
    await expect(prepareNativeMoneybirdContext(SETTINGS, CONTACT)).rejects.toThrow("MONEYBIRD_NATIVE_SUBSCRIPTION_ALREADY_EXISTS");
    expect(fetchMock).toHaveBeenCalledTimes(8);
  });

  it.each(["templates", "taxes"] as const)("paginates %s before making a decision", async resource => {
    mockApi();
    const fallback = fetchMock.getMockImplementation()!;
    const target = resource === "templates" ? "/subscription_templates.json" : "/tax_rates.json";
    const seenPages: string[] = [];
    fetchMock.mockImplementation(async (input, init) => {
      const url = requestUrl(input);
      if (!url.pathname.endsWith(target)) return fallback(input, init);
      seenPages.push(url.searchParams.get("page")!);
      expect(url.searchParams.get("per_page")).toBe("100");
      return json(url.searchParams.get("page") === "1"
        ? Array.from({ length: 100 }, (_, n) => ({ unrelated: n }))
        : [resource === "templates" ? template() : tax()]);
    });
    await expect(prepareNativeMoneybirdContext(SETTINGS, CONTACT)).resolves.toMatchObject({ templateId: TEMPLATE });
    expect(seenPages).toEqual(["1", "2"]);
  });

  it("rejects duplicate matching templates even when the second is on the next page", async () => {
    mockApi();
    const fallback = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) => {
      const url = requestUrl(input);
      if (!url.pathname.endsWith("/subscription_templates.json")) return fallback(input, init);
      return json(url.searchParams.get("page") === "1"
        ? [template(), ...Array.from({ length: 99 }, () => ({ unrelated: true }))]
        : [template({ id: "40005" })]);
    });
    await expect(prepareNativeMoneybirdContext(SETTINGS, CONTACT)).rejects.toThrow("MONEYBIRD_NATIVE_TEMPLATE_NOT_UNIQUE");
  });
});

describe("listNativeMoneybirdSubscriptions and baseline scope", () => {
  it("uses contact_id QUERY and the invoice token without caching", async () => {
    fetchMock.mockResolvedValueOnce(json([])).mockResolvedValueOnce(json([subscription()]));
    expect(await listNativeMoneybirdSubscriptions(SETTINGS, CONTACT)).toEqual([]);
    expect(await listNativeMoneybirdSubscriptions(SETTINGS, CONTACT)).toEqual([subscription()]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const [input, init] of fetchMock.mock.calls) {
      const url = requestUrl(input);
      expect(`${url.origin}${url.pathname}`).toBe(`${API}/subscriptions.json`);
      expect(url.searchParams.get("contact_id")).toBe(CONTACT);
      expectRequestSafety(init, SETTINGS.invoiceToken);
    }
  });

  it.each(["", "invalid", "30003&contact_id=9", "1".repeat(31)])("rejects invalid contact %j before fetch", async contact => {
    await expect(listNativeMoneybirdSubscriptions(SETTINGS, contact)).rejects.toThrow("MONEYBIRD_NATIVE_CONTACT_INVALID");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["another administration", { administration_id: "19999" }],
    ["another contact", { contact_id: "39999" }],
  ])("does not silently discard a subscription from %s", async (_label, overrides) => {
    fetchMock.mockResolvedValueOnce(json([subscription({ id: "80001" }), subscription(overrides)]));
    await expect(listNativeMoneybirdSubscriptions(SETTINGS, CONTACT)).rejects.toThrow("MONEYBIRD_NATIVE_SUBSCRIPTION_SCOPE_MISMATCH");
  });

  it.each([
    null,
    {},
    { subscriptions: [] },
    [subscription({ contact_id: "bad" })],
    [subscription({ recurring_sales_invoice_id: "bad" })],
    [subscription({ start_date: "not-a-date" })],
    [subscription({ frequency: "1" })],
    [subscription({ cancelled_at: undefined })],
  ])("rejects invalid subscription payload (%j)", async payload => {
    fetchMock.mockResolvedValueOnce(json(payload));
    await expect(listNativeMoneybirdSubscriptions(SETTINGS, CONTACT)).rejects.toThrow("MONEYBIRD_NATIVE_SUBSCRIPTIONS_INVALID");
  });

  it("accepts a null recurring invoice id without inventing one", async () => {
    const record = subscription({ recurring_sales_invoice_id: null });
    fetchMock.mockResolvedValueOnce(json([record]));
    await expect(listNativeMoneybirdSubscriptions(SETTINGS, CONTACT)).resolves.toEqual([record]);
  });

  // Subscriptions have no documented page/per_page contract: the entire
  // contact response must be inspected, even when it contains over 100 records.
  it("includes the full subscription response of over 100 records in the checkout baseline", async () => {
    const records = Array.from({ length: 100 }, (_, n) => subscription({
      id: String(81000 + n), product_id: "29999",
    }));
    const last = subscription({ id: "82001", end_date: "2026-11-30" });
    records.push(last);
    mockApi({ subscriptions: records });
    const result = await prepareNativeMoneybirdContext(SETTINGS, CONTACT);
    expect(result.baselineSubscriptionIds).toEqual(records.map(s => s.id));
    const requests = fetchMock.mock.calls.filter(([input]) => requestUrl(input).pathname.endsWith("/subscriptions.json"));
    expect(requests).toHaveLength(1);
    expect([...requestUrl(requests[0][0]).searchParams.entries()]).toEqual([["contact_id", CONTACT]]);
  });

  it("prevents a duplicate contract at position 101 in the full subscription response", async () => {
    const records = Array.from({ length: 100 }, (_, n) => subscription({
      id: String(83000 + n), product_id: "29999",
    }));
    records.push(subscription());
    mockApi({ subscriptions: records });
    await expect(prepareNativeMoneybirdContext(SETTINGS, CONTACT)).rejects.toThrow("MONEYBIRD_NATIVE_SUBSCRIPTION_ALREADY_EXISTS");
    const requests = fetchMock.mock.calls.filter(([input]) => requestUrl(input).pathname.endsWith("/subscriptions.json"));
    expect(requests).toHaveLength(1);
    expect([...requestUrl(requests[0][0]).searchParams.entries()]).toEqual([["contact_id", CONTACT]]);
  });
});

describe("selectNewNativeSubscription (pure)", () => {
  const now = new Date("2026-12-01T10:00:00.000Z");

  function snapshot(): NativeCheckoutSnapshot {
    return {
      requestId: "synthetic-native-checkout",
      propertyId: 1,
      templateId: TEMPLATE,
      workflowId: WORKFLOW,
      productId: SETTINGS.product,
      administrationId: SETTINGS.administration,
      baselineSubscriptionIds: ["80001"],
      preparedAt: "2026-11-30T15:00:00.000Z",
    };
  }

  function candidate(overrides: Partial<NativeMoneybirdSubscription> = {}): NativeMoneybirdSubscription {
    return { ...subscription(), start_date: "2026-12-01", ...overrides };
  }

  afterEach(() => {
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    { start_date: "2026-11-30", end_date: "2026-12-02" },
    { start_date: "2026-12-01", end_date: null },
  ])("selects exactly one scoped, uncancelled monthly contract within the start-date window (%j)", overrides => {
    const record = candidate(overrides);
    const checkoutSnapshot = snapshot();
    const before = structuredClone({ record, checkoutSnapshot });
    expect(selectNewNativeSubscription([record], checkoutSnapshot, CONTACT, now)).toBe(record);
    expect({ record, checkoutSnapshot }).toEqual(before);
  });

  it("excludes a historical baseline ID even when its contract otherwise matches", () => {
    const checkoutSnapshot = snapshot();
    const historical = candidate({ id: "80001", start_date: "2026-11-30" });
    const fresh = candidate();
    expect(selectNewNativeSubscription([historical], checkoutSnapshot, CONTACT, now)).toBeNull();
    expect(selectNewNativeSubscription([historical, fresh], checkoutSnapshot, CONTACT, now)).toBe(fresh);
  });

  it.each<[string, Partial<NativeMoneybirdSubscription>]>([
    ["another administration", { administration_id: "19999" }],
    ["another contact", { contact_id: "39999" }],
    ["another product", { product_id: "29999" }],
    ["quarterly frequency", { frequency: 3 }],
    ["yearly period", { frequency_type: "year" }],
    ["started before preparation", { start_date: "2026-11-29" }],
    ["starts after today", { start_date: "2026-12-02" }],
    ["cancelled", { cancelled_at: "2026-12-01T09:00:00Z" }],
    ["ends today", { end_date: "2026-12-01" }],
    ["already ended", { end_date: "2026-11-30" }],
  ])("does not select a contract that is %s", (_label, overrides) => {
    const invalid = candidate(overrides);
    const valid = candidate({ id: "80009" });
    expect(selectNewNativeSubscription([invalid], snapshot(), CONTACT, now)).toBeNull();
    expect(selectNewNativeSubscription([invalid, valid], snapshot(), CONTACT, now)).toBe(valid);
  });

  it("returns null for zero candidates", () => {
    expect(selectNewNativeSubscription([], snapshot(), CONTACT, now)).toBeNull();
  });

  it("fails closed with ambiguity for two matching new contracts", () => {
    expect(() => selectNewNativeSubscription(
      [candidate(), candidate({ id: "80009" })], snapshot(), CONTACT, now,
    )).toThrow("MONEYBIRD_NATIVE_AMBIGUOUS_SUBSCRIPTION");
  });
});

describe("listNativeMoneybirdInvoices", () => {
  it.each([
    [RECURRING, `contact_id:${CONTACT},recurring_sales_invoice_id:${RECURRING},state:all`],
    [null, `contact_id:${CONTACT},state:all`],
  ])("uses exact combined invoice filter for recurring id %s", async (recurring, filter) => {
    const records = [{ id: "90001", state: "paid" }, { id: "90002", state: "draft" }];
    fetchMock.mockResolvedValueOnce(json(records));
    await expect(listNativeMoneybirdInvoices(SETTINGS, CONTACT, recurring)).resolves.toEqual(records);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [input, init] = fetchMock.mock.calls[0];
    const url = requestUrl(input);
    expect(`${url.origin}${url.pathname}`).toBe(`${API}/sales_invoices.json`);
    expect([...url.searchParams.entries()]).toEqual([["filter", filter], ["per_page", "100"], ["page", "1"]]);
    expectRequestSafety(init, SETTINGS.invoiceToken);
  });

  it.each([
    ["", RECURRING],
    ["invalid", RECURRING],
    ["30003,state:paid", RECURRING],
    [CONTACT, ""],
    [CONTACT, "invalid"],
    [CONTACT, "70007,state:paid"],
    [CONTACT, "1".repeat(31)],
  ])("rejects invalid contact/recurring scope (%j, %j) before fetch", async (contact, recurring) => {
    await expect(listNativeMoneybirdInvoices(SETTINGS, contact!, recurring)).rejects.toThrow("MONEYBIRD_NATIVE_INVOICE_SCOPE_INVALID");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("preserves contact, recurring and state:all filters on every page and joins the results", async () => {
    const first = Array.from({ length: 100 }, (_, n) => ({ id: String(91000 + n) }));
    const second = [{ id: "92001" }, { id: "92002" }];
    fetchMock.mockResolvedValueOnce(json(first)).mockResolvedValueOnce(json(second));
    await expect(listNativeMoneybirdInvoices(SETTINGS, CONTACT, RECURRING)).resolves.toEqual([...first, ...second]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    fetchMock.mock.calls.forEach(([input, init], index) => {
      const url = requestUrl(input);
      expect(url.searchParams.get("filter")).toBe(`contact_id:${CONTACT},recurring_sales_invoice_id:${RECURRING},state:all`);
      expect(url.searchParams.get("page")).toBe(String(index + 1));
      expect(url.searchParams.get("per_page")).toBe("100");
      expectRequestSafety(init, SETTINGS.invoiceToken);
    });
  });

  it("fetches an empty trailing page when the prior page is exactly full", async () => {
    const first = Array.from({ length: 100 }, (_, n) => ({ id: String(93000 + n) }));
    fetchMock.mockResolvedValueOnce(json(first)).mockResolvedValueOnce(json([]));
    await expect(listNativeMoneybirdInvoices(SETTINGS, CONTACT, null)).resolves.toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("stops immediately on an empty first page", async () => {
    fetchMock.mockResolvedValueOnce(json([]));
    await expect(listNativeMoneybirdInvoices(SETTINGS, CONTACT, RECURRING)).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("fails closed after ten full pages rather than returning a truncated invoice list", async () => {
    fetchMock.mockImplementation(async () => json(Array.from({ length: 100 }, (_, n) => ({ id: String(94000 + n) }))));
    await expect(listNativeMoneybirdInvoices(SETTINGS, CONTACT, RECURRING)).rejects.toThrow("MONEYBIRD_NATIVE_PAGINATION_LIMIT");
    expect(fetchMock).toHaveBeenCalledTimes(10);
    expect(requestUrl(fetchMock.mock.calls[9][0]).searchParams.get("page")).toBe("10");
  });

  it.each([null, {}, { invoices: [] }, "not-an-array"])("rejects a malformed paginated list (%j)", async payload => {
    fetchMock.mockResolvedValueOnce(json(payload));
    await expect(listNativeMoneybirdInvoices(SETTINGS, CONTACT, RECURRING)).rejects.toThrow("MONEYBIRD_NATIVE_LIST_INVALID");
  });

  it("rejects a malformed later page instead of returning partial results", async () => {
    fetchMock.mockResolvedValueOnce(json(Array.from({ length: 100 }, () => ({ id: "95001" })))).mockResolvedValueOnce(json({ invoices: [] }));
    await expect(listNativeMoneybirdInvoices(SETTINGS, CONTACT, RECURRING)).rejects.toThrow("MONEYBIRD_NATIVE_LIST_INVALID");
  });

  it("does not cache invoice lists", async () => {
    fetchMock.mockResolvedValueOnce(json([])).mockResolvedValueOnce(json([{ id: "96001" }]));
    expect(await listNativeMoneybirdInvoices(SETTINGS, CONTACT, RECURRING)).toEqual([]);
    expect(await listNativeMoneybirdInvoices(SETTINGS, CONTACT, RECURRING)).toEqual([{ id: "96001" }]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("redacted HTTP errors", () => {
  const operations = [
    { name: "contact identity GET", prefix: "MONEYBIRD_NATIVE_HTTP_", call: () => verifyNativeMoneybirdContact(SETTINGS, CONTACT, EMAIL) },
    { name: "preflight templates", prefix: "MONEYBIRD_NATIVE_HTTP_", call: () => prepareNativeMoneybirdContext(SETTINGS, CONTACT) },
    { name: "subscription read", prefix: "MONEYBIRD_NATIVE_HTTP_", call: () => listNativeMoneybirdSubscriptions(SETTINGS, CONTACT) },
    { name: "paginated invoice read", prefix: "MONEYBIRD_NATIVE_HTTP_", call: () => listNativeMoneybirdInvoices(SETTINGS, CONTACT, RECURRING) },
    { name: "hosted link POST", prefix: "MONEYBIRD_NATIVE_LINK_HTTP_", call: () => generateNativeMoneybirdSalesLink(context(), CONTACT) },
  ];

  describe.each(operations)("$name", operation => {
    it.each([400, 401, 403, 404, 422, 429, 500, 503])("reports only a stable error code for HTTP %s", async status => {
      const sensitiveBody = JSON.stringify({
        access_token: SETTINGS.settingsToken,
        invoice_token: SETTINGS.invoiceToken,
        email: EMAIL,
        contact_id: CONTACT,
        hosted_link: HOSTED,
      });
      const response = new Response(sensitiveBody, { status, statusText: "Synthetic private provider detail" });
      const parse = vi.spyOn(response, "json");
      const text = vi.spyOn(response, "text");
      fetchMock.mockResolvedValueOnce(response);
      const error = await operation.call().then(() => null, (caught: unknown) => caught);
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toBe(`${operation.prefix}${status}`);
      for (const privateValue of [SETTINGS.settingsToken, SETTINGS.invoiceToken, EMAIL, CONTACT, HOSTED, sensitiveBody, "Synthetic private provider detail"]) {
        expect(String(error)).not.toContain(privateValue);
      }
      expect(parse).not.toHaveBeenCalled();
      expect(text).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock.mock.calls[0][1]?.redirect).toBe("error");
    });
  });

  it.each(["workflow", "taxes"] as const)("also redacts HTTP failure during preflight %s", async target => {
    mockApi();
    const fallback = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) => {
      const url = requestUrl(input);
      if (target === "workflow" ? url.pathname.includes("/workflows/") : url.pathname.endsWith("/tax_rates.json")) {
        return new Response(`synthetic private detail ${SETTINGS.settingsToken}`, { status: 403 });
      }
      return fallback(input, init);
    });
    const error = await prepareNativeMoneybirdContext(SETTINGS, CONTACT).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe("MONEYBIRD_NATIVE_HTTP_403");
    expect(String(error)).not.toContain(SETTINGS.settingsToken);
  });

  it("redacts an HTTP error on an invoice's second page and never returns the first page alone", async () => {
    fetchMock.mockResolvedValueOnce(json(Array.from({ length: 100 }, () => ({ id: "97001" }))));
    fetchMock.mockResolvedValueOnce(new Response(`private provider detail ${SETTINGS.invoiceToken}`, { status: 502 }));
    const error = await listNativeMoneybirdInvoices(SETTINGS, CONTACT, RECURRING).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe("MONEYBIRD_NATIVE_HTTP_502");
    expect(String(error)).not.toContain(SETTINGS.invoiceToken);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
