import { createHmac } from "node:crypto";
import type { Server } from "node:http";
import { request as httpRequest } from "node:http";
import express from "express";
import { once } from "node:events";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  customers,
  paymentCheckoutRequests,
  paymentTransactions,
  paymentWebhookEvents,
  properties,
  propertyMembers,
  subscriptionAuditEvents,
  subscriptions,
} from "../drizzle/schema";
import { getDb } from "./db";
import {
  createMoneybirdCheckoutRequest,
  cancelMoneybirdProviderSubscription,
  moneybirdRouter,
  moneybirdPilotAvailable,
  resolveMoneybirdCheckoutCustomer,
  validMoneybirdSignature,
  verifiedPremiumInvoice,
  verifyMoneybirdNativeCheckout,
} from "./moneybird";

const userId = 390001;
const customerId = 180001;
const propertyId = 390001;
const otherPropertyId = 420001;
const contactId = "504438928151938729";
const productId = "504434231476225636";
const administrationId = "471972707850782502";
const providerSubscriptionId = "900000000000001";
const invoiceId = "900000000000002";

describe("Moneybird provider cancellation adapter", () => {
  it("uses the documented DELETE subscription route with an end date", async () => {
    vi.stubEnv("MONEYBIRD_ADMINISTRATION_ID", administrationId);
    vi.stubEnv("MONEYBIRD_DIGITAL_PRODUCT_ID", productId);
    vi.stubEnv("MONEYBIRD_API_TOKEN", "synthetic-token");
    vi.stubEnv("MONEYBIRD_WEBHOOK_SECRET", "synthetic-secret");
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.method).toBe("DELETE");
      expect(JSON.parse(String(init?.body))).toEqual({ subscription: { end_date: "2026-12-31" } });
      return new Response("{}", { status: 200 });
    });
    await expect(cancelMoneybirdProviderSubscription({
      providerSubscriptionId,
      endDate: new Date("2026-12-31T12:00:00.000Z"),
    }, fetchMock)).resolves.toEqual({ status: 200 });
    expect(fetchMock).toHaveBeenCalledOnce();
    vi.unstubAllEnvs();
  });
});
const paymentTransactionId = "900000000000003";
const secret = "synthetic-moneybird-secret";
const requestPrefix = "mbreq_synthetic_";

const invoice = {
  id: invoiceId,
  contact_id: contactId,
  subscription_id: providerSubscriptionId,
  state: "paid",
  currency: "EUR",
  total_price_incl_tax: "9.95",
  total_paid: "9.95",
  total_unpaid: "0.00",
  details: [{ product_id: productId }],
  payments: [{ payment_transaction_id: paymentTransactionId, price: "9.95" }],
};

function nativeFixtureResponse(url: string): Response | undefined {
  const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });
  if (url.endsWith(`/contacts/${contactId}.json`)) return json({ id: contactId, administration_id: administrationId, email: "pilot@example.test" });
  if (url.includes("/subscription_templates.json")) return json([{
    id: "800000000000001", administration_id: administrationId, workflow_id: "800000000000002",
    products: [{ id: productId, administration_id: administrationId, currency: "EUR", price: "8.22", frequency: 1, frequency_type: "month", tax_rate_id: "800000000000003" }],
  }]);
  if (url.includes("/workflows/")) return json({
    id: "800000000000002", administration_id: administrationId, active: true, currency: "EUR", prices_are_incl_tax: false,
    payment_methods: ["adyen_ideal"], collection_method: "adyen_recurring",
  });
  if (url.includes("/tax_rates.json")) return json([{ id: "800000000000003", administration_id: administrationId, percentage: "21.0", active: true, tax_rate_type: "sales_invoice" }]);
  if (url.includes("/subscriptions.json")) return json([]);
  if (url.includes("/sales_link.json")) return json("https://mnbrd.com/s/personal-checkout", 201);
}

function signedBody(body: string, now = Math.floor(Date.now() / 1000)) {
  const digest = createHmac("sha256", secret).update(`${now}.${body}`).digest("hex");
  return {
    "Content-Type": "application/json",
    "Moneybird-Signature": `t=${now},v1=${digest}`,
  };
}

function chunkedPost(url: string, body: string, headers: Record<string, string> = {}) {
  return new Promise<{ status: number }>((resolve, reject) => {
    const request = httpRequest(url, {
      method: "POST",
      headers: { ...headers, "Transfer-Encoding": "chunked" },
    }, response => {
      response.resume();
      response.once("end", () => resolve({ status: response.statusCode ?? 0 }));
    });
    request.once("error", reject);
    request.write(body.slice(0, Math.ceil(body.length / 2)));
    request.end(body.slice(Math.ceil(body.length / 2)));
  });
}

async function cleanupPilotRows() {
  const db = await getDb();
  if (!db) throw new Error("DATABASE_URL is required for Moneybird pilot tests");
  await db.delete(subscriptionAuditEvents).where(and(
    eq(subscriptionAuditEvents.customerId, customerId),
    eq(subscriptionAuditEvents.action, "moneybird_native_checkout_prepared"),
  ));
  const pilotSubscriptions = await db.select({ id: subscriptions.id }).from(subscriptions).where(and(
    eq(subscriptions.provider, "moneybird"),
    eq(subscriptions.customerId, customerId),
    inArray(subscriptions.propertyId, [propertyId, otherPropertyId]),
  ));
  const ids = pilotSubscriptions.map(row => row.id);
  if (ids.length > 0) {
    await db.delete(subscriptionAuditEvents).where(inArray(subscriptionAuditEvents.subscriptionId, ids));
    await db.delete(paymentTransactions).where(inArray(paymentTransactions.subscriptionId, ids));
    await db.delete(subscriptions).where(inArray(subscriptions.id, ids));
  }
  await db.delete(paymentCheckoutRequests).where(and(
    eq(paymentCheckoutRequests.provider, "moneybird"),
    eq(paymentCheckoutRequests.customerId, customerId),
  ));
  await db.delete(paymentWebhookEvents).where(and(
    eq(paymentWebhookEvents.provider, "moneybird"),
    eq(paymentWebhookEvents.resourceId, invoiceId),
  ));
  await db.delete(paymentWebhookEvents).where(and(
    eq(paymentWebhookEvents.provider, "moneybird"),
    eq(paymentWebhookEvents.resourceId, "900000000000004"),
  ));
  await db.delete(paymentWebhookEvents).where(and(
    eq(paymentWebhookEvents.provider, "moneybird"),
    eq(paymentWebhookEvents.resourceId, "900000000000006"),
  ));
  await db.delete(paymentWebhookEvents).where(and(
    eq(paymentWebhookEvents.provider, "moneybird"),
    eq(paymentWebhookEvents.resourceId, "900000000000010"),
  ));
  await db.delete(paymentWebhookEvents).where(and(
    eq(paymentWebhookEvents.provider, "moneybird"),
    eq(paymentWebhookEvents.resourceId, "900000000000011"),
  ));
}

const describePilot = process.env.DATABASE_URL ? describe : describe.skip;

describe("Moneybird commercial payment verification", () => {
  it("accepts exact signed bytes and rejects changed or stale deliveries", () => {
    const body = Buffer.from('{ "action": "payment" }');
    const now = 1795290000;
    const digest = createHmac("sha256", secret).update(now + ".").update(body).digest("hex");
    const header = `t=${now},v1=${"0".repeat(64)},v1=${digest}`;
    expect(validMoneybirdSignature(body, header, secret, now)).toBe(true);
    expect(validMoneybirdSignature(Buffer.from("{}"), header, secret, now)).toBe(false);
    expect(validMoneybirdSignature(body, header, secret, now + 301)).toBe(false);
  });

  it("requires administration, contact, product, subscription and exact paid amount", () => {
    expect(verifiedPremiumInvoice(invoice, invoiceId, productId, providerSubscriptionId)).not.toBeNull();
    for (const change of [
      { contact_id: "504438928151938730" },
      { payments: [{ payment_transaction_id: paymentTransactionId, price: "9.94" }] },
      { total_paid: "9.94" },
      { total_unpaid: "0.01" },
      { details: [{ product_id: "504438928151225636" }] },
      { subscription_id: "900000000000004" },
      { state: "open" },
    ]) {
      expect(verifiedPremiumInvoice({ ...invoice, ...change }, invoiceId, productId, providerSubscriptionId, contactId)).toBeNull();
    }
  });

  it("requires native provider keys and exact pilot identity, independently of cached links and webhook secrets", () => {
    vi.stubEnv("MONEYBIRD_PILOT_ENABLED", "true");
    vi.stubEnv("MONEYBIRD_ADMINISTRATION_ID", administrationId);
    vi.stubEnv("MONEYBIRD_DIGITAL_PRODUCT_ID", productId);
    vi.stubEnv("MONEYBIRD_API_TOKEN", "synthetic-token");
    vi.stubEnv("MONEYBIRD_WEBHOOK_SECRET", secret);
    vi.stubEnv("MONEYBIRD_PILOT_EMAIL", "pilot@example.test");
    vi.stubEnv("MONEYBIRD_PILOT_CONTACT_ID", contactId);
    vi.stubEnv("MONEYBIRD_LINK_SETUP_TOKEN", "");
    expect(moneybirdPilotAvailable("pilot@example.test")).toBe(false);
    vi.stubEnv("MONEYBIRD_LINK_SETUP_TOKEN", "synthetic-settings-token");
    vi.stubEnv("MONEYBIRD_DIGITAL_CHECKOUT_URL", "");
    vi.stubEnv("MONEYBIRD_WEBHOOK_SECRET", "");
    expect(moneybirdPilotAvailable("pilot@example.test")).toBe(true);
    expect(moneybirdPilotAvailable("other@example.test")).toBe(false);
    vi.stubEnv("MONEYBIRD_PILOT_ENABLED", "false");
    expect(moneybirdPilotAvailable("pilot@example.test")).toBe(false);
    vi.unstubAllEnvs();
  });
});

describePilot("Moneybird pilot route — synthetic database proof", () => {
  let server: Server | undefined;
  let url = "";
  let originalPropertyCustomerId: number | null | undefined;
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const native = nativeFixtureResponse(url);
    if (native) return native;
    if (url.includes("moneybird_payments_mandate.json")) {
      return new Response(JSON.stringify({ type: "idealtestissuer5", sepa_mandate: true, created_at: "2022-04-07T13:31:09.000Z" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify(invoice), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  const realFetch = globalThis.fetch;

  beforeAll(async () => {
    vi.stubEnv("MONEYBIRD_PILOT_ENABLED", "true");
    vi.stubEnv("MONEYBIRD_ADMINISTRATION_ID", administrationId);
    vi.stubEnv("MONEYBIRD_DIGITAL_PRODUCT_ID", productId);
    vi.stubEnv("MONEYBIRD_API_TOKEN", "synthetic-token");
    vi.stubEnv("MONEYBIRD_LINK_SETUP_TOKEN", "synthetic-settings-token");
    vi.stubEnv("MONEYBIRD_WEBHOOK_SECRET", secret);
    vi.stubEnv("MONEYBIRD_PILOT_EMAIL", "pilot@example.test");
    vi.stubEnv("MONEYBIRD_PILOT_CONTACT_ID", contactId);
    vi.stubEnv("MONEYBIRD_DIGITAL_CHECKOUT_URL", "https://mnbrd.com/s/personal-checkout");
    vi.stubEnv("MONEYBIRD_DIGITAL_ONE_TIME_CHECKOUT_URL", "https://mnbrd.com/p/one-time-checkout");
    vi.stubGlobal("fetch", fetchMock);

    const db = await getDb();
    if (!db) throw new Error("Test database unavailable");
    const [customer] = await db.select({ id: customers.id, userId: customers.userId }).from(customers).where(eq(customers.id, customerId)).limit(1);
    const [property] = await db.select({ id: properties.id, customerId: properties.customerId }).from(properties).where(eq(properties.id, propertyId)).limit(1);
    const [member] = await db.select({ id: propertyMembers.id, status: propertyMembers.status, role: propertyMembers.role }).from(propertyMembers).where(and(
      eq(propertyMembers.userId, userId),
      eq(propertyMembers.propertyId, propertyId),
    )).limit(1);
    expect(customer).toMatchObject({ id: customerId, userId });
    expect(property).toMatchObject({ id: propertyId, customerId });
    expect(member).toMatchObject({ status: "active", role: "owner" });
    originalPropertyCustomerId = property.customerId;
    await cleanupPilotRows();

    const app = express().use("/moneybird", moneybirdRouter);
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing test address");
    url = `http://127.0.0.1:${address.port}/moneybird`;
  });

  beforeEach(async () => {
    const db = await getDb();
    if (!db) throw new Error("Test database unavailable");
    if (originalPropertyCustomerId === undefined) throw new Error("Original fixture customerId missing");
    await db.update(properties).set({ customerId: originalPropertyCustomerId }).where(eq(properties.id, propertyId));
    await cleanupPilotRows();
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      const native = nativeFixtureResponse(url);
      if (native) return native;
      if (url.includes("moneybird_payments_mandate.json")) return new Response(JSON.stringify({ type: "idealtestissuer5", sepa_mandate: true, created_at: "2022-04-07T13:31:09.000Z" }), { status: 200, headers: { "Content-Type": "application/json" } });
      return new Response(JSON.stringify(invoice), { status: 200, headers: { "Content-Type": "application/json" } });
    });
  });

  afterAll(async () => {
    try {
      const db = await getDb();
      if (db && originalPropertyCustomerId !== undefined) {
        await db.update(properties).set({ customerId: originalPropertyCustomerId }).where(eq(properties.id, propertyId));
      }
      await cleanupPilotRows();
    } finally {
      server?.close();
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });

  it("returns health for zero-byte POSTs of every content type without pilot, database, or provider access", async () => {
    const db = await getDb();
    if (!db) throw new Error("Test database unavailable");
    const before = await db.select({ id: paymentWebhookEvents.id }).from(paymentWebhookEvents);
    vi.stubEnv("MONEYBIRD_PILOT_ENABLED", "false");

    expect((await realFetch(url)).status).toBe(200);
    expect((await realFetch(url, { method: "POST", body: Buffer.alloc(0) })).status).toBe(200);
    expect((await realFetch(url, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: Buffer.alloc(0) })).status).toBe(200);
    expect((await realFetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: Buffer.alloc(0) })).status).toBe(200);
    expect((await chunkedPost(url, "", { "Content-Type": "application/json" })).status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await db.select({ id: paymentWebhookEvents.id }).from(paymentWebhookEvents)).toHaveLength(before.length);
    vi.stubEnv("MONEYBIRD_PILOT_ENABLED", "true");
  });

  it("answers the unsigned JSON registration probe without opening the payment gate", async () => {
    vi.stubEnv("MONEYBIRD_PILOT_ENABLED", "false");
    expect((await realFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "test" }),
    })).status).toBe(200);
    expect((await realFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "ping" }),
    })).status).toBe(200);
    vi.stubEnv("MONEYBIRD_PILOT_ENABLED", "true");
  });

  it("answers unknown non-financial JSON registration probes with 2xx across content types", async () => {
    vi.stubEnv("MONEYBIRD_PILOT_ENABLED", "false");
    for (const contentType of [undefined, "application/json", "application/x-www-form-urlencoded", "text/plain"]) {
      const headers = contentType ? { "Content-Type": contentType } : undefined;
      const response = await realFetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify({ probe: "moneybird-registration", nonce: "synthetic" }),
      });
      expect(response.status).toBeGreaterThanOrEqual(200);
      expect(response.status).toBeLessThan(300);
      expect((await realFetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify({ action: "test" }),
      })).status).toBe(200);
    }
    vi.stubEnv("MONEYBIRD_PILOT_ENABLED", "true");
  });

  it("rejects non-empty unsigned POSTs of every content type before any database write", async () => {
    const db = await getDb();
    if (!db) throw new Error("Test database unavailable");
    const body = JSON.stringify({ administration_id: administrationId, entity_type: "SalesInvoice", entity_id: "900000000000010", action: paidActionForTest(), entity: { contact_id: contactId, subscription_id: providerSubscriptionId } });
    expect((await realFetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body })).status).toBe(401);
    expect((await realFetch(url, { method: "POST", body: Buffer.from(body) })).status).toBe(401);
    expect((await realFetch(url, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body })).status).toBe(401);
    expect((await chunkedPost(url, body, { "Content-Type": "application/json" })).status).toBe(401);
    expect(await db.select().from(paymentWebhookEvents).where(eq(paymentWebhookEvents.resourceId, "900000000000010"))).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("accepts a signed commercial contact and keeps it pending when no local binding exists", async () => {
    const db = await getDb();
    if (!db) throw new Error("Test database unavailable");
    const otherContactId = "504438928151938730";
    const otherInvoice = { ...invoice, contact_id: otherContactId, id: "900000000000011" };
    fetchMock.mockImplementationOnce(async (input: RequestInfo | URL) => new Response(JSON.stringify({ type: "idealtestissuer5", sepa_mandate: true, created_at: "2022-04-07T13:31:09.000Z" }), { status: 200, headers: { "Content-Type": "application/json" } }));
    fetchMock.mockImplementationOnce(async () => new Response(JSON.stringify(otherInvoice), { status: 200, headers: { "Content-Type": "application/json" } }));
    const body = JSON.stringify({ administration_id: administrationId, entity_type: "SalesInvoice", entity_id: "900000000000011", action: paidActionForTest(), entity: { contact_id: otherContactId, subscription_id: providerSubscriptionId } });
    expect((await realFetch(url, { method: "POST", headers: signedBody(body), body })).status).toBe(200);
    expect(await db.select().from(paymentWebhookEvents).where(eq(paymentWebhookEvents.resourceId, "900000000000011"))).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("creates a pending subscription before checkout and auto-links it from the paid webhook", async () => {
    const db = await getDb();
    if (!db) throw new Error("Test database unavailable");
    const request = await createMoneybirdCheckoutRequest({ userId, userEmail: "pilot@example.test", customerId, propertyId });
    const [pendingSubscription] = await db.select().from(subscriptions).where(and(
      eq(subscriptions.customerId, customerId),
      eq(subscriptions.propertyId, propertyId),
      eq(subscriptions.provider, "moneybird"),
    )).limit(1);
    expect(pendingSubscription).toMatchObject({ status: "pending", providerCustomerId: contactId, providerSubscriptionId: null });
    await db.insert(subscriptions).values({
      customerId,
      propertyId: otherPropertyId,
      planCode: "digital",
      status: "pending",
      currency: "EUR",
      amountMinor: 995,
      vatRateBps: 2100,
      vatAmountMinor: 173,
      provider: "moneybird",
      providerCustomerId: contactId,
    });

    const body = JSON.stringify({
      administration_id: administrationId,
      entity_type: "SalesInvoice",
      entity_id: invoiceId,
      action: "sales_invoice_state_changed_to_paid",
      entity: { contact_id: contactId, subscription_id: providerSubscriptionId },
    });
    expect((await realFetch(url, { method: "POST", headers: signedBody(body), body })).status).toBe(200);
    const [processedEvent] = await db.select().from(paymentWebhookEvents).where(eq(paymentWebhookEvents.resourceId, invoiceId)).limit(1);
    expect(processedEvent).toMatchObject({ status: "processed", requestId: request.requestId });
    expect(JSON.parse(processedEvent.payload ?? "{}")).toEqual({
      administration_id: administrationId,
      entity_type: "SalesInvoice",
      entity_id: invoiceId,
      action: "sales_invoice_state_changed_to_paid",
      entity: { contact_id: contactId, subscription_id: providerSubscriptionId },
    });
    expect(await db.select().from(paymentTransactions).where(eq(paymentTransactions.customerId, customerId))).toMatchObject([
      expect.objectContaining({ mandateId: null }),
    ]);
    const [activeSubscription] = await db.select().from(subscriptions).where(and(eq(subscriptions.customerId, customerId), eq(subscriptions.propertyId, propertyId))).limit(1);
    expect(activeSubscription).toMatchObject({ status: "active", providerSubscriptionId });
    expect(await db.select().from(paymentWebhookEvents).where(eq(paymentWebhookEvents.resourceId, invoiceId))).toMatchObject([
      expect.objectContaining({ status: "processed" }),
    ]);
    const [otherSubscription] = await db.select().from(subscriptions).where(eq(subscriptions.propertyId, otherPropertyId)).limit(1);
    expect(otherSubscription).toMatchObject({ status: "pending", providerSubscriptionId: null });
  });

  it("rejects a checkout request for the second property without active membership", async () => {
    await expect(createMoneybirdCheckoutRequest({
      userId,
      userEmail: "pilot@example.test",
      customerId,
      propertyId: otherPropertyId,

    })).rejects.toThrow("ACTIVE_PROPERTY_MEMBERSHIP_REQUIRED");
    const db = await getDb();
    if (!db) throw new Error("Test database unavailable");
    expect(await db.select().from(paymentCheckoutRequests).where(and(
      eq(paymentCheckoutRequests.customerId, customerId),
      eq(paymentCheckoutRequests.propertyId, otherPropertyId),
    ))).toHaveLength(0);
  });

  it("reuses the same pending checkout request on a double click", async () => {
    const db = await getDb();
    if (!db) throw new Error("Test database unavailable");
    const first = await createMoneybirdCheckoutRequest({ userId, userEmail: "pilot@example.test", customerId, propertyId });
    const second = await createMoneybirdCheckoutRequest({ userId, userEmail: "pilot@example.test", customerId, propertyId });
    expect(first.requestId).toBe(second.requestId);
    expect(first.reused).toBe(false);
    expect(second.reused).toBe(true);
    expect(second.checkoutUrl).toBe("https://mnbrd.com/s/personal-checkout");
    expect(await db.select().from(paymentCheckoutRequests).where(and(
      eq(paymentCheckoutRequests.customerId, customerId),
      eq(paymentCheckoutRequests.propertyId, propertyId),
    ))).toHaveLength(1);
  });

  it("is idempotent for duplicates and concurrent deliveries", async () => {
    const db = await getDb();
    if (!db) throw new Error("Test database unavailable");
    await createMoneybirdCheckoutRequest({ userId, userEmail: "pilot@example.test", customerId, propertyId });
    const body = JSON.stringify({ administration_id: administrationId, entity_type: "SalesInvoice", entity_id: invoiceId, action: paidActionForTest(), entity: { contact_id: contactId, subscription_id: providerSubscriptionId } });
    const responses = await Promise.all([
      realFetch(url, { method: "POST", headers: signedBody(body), body }),
      realFetch(url, { method: "POST", headers: signedBody(body), body }),
      realFetch(url, { method: "POST", headers: signedBody(body), body }),
    ]);
    expect(responses.map(response => response.status)).toEqual([200, 200, 200]);
    await realFetch(url, { method: "POST", headers: signedBody(body), body });
    expect(await db.select().from(paymentTransactions).where(eq(paymentTransactions.customerId, customerId))).toHaveLength(1);
    expect(await db.select().from(paymentWebhookEvents).where(eq(paymentWebhookEvents.resourceId, invoiceId))).toHaveLength(1);
  });

  it("fails closed when two possible requests exist for the same contact", async () => {
    const db = await getDb();
    if (!db) throw new Error("Test database unavailable");
    await createMoneybirdCheckoutRequest({ userId, userEmail: "pilot@example.test", customerId, propertyId });
    const secondRequestId = `${requestPrefix}ambiguous`;
    await db.insert(paymentCheckoutRequests).values({ requestId: secondRequestId, userId, customerId, propertyId, provider: "moneybird", providerCustomerId: contactId, status: "pending_link" });
    const body = JSON.stringify({ administration_id: administrationId, entity_type: "SalesInvoice", entity_id: "900000000000004", action: paidActionForTest(), entity: { contact_id: contactId, subscription_id: "900000000000005" } });
    const ambiguousInvoice = { ...invoice, id: "900000000000004", subscription_id: "900000000000005" };
    fetchMock.mockImplementationOnce(async () => new Response(JSON.stringify({ type: "idealtestissuer5", sepa_mandate: true, created_at: "2022-04-07T13:31:09.000Z" }), { status: 200, headers: { "Content-Type": "application/json" } }));
    fetchMock.mockImplementationOnce(async () => new Response(JSON.stringify(ambiguousInvoice), { status: 200, headers: { "Content-Type": "application/json" } }));
    expect((await realFetch(url, { method: "POST", headers: signedBody(body), body })).status).toBe(200);
    const [event] = await db.select().from(paymentWebhookEvents).where(eq(paymentWebhookEvents.resourceId, "900000000000004")).limit(1);
    expect(event).toMatchObject({ status: "pending_link", errorMessage: "AMBIGUOUS_CHECKOUT_BINDING" });
    expect(await db.select().from(paymentTransactions).where(eq(paymentTransactions.customerId, customerId))).toHaveLength(0);
    expect(await db.select().from(subscriptions).where(eq(subscriptions.propertyId, otherPropertyId))).toHaveLength(0);
  });

  it("stores but does not activate an unpaid invoice", async () => {
    const db = await getDb();
    if (!db) throw new Error("Test database unavailable");
    const unpaidInvoiceId = "900000000000006";
    const unpaidSubscriptionId = "900000000000007";
    const request = await createMoneybirdCheckoutRequest({ userId, userEmail: "pilot@example.test", customerId, propertyId });
    await db.update(subscriptions).set({ providerSubscriptionId: unpaidSubscriptionId }).where(and(
      eq(subscriptions.customerId, customerId),
      eq(subscriptions.propertyId, propertyId),
      eq(subscriptions.provider, "moneybird"),
      eq(subscriptions.status, "pending"),
    ));
    const unpaidInvoice = { ...invoice, id: unpaidInvoiceId, subscription_id: unpaidSubscriptionId, total_paid: "0.00", total_unpaid: "9.95", payments: [{ payment_transaction_id: "900000000000008", price: "0.00" }] };
    fetchMock.mockImplementationOnce(async () => new Response(JSON.stringify({ type: "idealtestissuer5", sepa_mandate: true, created_at: "2022-04-07T13:31:09.000Z" }), { status: 200, headers: { "Content-Type": "application/json" } }));
    fetchMock.mockImplementationOnce(async () => new Response(JSON.stringify(unpaidInvoice), { status: 200, headers: { "Content-Type": "application/json" } }));
    const body = JSON.stringify({ administration_id: administrationId, entity_type: "SalesInvoice", entity_id: unpaidInvoiceId, action: paidActionForTest(), entity: { contact_id: contactId, subscription_id: unpaidSubscriptionId } });
    expect((await realFetch(url, { method: "POST", headers: signedBody(body), body })).status).toBe(200);
    const [event] = await db.select().from(paymentWebhookEvents).where(eq(paymentWebhookEvents.resourceId, unpaidInvoiceId)).limit(1);
    expect(event).toMatchObject({ status: "ignored", errorMessage: "INVOICE_VALIDATION_FAILED" });
    const [subscription] = await db.select().from(subscriptions).where(eq(subscriptions.providerSubscriptionId, unpaidSubscriptionId)).limit(1);
    expect(subscription).toMatchObject({ status: "pending" });
    expect(await db.select().from(paymentTransactions).where(eq(paymentTransactions.customerId, customerId))).toHaveLength(0);
    expect(request.status).toBe("pending_link");
  });
  it("keeps delivery pending when SEPA mandate is not active", async () => {
    const db = await getDb();
    if (!db) throw new Error("Test database unavailable");
    const request = await createMoneybirdCheckoutRequest({ userId, userEmail: "pilot@example.test", customerId, propertyId });
    fetchMock.mockImplementationOnce(async () => new Response(JSON.stringify({ sepa_mandate: false }), { status: 200, headers: { "Content-Type": "application/json" } }));
    const body = JSON.stringify({ administration_id: administrationId, entity_type: "SalesInvoice", entity_id: "900000000000012", action: paidActionForTest(), entity: { contact_id: contactId, subscription_id: providerSubscriptionId } });
    expect((await realFetch(url, { method: "POST", headers: signedBody(body), body })).status).toBe(200);
    const [event] = await db.select().from(paymentWebhookEvents).where(eq(paymentWebhookEvents.resourceId, "900000000000012")).limit(1);
    expect(event).toMatchObject({ status: "pending_link", errorMessage: "SEPA_MANDATE_NOT_ACTIVE" });
    expect(await db.select().from(paymentTransactions).where(eq(paymentTransactions.customerId, customerId))).toHaveLength(0);
    expect(request.status).toBe("pending_link");
  });

  it("rejects an invalid mandate response without inventing an identifier", async () => {
    const db = await getDb();
    if (!db) throw new Error("Test database unavailable");
    const request = await createMoneybirdCheckoutRequest({ userId, userEmail: "pilot@example.test", customerId, propertyId });
    fetchMock.mockImplementationOnce(async () => new Response(JSON.stringify({ sepa_mandate: "true", mandate_id: contactId }), { status: 200, headers: { "Content-Type": "application/json" } }));
    const body = JSON.stringify({ administration_id: administrationId, entity_type: "SalesInvoice", entity_id: "900000000000013", action: paidActionForTest(), entity: { contact_id: contactId, subscription_id: providerSubscriptionId } });
    expect((await realFetch(url, { method: "POST", headers: signedBody(body), body })).status).toBe(200);
    const [event] = await db.select().from(paymentWebhookEvents).where(eq(paymentWebhookEvents.resourceId, "900000000000013")).limit(1);
    expect(event).toMatchObject({ status: "pending_link", errorMessage: "MANDATE_CHECK_PENDING" });
    expect(await db.select().from(paymentTransactions).where(eq(paymentTransactions.customerId, customerId))).toHaveLength(0);
    expect(request.status).toBe("pending_link");
  });

  function nativePaymentFixture(mandateActive = true, paid = true, dateOnlyPaidAt = false, bookingDayOffset = 0) {
    const createdAt = new Date();
    const createdTimestamp = createdAt.toISOString();
    const today = createdTimestamp.slice(0, 10);
    const bookingDay = new Date(createdAt);
    bookingDay.setUTCDate(bookingDay.getUTCDate() + bookingDayOffset);
    const paymentDate = bookingDay.toISOString().slice(0, 10);
    const nativeInvoice = {
      ...invoice, administration_id: administrationId, workflow_id: "800000000000002",
      recurring_sales_invoice_id: "800000000000004", invoice_date: today,
      paid_at: dateOnlyPaidAt ? paymentDate : createdTimestamp,
      created_at: createdTimestamp,
      payments: dateOnlyPaidAt
        ? invoice.payments.map(payment => ({ ...payment, created_at: createdTimestamp, payment_date: paymentDate }))
        : invoice.payments,
      ...(paid ? {} : { state: "open", total_paid: "0.00", total_unpaid: "9.95" }),
    };
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      const json = (data: unknown) => new Response(JSON.stringify(data), { status: 200, headers: { "Content-Type": "application/json" } });
      if (url.includes("/subscriptions.json")) return json([{
        id: providerSubscriptionId, administration_id: administrationId, contact_id: contactId,
        product_id: productId, frequency: 1, frequency_type: "month", start_date: today,
        end_date: null, cancelled_at: null, recurring_sales_invoice_id: "800000000000004",
      }]);
      if (url.includes("/sales_invoices.json")) return json([{ id: invoiceId, subscription_id: providerSubscriptionId }]);
      if (url.includes("/sales_invoices/")) return json(nativeInvoice);
      if (url.includes("moneybird_payments_mandate.json")) return json({ sepa_mandate: mandateActive, created_at: "2022-04-07T13:31:09.000Z" });
      const response = nativeFixtureResponse(url);
      if (!response) throw new Error("Unexpected synthetic provider request");
      return response;
    });
  }

  it("resolves the own active billing customer and activates a null-legacy address exactly once without restoring a legacy customer link", async () => {
    const db = await getDb();
    if (!db) throw new Error("Test database unavailable");
    if (originalPropertyCustomerId === undefined) throw new Error("Original fixture customerId missing");
    try {
      await db.update(properties).set({ customerId: null }).where(eq(properties.id, propertyId));
      const activeCustomers = await db.select({ id: customers.id }).from(customers).where(and(
        eq(customers.userId, userId), eq(customers.isActive, true),
      ));
      expect(activeCustomers).toEqual([{ id: customerId }]);
      const [member] = await db.select({ status: propertyMembers.status, role: propertyMembers.role }).from(propertyMembers).where(and(
        eq(propertyMembers.userId, userId), eq(propertyMembers.propertyId, propertyId),
      )).limit(1);
      expect(member).toMatchObject({ status: "active", role: "owner" });
      const resolvedCustomerId = await resolveMoneybirdCheckoutCustomer({ userId, userEmail: "pilot@example.test", propertyId });
      expect(resolvedCustomerId).toBe(customerId);
      const input = { userId, userEmail: "pilot@example.test", customerId: resolvedCustomerId, propertyId };
      const request = await createMoneybirdCheckoutRequest(input);
      const [pending] = await db.select().from(subscriptions).where(and(
        eq(subscriptions.customerId, customerId), eq(subscriptions.propertyId, propertyId), eq(subscriptions.provider, "moneybird"),
      )).limit(1);
      expect(pending).toMatchObject({ customerId, propertyId, status: "pending", providerSubscriptionId: null });
      nativePaymentFixture();
      const results = await Promise.all([verifyMoneybirdNativeCheckout(input), verifyMoneybirdNativeCheckout(input)]);
      expect(results).toEqual([{ status: "active", propertyId }, { status: "active", propertyId }]);
      const providerCalls = fetchMock.mock.calls.length;
      await expect(verifyMoneybirdNativeCheckout(input)).resolves.toEqual({ status: "active", propertyId });
      expect(fetchMock).toHaveBeenCalledTimes(providerCalls);
      const [property] = await db.select({ customerId: properties.customerId, subscriptionActive: properties.subscriptionActive, subscriptionType: properties.subscriptionType })
        .from(properties).where(eq(properties.id, propertyId)).limit(1);
      expect(property).toEqual({ customerId: null, subscriptionActive: true, subscriptionType: "digital" });
      const activeSubscriptions = await db.select().from(subscriptions).where(and(
        eq(subscriptions.customerId, customerId), eq(subscriptions.propertyId, propertyId), eq(subscriptions.provider, "moneybird"),
      ));
      expect(activeSubscriptions).toHaveLength(1);
      expect(activeSubscriptions[0]).toMatchObject({ id: pending.id, status: "active", providerSubscriptionId });
      const payments = await db.select().from(paymentTransactions).where(eq(paymentTransactions.subscriptionId, pending.id));
      expect(payments).toHaveLength(1);
      expect(payments[0]).toMatchObject({ customerId, mandateId: null, amountMinor: 995 });
      const audits = await db.select().from(subscriptionAuditEvents).where(eq(subscriptionAuditEvents.correlationKey, `moneybird:activated:${invoiceId}`));
      expect(audits).toHaveLength(1);
      expect(JSON.parse(audits[0].metadata ?? "{}")).toMatchObject({ verificationSource: "moneybird_native_api", propertyId });
      const [checkout] = await db.select().from(paymentCheckoutRequests).where(eq(paymentCheckoutRequests.requestId, request.requestId)).limit(1);
      expect(checkout).toMatchObject({ customerId, propertyId, status: "consumed" });
      expect(await db.select().from(paymentWebhookEvents).where(eq(paymentWebhookEvents.resourceId, invoiceId))).toHaveLength(0);
      expect(await db.select().from(subscriptions).where(eq(subscriptions.propertyId, otherPropertyId))).toHaveLength(0);
    } finally {
      await db.update(properties).set({ customerId: originalPropertyCustomerId }).where(eq(properties.id, propertyId));
    }
  });

  it("activates exactly the bound property from native API evidence without fabricating a webhook", async () => {
    const db = await getDb();
    if (!db) throw new Error("Test database unavailable");
    await createMoneybirdCheckoutRequest({ userId, userEmail: "pilot@example.test", customerId, propertyId });
    nativePaymentFixture();
    await expect(verifyMoneybirdNativeCheckout({ userId, userEmail: "pilot@example.test", customerId, propertyId })).resolves.toEqual({ status: "active", propertyId });
    const [subscription] = await db.select().from(subscriptions).where(eq(subscriptions.propertyId, propertyId)).limit(1);
    expect(subscription).toMatchObject({ status: "active", providerSubscriptionId });
    const transactions = await db.select().from(paymentTransactions).where(eq(paymentTransactions.subscriptionId, subscription.id));
    expect(transactions).toHaveLength(1);
    expect(transactions[0]).toMatchObject({ mandateId: null, amountMinor: 995 });
    expect(await db.select().from(paymentWebhookEvents).where(eq(paymentWebhookEvents.resourceId, invoiceId))).toHaveLength(0);
    const [audit] = await db.select().from(subscriptionAuditEvents).where(eq(subscriptionAuditEvents.correlationKey, `moneybird:activated:${invoiceId}`));
    expect(JSON.parse(audit.metadata ?? "{}")).toMatchObject({ verificationSource: "moneybird_native_api", propertyId });
    expect(await db.select().from(subscriptions).where(eq(subscriptions.propertyId, otherPropertyId))).toHaveLength(0);
  });

  it.each([0, 2])("activates date-only paid_at with a booking-day offset of %i and fresh payment evidence exactly once without changing another property", async (bookingDayOffset) => {
    const db = await getDb();
    if (!db) throw new Error("Test database unavailable");
    const input = { userId, userEmail: "pilot@example.test", customerId, propertyId };
    const otherPropertyBefore = await db.select().from(properties).where(eq(properties.id, otherPropertyId));
    expect(otherPropertyBefore).toHaveLength(1);
    await createMoneybirdCheckoutRequest(input);
    nativePaymentFixture(true, true, true, bookingDayOffset);

    await expect(verifyMoneybirdNativeCheckout(input)).resolves.toEqual({ status: "active", propertyId });
    const providerCalls = fetchMock.mock.calls.length;
    await expect(verifyMoneybirdNativeCheckout(input)).resolves.toEqual({ status: "active", propertyId });
    await expect(verifyMoneybirdNativeCheckout(input)).resolves.toEqual({ status: "active", propertyId });
    expect(fetchMock).toHaveBeenCalledTimes(providerCalls);

    const activeSubscriptions = await db.select().from(subscriptions).where(and(
      eq(subscriptions.customerId, customerId), eq(subscriptions.propertyId, propertyId), eq(subscriptions.provider, "moneybird"),
    ));
    expect(activeSubscriptions).toHaveLength(1);
    expect(activeSubscriptions[0]).toMatchObject({ status: "active", providerSubscriptionId });
    const transactions = await db.select().from(paymentTransactions).where(eq(paymentTransactions.subscriptionId, activeSubscriptions[0].id));
    expect(transactions).toHaveLength(1);
    expect(transactions[0]).toMatchObject({ customerId, amountMinor: 995, mandateId: null });
    const [property] = await db.select({ subscriptionActive: properties.subscriptionActive, subscriptionType: properties.subscriptionType })
      .from(properties).where(eq(properties.id, propertyId)).limit(1);
    expect(property).toEqual({ subscriptionActive: true, subscriptionType: "digital" });
    expect(await db.select().from(subscriptionAuditEvents).where(eq(subscriptionAuditEvents.correlationKey, `moneybird:activated:${invoiceId}`))).toHaveLength(1);
    expect(await db.select().from(paymentWebhookEvents).where(eq(paymentWebhookEvents.resourceId, invoiceId))).toHaveLength(0);
    expect(await db.select().from(subscriptions).where(eq(subscriptions.propertyId, otherPropertyId))).toHaveLength(0);
    expect(await db.select().from(properties).where(eq(properties.id, otherPropertyId))).toEqual(otherPropertyBefore);
  });

  it("handles concurrent native checks with one payment and one activation audit", async () => {
    const db = await getDb();
    if (!db) throw new Error("Test database unavailable");
    await createMoneybirdCheckoutRequest({ userId, userEmail: "pilot@example.test", customerId, propertyId });
    nativePaymentFixture();
    const input = { userId, userEmail: "pilot@example.test", customerId, propertyId };
    const results = await Promise.all([verifyMoneybirdNativeCheckout(input), verifyMoneybirdNativeCheckout(input)]);
    expect(results.map(result => result.status)).toEqual(["active", "active"]);
    expect(await db.select().from(paymentTransactions).where(eq(paymentTransactions.customerId, customerId))).toHaveLength(1);
    expect(await db.select().from(subscriptionAuditEvents).where(eq(subscriptionAuditEvents.correlationKey, `moneybird:activated:${invoiceId}`))).toHaveLength(1);
  });

  it("waits for full payment and an active mandate, then recovers without a second checkout", async () => {
    const db = await getDb();
    if (!db) throw new Error("Test database unavailable");
    await createMoneybirdCheckoutRequest({ userId, userEmail: "pilot@example.test", customerId, propertyId });
    const input = { userId, userEmail: "pilot@example.test", customerId, propertyId };
    nativePaymentFixture(true, false);
    await expect(verifyMoneybirdNativeCheckout(input)).resolves.toMatchObject({ status: "pending_payment" });
    nativePaymentFixture(false, true);
    await expect(verifyMoneybirdNativeCheckout(input)).resolves.toMatchObject({ status: "pending_mandate" });
    expect(await db.select().from(paymentTransactions).where(eq(paymentTransactions.customerId, customerId))).toHaveLength(0);
    nativePaymentFixture(true, true);
    await expect(verifyMoneybirdNativeCheckout(input)).resolves.toMatchObject({ status: "active" });
    await expect(verifyMoneybirdNativeCheckout(input)).resolves.toMatchObject({ status: "active" });
    expect(await db.select().from(paymentTransactions).where(eq(paymentTransactions.customerId, customerId))).toHaveLength(1);
  });
});

function paidActionForTest(): string {
  return "sales_invoice_state_changed_to_paid";
}
