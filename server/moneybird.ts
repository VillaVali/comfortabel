import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import express from "express";
import { and, desc, eq, inArray, isNull, ne, or } from "drizzle-orm";
import { z } from "zod";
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
import { SUBSCRIPTION_PRICES } from "../shared/const";
import {
  generateNativeMoneybirdSalesLink,
  listNativeMoneybirdInvoices,
  listNativeMoneybirdSubscriptions,
  nativeCheckoutSnapshotSchema,
  nativeMoneybirdSettings,
  prepareNativeMoneybirdContext,
  selectNewNativeSubscription,
  verifyNativeMoneybirdContact,
} from "./moneybirdHosted";

const paidAction = "sales_invoice_state_changed_to_paid";
const amountMinor = Math.round(SUBSCRIPTION_PRICES.digital * 100);
const vatRateBps = 2100;
const vatAmountMinor = 173;
const remoteId = z.string().regex(/^\d{1,30}$/);
const settingsSchema = z.object({
  administration: remoteId,
  product: remoteId,
  apiToken: z.string().min(1),
  secret: z.string().min(1),
});
const eventSchema = z.object({
  administration_id: remoteId,
  entity_type: z.string(),
  entity_id: remoteId,
  action: z.string(),
  entity: z.object({
    contact_id: remoteId,
    subscription_id: remoteId.nullish(),
  }),
});
const mandateSchema = z.object({
  // GET .../moneybird_payments_mandate.json does not document a unique ID.
  // Contact IDs must never be reused as mandate IDs.
  sepa_mandate: z.boolean(),
  type: z.string().nullish(),
  created_at: z.string().datetime().nullish(),
}).passthrough();
const invoiceSchema = z.object({
  id: remoteId,
  contact_id: remoteId,
  subscription_id: remoteId,
  state: z.literal("paid"),
  currency: z.literal("EUR"),
  total_price_incl_tax: z.string(),
  total_paid: z.string(),
  total_unpaid: z.string(),
  details: z.tuple([z.object({ product_id: remoteId })]),
  payments: z.tuple([z.object({ payment_transaction_id: remoteId, price: z.string() })]),
});

type MoneybirdSettings = z.infer<typeof settingsSchema>;
type MoneybirdEvent = z.infer<typeof eventSchema>;
type MoneybirdInvoice = z.infer<typeof invoiceSchema>;
type MoneybirdMandate = z.infer<typeof mandateSchema>;
type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

function cents(value: string): number {
  if (!/^\d{1,8}(?:\.\d{1,2}0*)?$/.test(value)) return NaN;
  const [whole, fraction = ""] = value.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0").slice(0, 2));
}

function payloadHash(raw: Buffer): string {
  return createHash("sha256").update(raw).digest("hex");
}

function plusOneMonth(date: Date): Date {
  const result = new Date(date);
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + 1);
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

function moneybirdSettings(): MoneybirdSettings | null {
  const parsed = settingsSchema.safeParse({
    administration: process.env.MONEYBIRD_ADMINISTRATION_ID,
    product: process.env.MONEYBIRD_DIGITAL_PRODUCT_ID,
    apiToken: process.env.MONEYBIRD_API_TOKEN,
    secret: process.env.MONEYBIRD_WEBHOOK_SECRET,
  });
  return parsed.success ? parsed.data : null;
}

/**
 * Executes the documented Moneybird cancellation endpoint. The customer
 * cancellation request does not call this automatically; an explicitly
 * authorized admin/reconciliation workflow must invoke it.
 */
export async function cancelMoneybirdProviderSubscription(input: {
  providerSubscriptionId: string;
  endDate?: Date;
}, fetchImpl: typeof fetch = fetch): Promise<{ status: number }> {
  if (process.env.BILLING_V2_ENABLED === "true" && process.env.BILLING_V2_PROVIDER_WRITES_ENABLED !== "true") throw new Error("BILLING_PROVIDER_WRITES_DISABLED");
  if (!remoteId.safeParse(input.providerSubscriptionId).success) {
    throw new Error("MONEYBIRD_SUBSCRIPTION_ID_INVALID");
  }
  const settings = moneybirdSettings();
  if (!settings) throw new Error("MONEYBIRD_PROVIDER_CANCELLATION_UNAVAILABLE");
  const endDate = input.endDate ?? new Date();
  const response = await fetchImpl(
    `https://moneybird.com/api/v2/${settings.administration}/subscriptions/${input.providerSubscriptionId}.json`,
    {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${settings.apiToken}`,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ subscription: { end_date: endDate.toISOString().slice(0, 10) } }),
      signal: AbortSignal.timeout(5000),
      redirect: "error",
    },
  );
  if (!response.ok) throw new Error(`MONEYBIRD_SUBSCRIPTION_CANCEL_HTTP_${response.status}`);
  return { status: response.status };
}

function pilotBinding(): { email: string; contactId: string } | null {
  const email = process.env.MONEYBIRD_PILOT_EMAIL?.trim().toLowerCase();
  const contactId = process.env.MONEYBIRD_PILOT_CONTACT_ID?.trim();
  if (!email || !contactId || !/^\S+@\S+\.\S+$/.test(email) || !remoteId.safeParse(contactId).success) return null;
  return { email, contactId };
}

export function validMoneybirdSignature(raw: Buffer, header: string, secret: string, now: number): boolean {
  const fields = header.split(",").map(field => field.trim());
  const timestamps = fields.filter(field => /^t=\d{1,12}$/.test(field));
  if (timestamps.length !== 1) return false;
  const timestamp = timestamps[0].slice(2);
  if (Math.abs(now - Number(timestamp)) > 300) return false;
  const expected = createHmac("sha256", secret).update(timestamp + ".").update(raw).digest();
  return fields.some(field => {
    if (!/^v1=[a-f0-9]{64}$/i.test(field)) return false;
    const actual = Buffer.from(field.slice(3), "hex");
    return actual.length === expected.length && timingSafeEqual(expected, actual);
  });
}

function isRegistrationProbe(raw: Buffer): boolean {
  if (raw.length === 0 || raw.length > 4096) return false;
  // The signing secret is returned only after creation. A signature on a
  // non-financial probe therefore cannot be required to match a secret yet.
  // This branch only acknowledges health; it never authenticates an event.
  const text = raw.toString("utf8").trim();
  if (/^(?:test|ping)$/i.test(text)) return true;
  try {
    const payload = JSON.parse(text);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return false;
    const record = payload as Record<string, unknown>;
    // Administration/webhook metadata is not proof of a financial event.
    // Reject event identity and payment data at every nesting level instead.
    const eventOrPaymentKeys = new Set([
      "entity_type", "entity_id", "entity",
      "contact_id", "subscription_id", "invoice_id", "payment_transaction_id",
      "state", "currency", "total_price_incl_tax", "total_paid", "total_unpaid",
      "details", "payments", "price", "product_id",
    ]);
    const containsEventData = (value: unknown): boolean => {
      if (!value || typeof value !== "object") return false;
      return Object.entries(value).some(([key, nested]) =>
        eventOrPaymentKeys.has(key.toLowerCase())
        || (key.toLowerCase() === "action" && nested !== "test" && nested !== "ping")
        || containsEventData(nested));
    };
    if (containsEventData(record)) return false;
    return true;
  } catch {
    return false;
  }
}

export function verifiedPremiumInvoice(payload: unknown, invoiceId: string, productId: string, subscriptionId: string, expectedContactId?: string) {
  const parsed = invoiceSchema.safeParse(payload);
  if (!parsed.success) return null;
  const invoice = parsed.data;
  return invoice.id === invoiceId
    && invoice.subscription_id === subscriptionId
    && (!expectedContactId || invoice.contact_id === expectedContactId)
    && invoice.details[0].product_id === productId
    && cents(invoice.payments[0].price) === amountMinor
    && cents(invoice.total_price_incl_tax) === amountMinor
    && cents(invoice.total_paid) === amountMinor
    && cents(invoice.total_unpaid) === 0
    ? invoice
    : null;
}

export function verifiedNativePremiumInvoice(payload: unknown, expected: {
  administrationId: string; contactId: string; productId: string;
  workflowId: string; subscriptionId: string; recurringId: string | null;
  preparedAt: string; periodEnd: string;
}) {
  // Moneybird documents paid_at as an ISO date, not necessarily a timestamp.
  // Validate calendar days strictly; Date.parse alone normalizes e.g. February 30.
  const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
    const millis = Date.parse(`${value}T00:00:00.000Z`);
    return Number.isFinite(millis) && new Date(millis).toISOString().slice(0, 10) === value;
  });
  const scope = z.object({
    id: remoteId, administration_id: remoteId, workflow_id: remoteId,
    recurring_sales_invoice_id: remoteId.nullish(),
    invoice_date: calendarDate,
    paid_at: z.union([calendarDate, z.string().datetime({ offset: true })]),
    created_at: z.string().datetime({ offset: true }).optional(),
    payments: z.tuple([z.object({
      created_at: z.string().datetime({ offset: true }).optional(),
      payment_date: calendarDate.optional(),
    })]),
  }).safeParse(payload);
  const preparedAt = Date.parse(expected.preparedAt);
  const now = Date.now();
  if (!scope.success || scope.data.administration_id !== expected.administrationId
    || scope.data.workflow_id !== expected.workflowId
    || expected.recurringId !== null && scope.data.recurring_sales_invoice_id !== expected.recurringId
    || scope.data.invoice_date < expected.preparedAt.slice(0, 10)
    || scope.data.invoice_date >= expected.periodEnd
    || !Number.isFinite(preparedAt)) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(scope.data.paid_at)) {
    // A book date is not a payment timestamp and may be later than today.
    // Require fresh provider invoice AND payment records instead; never invent
    // a paid time. New-contract baseline and all financial checks stay mandatory.
    const createdAt = Date.parse(scope.data.created_at ?? "");
    const payment = scope.data.payments[0];
    const paymentCreatedAt = Date.parse(payment.created_at ?? "");
    if (!Number.isFinite(createdAt) || createdAt < preparedAt - 300000 || createdAt > now + 300000
      || !Number.isFinite(paymentCreatedAt) || paymentCreatedAt < preparedAt - 300000 || paymentCreatedAt > now + 300000
      || payment.payment_date !== scope.data.paid_at
      || scope.data.paid_at < expected.preparedAt.slice(0, 10)
      || scope.data.paid_at >= expected.periodEnd) return null;
  } else if (Date.parse(scope.data.paid_at) < preparedAt - 300000
    || Date.parse(scope.data.paid_at) > now + 300000) return null;
  return verifiedPremiumInvoice(payload, scope.data.id, expected.productId, expected.subscriptionId, expected.contactId);
}

export function moneybirdEnabled(): boolean {
  if (process.env.BILLING_V2_ENABLED === "true") return moneybirdSettings() !== null && nativeMoneybirdSettings() !== null;
  return process.env.MONEYBIRD_PILOT_ENABLED === "true" && moneybirdSettings() !== null && pilotBinding() !== null;
}

export function moneybirdPilotAvailable(email: string | null | undefined): boolean {
  if (process.env.BILLING_V2_ENABLED === "true") return nativeMoneybirdSettings() !== null;
  const pilot = pilotBinding();
  return process.env.MONEYBIRD_PILOT_ENABLED === "true" && nativeMoneybirdSettings() !== null
    && !!pilot && email?.trim().toLowerCase() === pilot.email;
}

export async function moneybirdPilotReady(email: string | null | undefined): Promise<boolean> {
  if (!moneybirdPilotAvailable(email)) return false;
  try {
    await verifyNativeMoneybirdContact(nativeMoneybirdSettings()!, pilotBinding()!.contactId, pilotBinding()!.email);
    return true;
  } catch { return false; }
}

/** Billing belongs to the signed-in member, not the nullable legacy address link.
 * No customer is created and no property ownership/link is changed here.
 */
export async function resolveMoneybirdCheckoutCustomer(input: {
  userId: number; userEmail: string | null | undefined; propertyId: number;
}): Promise<number> {
  if (process.env.BILLING_V2_ENABLED === "true") {
    const { resolveBillingScope } = await import("./billingService");
    return (await resolveBillingScope(input)).customerId;
  }
  if (!moneybirdPilotAvailable(input.userEmail)) throw new Error("MONEYBIRD_PILOT_UNAVAILABLE");
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  const rows = await db.select({ customerId: customers.id }).from(customers)
    .innerJoin(properties, eq(properties.id, input.propertyId))
    .innerJoin(propertyMembers, and(
      eq(propertyMembers.propertyId, properties.id), eq(propertyMembers.userId, input.userId),
      eq(propertyMembers.status, "active"), ne(propertyMembers.role, "pending_applicant"),
    )).where(and(
      eq(customers.userId, input.userId), eq(customers.isActive, true),
      eq(properties.isActive, true),
      or(isNull(properties.customerId), eq(properties.customerId, customers.id)),
    )).limit(2);
  if (!rows.length) throw new Error("ACTIVE_PROPERTY_MEMBERSHIP_REQUIRED");
  if (rows.length !== 1) throw new Error("MONEYBIRD_BILLING_CUSTOMER_AMBIGUOUS");
  return rows[0].customerId;
}

/** Create the immutable server-side binding before the hosted checkout starts. */
export async function createMoneybirdCheckoutRequest(input: {
  userId: number;
  userEmail: string | null | undefined;
  customerId: number;
  propertyId: number;
}): Promise<{ requestId: string; provider: "moneybird"; status: "pending_link"; checkoutUrl: string; reused: boolean }> {
  if (process.env.BILLING_V2_ENABLED === "true") return (await import("./billingService")).createBillingCheckout(input);
  const settings = nativeMoneybirdSettings();
  if (process.env.MONEYBIRD_PILOT_ENABLED !== "true" || !settings) throw new Error("MONEYBIRD_PILOT_UNAVAILABLE");
  if (!input.userEmail) throw new Error("CUSTOMER_EMAIL_REQUIRED");
  const pilot = pilotBinding();
  if (!pilot || input.userEmail.trim().toLowerCase() !== pilot.email) throw new Error("MONEYBIRD_PILOT_ACCOUNT_REQUIRED");
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");

  const [scope] = await db.select({
    customerId: customers.id,
    customerUserId: customers.userId,
    customerEmail: customers.email,
    customerFirstName: customers.firstName,
    customerLastName: customers.lastName,
    customerCompanyName: customers.companyName,
    propertyId: properties.id,
    propertyCustomerId: properties.customerId,
    memberId: propertyMembers.id,
  }).from(customers)
    .innerJoin(properties, eq(properties.id, input.propertyId))
    .innerJoin(propertyMembers, and(
      eq(propertyMembers.propertyId, input.propertyId),
      eq(propertyMembers.userId, input.userId),
      eq(propertyMembers.status, "active"),
      ne(propertyMembers.role, "pending_applicant"),
    ))
    .where(and(
      eq(customers.id, input.customerId),
      eq(customers.userId, input.userId),
      eq(properties.isActive, true),
    )).limit(1);

  if (!scope || scope.customerId !== input.customerId || scope.propertyId !== input.propertyId
    || scope.propertyCustomerId !== null && scope.propertyCustomerId !== input.customerId || !scope.memberId) {
    throw new Error("ACTIVE_PROPERTY_MEMBERSHIP_REQUIRED");
  }

  if (![input.userEmail, scope.customerEmail].some(email => email?.trim().toLowerCase() === pilot.email)) {
    throw new Error("MONEYBIRD_PILOT_CONTACT_EMAIL_MISMATCH");
  }
  // The pilot never creates or mutates a provider contact. Contact binding is
  // supplied by protected configuration and re-checked on every webhook.
  const providerCustomerId = pilot.contactId;
  await verifyNativeMoneybirdContact(settings, providerCustomerId, pilot.email);
  const context = await prepareNativeMoneybirdContext(settings, providerCustomerId);

  let requestId = `mbreq_${randomUUID()}`;
  let reused = false;

  await db.transaction(async tx => {
    // Serialize this customer's checkout bindings across application instances.
    await tx.select({ id: customers.id }).from(customers)
      .where(eq(customers.id, input.customerId)).limit(1).for("update");
    const [existing] = await tx.select({ requestId: paymentCheckoutRequests.requestId, providerCustomerId: paymentCheckoutRequests.providerCustomerId })
      .from(paymentCheckoutRequests)
      .where(and(
        eq(paymentCheckoutRequests.userId, input.userId),
        eq(paymentCheckoutRequests.customerId, input.customerId),
        eq(paymentCheckoutRequests.propertyId, input.propertyId),
        eq(paymentCheckoutRequests.provider, "moneybird"),
        eq(paymentCheckoutRequests.providerCustomerId, providerCustomerId),
        inArray(paymentCheckoutRequests.status, ["pending_link", "linked"]),
      ))
      .limit(1);
    if (existing) {
      if (existing.providerCustomerId !== providerCustomerId) throw new Error("MONEYBIRD_NATIVE_CONTACT_BINDING_CHANGED");
      requestId = existing.requestId;
      reused = true;
    } else {
      const [otherPending] = await tx.select({ id: paymentCheckoutRequests.id }).from(paymentCheckoutRequests)
      .where(and(
        eq(paymentCheckoutRequests.provider, "moneybird"),
        eq(paymentCheckoutRequests.providerCustomerId, providerCustomerId),
        inArray(paymentCheckoutRequests.status, ["pending_link", "linked"]),
      )).limit(1);
    if (otherPending) throw new Error("MONEYBIRD_NATIVE_OTHER_CHECKOUT_PENDING");

    const [pendingSubscription] = await tx.select({ id: subscriptions.id })
      .from(subscriptions)
      .where(and(
        eq(subscriptions.customerId, input.customerId),
        eq(subscriptions.propertyId, input.propertyId),
        eq(subscriptions.provider, "moneybird"),
        eq(subscriptions.providerCustomerId, providerCustomerId),
        eq(subscriptions.status, "pending"),
        isNull(subscriptions.providerSubscriptionId),
      )).limit(1);
    if (!pendingSubscription) {
      await tx.insert(subscriptions).values({
        customerId: input.customerId,
        propertyId: input.propertyId,
        planCode: "digital",
        status: "pending",
        currency: "EUR",
        amountMinor,
        vatRateBps,
        vatAmountMinor,
        provider: "moneybird",
        providerCustomerId,
      });
    }

    await tx.insert(paymentCheckoutRequests).values({
      requestId,
      userId: input.userId,
      customerId: input.customerId,
      propertyId: input.propertyId,
      provider: "moneybird",
      providerCustomerId,
      status: "pending_link",
    });
    }
    const [snapshot] = await tx.select({ id: subscriptionAuditEvents.id }).from(subscriptionAuditEvents)
      .where(eq(subscriptionAuditEvents.correlationKey, `moneybird:native:${requestId}`)).limit(1);
    if (!snapshot) await tx.insert(subscriptionAuditEvents).values({
      customerId: input.customerId,
      action: "moneybird_native_checkout_prepared",
      reason: "verified_monthly_template_and_workflow",
      correlationKey: `moneybird:native:${requestId}`,
      metadata: JSON.stringify({
        requestId, propertyId: input.propertyId,
        templateId: context.templateId, workflowId: context.workflowId,
        productId: settings.product, administrationId: settings.administration,
        baselineSubscriptionIds: context.baselineSubscriptionIds,
        preparedAt: new Date().toISOString(),
      }),
    });
  });

  // Official /sales_link endpoint. Only the customer can authorize payment.
  // Never cache this one-hour URL in configuration or trust its path as proof.
  const checkoutUrl = await generateNativeMoneybirdSalesLink(context, providerCustomerId);
  return {
    requestId,
    provider: "moneybird",
    status: "pending_link",
    checkoutUrl,
    reused,
  };
}

/** No client payment claim or provider ID is accepted; all evidence is re-read. */
export async function verifyMoneybirdNativeCheckout(input: {
  userId: number; userEmail: string | null | undefined; customerId: number; propertyId: number;
}): Promise<{ status: "active" | "not_started" | "pending_contract" | "pending_payment" | "pending_mandate"; propertyId: number }> {
  if (process.env.BILLING_V2_ENABLED === "true") return (await import("./billingService")).verifyBillingCheckout(input);
  if (!moneybirdPilotAvailable(input.userEmail)) throw new Error("MONEYBIRD_PILOT_UNAVAILABLE");
  const settings = nativeMoneybirdSettings()!;
  const pilot = pilotBinding()!;
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  const [scope] = await db.select({ id: customers.id }).from(customers)
    .innerJoin(properties, and(eq(properties.id, input.propertyId),
      or(isNull(properties.customerId), eq(properties.customerId, customers.id))))
    .innerJoin(propertyMembers, and(
      eq(propertyMembers.propertyId, properties.id), eq(propertyMembers.userId, input.userId),
      eq(propertyMembers.status, "active"), ne(propertyMembers.role, "pending_applicant"),
    )).where(and(eq(customers.id, input.customerId), eq(customers.userId, input.userId),
      eq(properties.id, input.propertyId), eq(properties.isActive, true))).limit(1);
  if (!scope) throw new Error("ACTIVE_PROPERTY_MEMBERSHIP_REQUIRED");
  const result = (status: "active" | "not_started" | "pending_contract" | "pending_payment" | "pending_mandate") => ({ status, propertyId: input.propertyId });
  const [request] = await db.select().from(paymentCheckoutRequests).where(and(
    eq(paymentCheckoutRequests.userId, input.userId), eq(paymentCheckoutRequests.customerId, input.customerId),
    eq(paymentCheckoutRequests.propertyId, input.propertyId), eq(paymentCheckoutRequests.provider, "moneybird"),
    eq(paymentCheckoutRequests.providerCustomerId, pilot.contactId),
    inArray(paymentCheckoutRequests.status, ["pending_link", "linked", "consumed"]),
  )).orderBy(desc(paymentCheckoutRequests.createdAt), desc(paymentCheckoutRequests.id)).limit(1);
  if (!request) return result("not_started");
  if (request.status === "consumed") {
    const [active] = await db.select({ id: subscriptions.id }).from(subscriptions).where(and(
      eq(subscriptions.provider, "moneybird"), eq(subscriptions.providerCustomerId, pilot.contactId),
      eq(subscriptions.providerSubscriptionId, request.providerSubscriptionId ?? ""),
      eq(subscriptions.customerId, input.customerId), eq(subscriptions.propertyId, input.propertyId),
      eq(subscriptions.status, "active"),
    )).limit(1);
    return result(active ? "active" : "pending_payment");
  }
  const [audit] = await db.select({ metadata: subscriptionAuditEvents.metadata }).from(subscriptionAuditEvents)
    .where(and(eq(subscriptionAuditEvents.customerId, input.customerId),
      eq(subscriptionAuditEvents.correlationKey, `moneybird:native:${request.requestId}`))).limit(1);
  let snapshot;
  try { snapshot = nativeCheckoutSnapshotSchema.safeParse(JSON.parse(audit?.metadata ?? "null")); }
  catch { throw new Error("MONEYBIRD_NATIVE_BASELINE_REQUIRED"); }
  if (!snapshot.success || snapshot.data.requestId !== request.requestId || snapshot.data.propertyId !== input.propertyId
    || snapshot.data.administrationId !== settings.administration || snapshot.data.productId !== settings.product) {
    throw new Error("MONEYBIRD_NATIVE_BASELINE_REQUIRED");
  }
  await verifyNativeMoneybirdContact(settings, pilot.contactId, pilot.email);
  const context = await prepareNativeMoneybirdContext(settings, pilot.contactId, fetch, true);
  if (context.templateId !== snapshot.data.templateId || context.workflowId !== snapshot.data.workflowId) {
    throw new Error("MONEYBIRD_NATIVE_TEMPLATE_CHANGED");
  }
  const remote = selectNewNativeSubscription(await listNativeMoneybirdSubscriptions(settings, pilot.contactId), snapshot.data, pilot.contactId);
  if (!remote) return result("pending_contract");
  if (request.providerSubscriptionId && request.providerSubscriptionId !== remote.id) throw new Error("MONEYBIRD_NATIVE_SUBSCRIPTION_BINDING_CHANGED");
  const bindings = await db.select().from(paymentCheckoutRequests).where(and(
    eq(paymentCheckoutRequests.provider, "moneybird"), eq(paymentCheckoutRequests.providerCustomerId, pilot.contactId),
    or(inArray(paymentCheckoutRequests.status, ["pending_link", "linked"]),
      and(eq(paymentCheckoutRequests.requestId, request.requestId), eq(paymentCheckoutRequests.status, "consumed"))),
    or(isNull(paymentCheckoutRequests.providerSubscriptionId), eq(paymentCheckoutRequests.providerSubscriptionId, remote.id)),
  ));
  if (bindings.length !== 1 || bindings[0].requestId !== request.requestId) throw new Error("AMBIGUOUS_CHECKOUT_BINDING");
  const periodStart = new Date(`${remote.start_date}T00:00:00.000Z`);
  const periodEnd = plusOneMonth(periodStart);
  const invoices = await listNativeMoneybirdInvoices(settings, pilot.contactId, remote.recurring_sales_invoice_id);
  const evidence: MoneybirdInvoice[] = [];
  const readSettings = { administration: settings.administration, apiToken: settings.invoiceToken };
  for (const raw of invoices) {
    const candidate = z.object({ id: remoteId, subscription_id: remoteId.nullish() }).safeParse(raw);
    if (!candidate.success || candidate.data.subscription_id !== remote.id) continue;
    const invoice = verifiedNativePremiumInvoice(await fetchMoneybirdInvoice(readSettings, candidate.data.id), {
      administrationId: settings.administration, contactId: pilot.contactId, productId: settings.product,
      workflowId: context.workflowId, subscriptionId: remote.id, recurringId: remote.recurring_sales_invoice_id,
      preparedAt: snapshot.data.preparedAt, periodEnd: periodEnd.toISOString().slice(0, 10),
    });
    if (invoice) evidence.push(invoice);
  }
  if (evidence.length > 1) throw new Error("MONEYBIRD_NATIVE_AMBIGUOUS_INVOICE");
  if (evidence.length === 0) return result("pending_payment");
  const mandate = await fetchMoneybirdMandate(readSettings, pilot.contactId);
  if (!mandate.sepa_mandate) return result("pending_mandate");
  const invoice = evidence[0];
  let local = await findBoundSubscription(db, invoice);
  if (!local) {
    await autoLinkPendingSubscription(db, invoice, request);
    // Another instance may have linked the same row while this call waited.
    local = await findBoundSubscription(db, invoice);
  }
  if (!local || local.customerId !== input.customerId || local.propertyId !== input.propertyId) {
    throw new Error("CHECKOUT_REQUEST_SCOPE_MISMATCH");
  }
  await activatePaidSubscription(db, null, invoice, request.requestId, mandate, {
    source: "moneybird_native_api", periodStart, periodEnd,
  });
  return result("active");
}

export async function fetchMoneybirdMandate(settings: Pick<MoneybirdSettings, "administration" | "apiToken">, contactId: string, fetchImpl: typeof fetch = fetch): Promise<MoneybirdMandate> {
  const response = await fetchImpl(
    `https://moneybird.com/api/v2/${settings.administration}/contacts/${contactId}/moneybird_payments_mandate.json`,
    {
      headers: { Authorization: `Bearer ${settings.apiToken}`, Accept: "application/json" },
      signal: AbortSignal.timeout(5000),
      redirect: "error",
    },
  );
  if (!response.ok) throw new Error(`MONEYBIRD_MANDATE_HTTP_${response.status}`);
  const parsed = mandateSchema.safeParse(await response.json());
  if (!parsed.success) throw new Error("MONEYBIRD_MANDATE_RESPONSE_INVALID");
  return parsed.data;
}

export async function fetchMoneybirdInvoice(settings: Pick<MoneybirdSettings, "administration" | "apiToken">, invoiceId: string, fetchImpl: typeof fetch = fetch): Promise<unknown> {
  const response = await fetchImpl(
    `https://moneybird.com/api/v2/${settings.administration}/sales_invoices/${invoiceId}.json`,
    {
      headers: { Authorization: `Bearer ${settings.apiToken}`, Accept: "application/json" },
      signal: AbortSignal.timeout(5000),
      redirect: "error",
    },
  );
  if (!response.ok) throw new Error(`MONEYBIRD_INVOICE_HTTP_${response.status}`);
  return response.json();
}

async function findCheckoutRequests(db: Db, contactId: string, subscriptionId: string) {
  return db.select().from(paymentCheckoutRequests).where(and(
    eq(paymentCheckoutRequests.provider, "moneybird"),
    eq(paymentCheckoutRequests.providerCustomerId, contactId),
    inArray(paymentCheckoutRequests.status, ["pending_link", "linked"]),
    or(
      isNull(paymentCheckoutRequests.providerSubscriptionId),
      eq(paymentCheckoutRequests.providerSubscriptionId, subscriptionId),
    ),
  ));
}

async function findBoundSubscription(db: Db, invoice: MoneybirdInvoice) {
  const [subscription] = await db.select().from(subscriptions).where(and(
    eq(subscriptions.provider, "moneybird"),
    eq(subscriptions.providerCustomerId, invoice.contact_id),
    eq(subscriptions.providerSubscriptionId, invoice.subscription_id),
  )).limit(1);
  return subscription;
}

async function autoLinkPendingSubscription(db: Db, invoice: MoneybirdInvoice, request: typeof paymentCheckoutRequests.$inferSelect): Promise<boolean> {
  return db.transaction(async tx => {
    const candidates = await tx.select({ id: subscriptions.id }).from(subscriptions).where(and(
      eq(subscriptions.provider, "moneybird"),
      eq(subscriptions.customerId, request.customerId),
      eq(subscriptions.propertyId, request.propertyId),
      eq(subscriptions.providerCustomerId, invoice.contact_id),
      eq(subscriptions.status, "pending"),
      isNull(subscriptions.providerSubscriptionId),
    )).limit(2).for("update");
    if (candidates.length !== 1) return false;

    await tx.update(subscriptions).set({
      providerSubscriptionId: invoice.subscription_id,
    }).where(eq(subscriptions.id, candidates[0].id));
    await tx.update(paymentCheckoutRequests).set({
      providerSubscriptionId: invoice.subscription_id,
      status: "linked",
      linkedAt: new Date(),
    }).where(eq(paymentCheckoutRequests.id, request.id));
    return true;
  });
}

async function markWebhook(db: Db, eventId: number, status: "pending_link" | "failed" | "ignored" | "processed", errorMessage?: string, requestId?: string) {
  await db.update(paymentWebhookEvents).set({
    status,
    errorMessage: errorMessage ?? null,
    requestId: requestId ?? undefined,
    processedAt: status === "processed" || status === "ignored" || status === "failed" ? new Date() : null,
  }).where(eq(paymentWebhookEvents.id, eventId));
}

async function activatePaidSubscription(
  db: Db,
  eventId: number | null,
  invoice: MoneybirdInvoice,
  requestId: string,
  mandate: Pick<MoneybirdMandate, "sepa_mandate" | "created_at" | "type">,
  evidence?: { source: "moneybird_native_api"; periodStart: Date; periodEnd: Date },
) {
  await db.transaction(async tx => {
    const [subscription] = await tx.select().from(subscriptions).where(and(
      eq(subscriptions.provider, "moneybird"),
      eq(subscriptions.providerSubscriptionId, invoice.subscription_id),
      eq(subscriptions.providerCustomerId, invoice.contact_id),
    )).limit(1).for("update");
    if (!subscription) throw new Error("LOCAL_SUBSCRIPTION_NOT_LINKED");
    if (subscription.planCode !== "digital"
      || subscription.currency !== "EUR" || subscription.amountMinor !== amountMinor) {
      throw new Error("LOCAL_SUBSCRIPTION_SCOPE_INVALID");
    }
    if (!subscription.propertyId) throw new Error("SUBSCRIPTION_PROPERTY_REQUIRED");

    const [request] = await tx.select().from(paymentCheckoutRequests).where(and(
      eq(paymentCheckoutRequests.requestId, requestId),
      eq(paymentCheckoutRequests.provider, "moneybird"),
      eq(paymentCheckoutRequests.providerCustomerId, invoice.contact_id),
      eq(paymentCheckoutRequests.customerId, subscription.customerId),
      eq(paymentCheckoutRequests.propertyId, subscription.propertyId),
    )).limit(1).for("update");
    if (!request) throw new Error("CHECKOUT_REQUEST_SCOPE_MISMATCH");

    const [member] = await tx.select({ id: propertyMembers.id }).from(propertyMembers)
      .innerJoin(customers, eq(customers.userId, propertyMembers.userId))
      .innerJoin(properties, eq(properties.id, propertyMembers.propertyId))
      .where(and(
        eq(customers.id, subscription.customerId),
        eq(propertyMembers.userId, request.userId),
        eq(propertyMembers.propertyId, subscription.propertyId),
        eq(propertyMembers.status, "active"),
        ne(propertyMembers.role, "pending_applicant"),
        eq(properties.isActive, true),
        or(isNull(properties.customerId), eq(properties.customerId, subscription.customerId)),
      )).limit(1).for("update");
    if (!member) throw new Error("ACTIVE_PROPERTY_MEMBERSHIP_REQUIRED");

    const idempotencyKey = `moneybird:initial:${invoice.id}`;
    const [existingPayment] = await tx.select({ id: paymentTransactions.id }).from(paymentTransactions)
      .where(eq(paymentTransactions.idempotencyKey, idempotencyKey)).limit(1).for("update");
    if (existingPayment) {
      if (eventId !== null) await tx.update(paymentWebhookEvents).set({ status: "processed", errorMessage: null, requestId, processedAt: new Date() })
        .where(eq(paymentWebhookEvents.id, eventId));
      return;
    }
    if (subscription.status !== "pending" || request.status === "consumed") throw new Error("LOCAL_SUBSCRIPTION_SCOPE_INVALID");
    await tx.insert(paymentTransactions).values({
      subscriptionId: subscription.id,
      customerId: subscription.customerId,
      provider: "moneybird",
      providerPaymentId: invoice.payments[0].payment_transaction_id,
      // The official mandate endpoint has no unique mandate ID. Never use
      // the contact ID as a substitute; retain only verified evidence.
      mandateId: null,
      idempotencyKey,
      transactionType: "initial",
      status: "paid",
      currency: "EUR",
      amountMinor,
    });

    const start = evidence?.periodStart ?? subscription.currentPeriodStart ?? new Date();
    const end = evidence?.periodEnd ?? subscription.currentPeriodEnd ?? plusOneMonth(start);
    await tx.update(subscriptions).set({
      status: "active",
      currentPeriodStart: start,
      currentPeriodEnd: end,
      renewalAt: end,
    }).where(eq(subscriptions.id, subscription.id));
    await tx.update(properties).set({
      subscriptionType: "digital",
      subscriptionActive: true,
      subscriptionStartDate: start,
      subscriptionEndDate: end,
    }).where(eq(properties.id, subscription.propertyId));
    await tx.update(paymentCheckoutRequests).set({ status: "consumed", consumedAt: new Date(), linkedAt: new Date() })
      .where(eq(paymentCheckoutRequests.id, request.id));

    const correlationKey = `moneybird:activated:${invoice.id}`;
    const [existingAudit] = await tx.select({ id: subscriptionAuditEvents.id }).from(subscriptionAuditEvents)
      .where(eq(subscriptionAuditEvents.correlationKey, correlationKey)).limit(1);
    if (!existingAudit) {
      await tx.insert(subscriptionAuditEvents).values({
        subscriptionId: subscription.id,
        customerId: subscription.customerId,
        action: "moneybird_initial_payment_succeeded",
        fromStatus: "pending",
        toStatus: "active",
        reason: "verified_paid_invoice",
        correlationKey,
        metadata: JSON.stringify({
          provider: "moneybird",
          invoiceId: invoice.id,
          propertyId: subscription.propertyId,
          requestId,
          verificationSource: evidence?.source ?? "signed_moneybird_webhook",
          mandateVerification: {
            source: "GET /contacts/{contact_id}/moneybird_payments_mandate.json",
            contactId: invoice.contact_id,
            sepaMandate: mandate.sepa_mandate,
            createdAt: mandate.created_at ?? null,
            type: mandate.type ?? null,
          },
        }),
      });
    }
    if (eventId !== null) await tx.update(paymentWebhookEvents).set({ status: "processed", errorMessage: null, requestId, processedAt: new Date() })
      .where(eq(paymentWebhookEvents.id, eventId));
  });
}

async function processStoredWebhookEvent(event: typeof paymentWebhookEvents.$inferSelect, settings: MoneybirdSettings) {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  const [currentEvent] = await db.select({ status: paymentWebhookEvents.status }).from(paymentWebhookEvents)
    .where(eq(paymentWebhookEvents.id, event.id)).limit(1);
  if (currentEvent?.status === "processed" || currentEvent?.status === "ignored") return currentEvent.status;
  const rawPayload = event.payload;
  if (!rawPayload) {
    await markWebhook(db, event.id, "failed", "WEBHOOK_PAYLOAD_MISSING");
    return "failed" as const;
  }
  const parsedEvent = eventSchema.safeParse(JSON.parse(rawPayload));
  if (!parsedEvent.success) {
    await markWebhook(db, event.id, "failed", "WEBHOOK_PAYLOAD_INVALID");
    return "failed" as const;
  }
  const moneybirdEvent = parsedEvent.data;
  const subscriptionId = moneybirdEvent.entity?.subscription_id;
  if (!subscriptionId) {
    await markWebhook(db, event.id, "pending_link", "PROVIDER_SUBSCRIPTION_ID_MISSING");
    return "pending_link" as const;
  }

  let mandate: MoneybirdMandate;
  try {
    mandate = await fetchMoneybirdMandate(settings, moneybirdEvent.entity.contact_id);
  } catch {
    await markWebhook(db, event.id, "pending_link", "MANDATE_CHECK_PENDING");
    return "pending_link" as const;
  }
  if (!mandate.sepa_mandate) {
    await markWebhook(db, event.id, "pending_link", "SEPA_MANDATE_NOT_ACTIVE");
    return "pending_link" as const;
  }
  const invoice = verifiedPremiumInvoice(
    await fetchMoneybirdInvoice(settings, moneybirdEvent.entity_id),
    moneybirdEvent.entity_id,
    settings.product,
    subscriptionId,
    moneybirdEvent.entity.contact_id,
  );
  if (!invoice) {
    await markWebhook(db, event.id, "ignored", "INVOICE_VALIDATION_FAILED");
    return "ignored" as const;
  }
  if (invoice.contact_id !== moneybirdEvent.entity.contact_id) {
    await markWebhook(db, event.id, "ignored", "WEBHOOK_CONTACT_MISMATCH");
    return "ignored" as const;
  }

  const requests = await findCheckoutRequests(db, invoice.contact_id, invoice.subscription_id);
  if (requests.length !== 1) {
    await markWebhook(db, event.id, "pending_link", requests.length === 0 ? "LOCAL_SUBSCRIPTION_OR_REQUEST_NOT_LINKED" : "AMBIGUOUS_CHECKOUT_BINDING");
    return "pending_link" as const;
  }
  const request = requests[0];
  let subscription = await findBoundSubscription(db, invoice);
  if (!subscription) {
    await autoLinkPendingSubscription(db, invoice, request);
    subscription = await findBoundSubscription(db, invoice);
  }
  if (!subscription) {
    await markWebhook(db, event.id, "pending_link", "LOCAL_SUBSCRIPTION_NOT_LINKED", request.requestId);
    return "pending_link" as const;
  }
  if (subscription.customerId !== request.customerId || subscription.propertyId !== request.propertyId) {
    await markWebhook(db, event.id, "pending_link", "CHECKOUT_REQUEST_SCOPE_MISMATCH", request.requestId);
    return "pending_link" as const;
  }

  await activatePaidSubscription(db, event.id, invoice, request.requestId, mandate);
  return "processed" as const;
}

export async function reprocessPendingMoneybirdWebhooks(): Promise<{ processed: number; pending: number; failed: number }> {
  if (process.env.BILLING_V2_ENABLED === "true") {
    const result = await (await import("./billingService")).runBillingBatch({ limit: 25 });
    return { processed: result.processed, pending: result.retry + result.busy, failed: result.review };
  }
  const db = await getDb();
  const settings = moneybirdSettings();
  if (!db) throw new Error("Database unavailable");
  if (!settings) throw new Error("Moneybird pilot configuration unavailable");
  const pending = await db.select().from(paymentWebhookEvents).where(and(
    eq(paymentWebhookEvents.provider, "moneybird"),
    eq(paymentWebhookEvents.status, "pending_link"),
  ));
  let processed = 0;
  let waiting = 0;
  let failed = 0;
  for (const event of pending) {
    try {
      const result = await processStoredWebhookEvent(event, settings);
      if (result === "processed") processed += 1;
      else if (result === "pending_link") waiting += 1;
      else failed += 1;
    } catch (error) {
      await markWebhook(db, event.id, "failed", error instanceof Error ? error.message.slice(0, 255) : "REPROCESS_FAILED");
      failed += 1;
    }
  }
  return { processed, pending: waiting, failed };
}

/** Makes the provider subscription available locally and immediately drains pending links. */
export async function linkMoneybirdSubscription(input: { requestId: string; providerSubscriptionId: string }) {
  if (process.env.BILLING_V2_ENABLED === "true") throw new Error("BILLING_V2_PROVIDER_READBACK_REQUIRED");
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  const parsedSubscriptionId = remoteId.safeParse(input.providerSubscriptionId);
  if (!parsedSubscriptionId.success) throw new Error("INVALID_PROVIDER_SUBSCRIPTION_ID");
  const [request] = await db.select().from(paymentCheckoutRequests).where(eq(paymentCheckoutRequests.requestId, input.requestId)).limit(1);
  if (!request) throw new Error("CHECKOUT_REQUEST_NOT_FOUND");
  await db.update(paymentCheckoutRequests).set({ providerSubscriptionId: input.providerSubscriptionId, status: "linked", linkedAt: new Date() })
    .where(eq(paymentCheckoutRequests.id, request.id));
  await db.update(subscriptions).set({ providerSubscriptionId: input.providerSubscriptionId, providerCustomerId: request.providerCustomerId })
    .where(and(
      eq(subscriptions.customerId, request.customerId),
      eq(subscriptions.propertyId, request.propertyId),
      eq(subscriptions.provider, "moneybird"),
      isNull(subscriptions.providerSubscriptionId),
    ));
  return reprocessPendingMoneybirdWebhooks();
}

function eventIdentity(event: MoneybirdEvent): string {
  return `moneybird:${event.administration_id}:${event.entity_id}:${event.action}:${event.entity?.subscription_id ?? "none"}`;
}

export const moneybirdRouter = express.Router();
const webhookProcessing = new Map<number, Promise<string>>();
moneybirdRouter.get("/", (req, res) => {
  res.sendStatus(200);
});
moneybirdRouter.post("/", express.raw({ type: () => true, limit: "256kb", inflate: false }), async (req, res) => {
  if (Buffer.isBuffer(req.body) && req.body.length === 0) {
    res.sendStatus(200);
    return;
  }
  if (Buffer.isBuffer(req.body) && isRegistrationProbe(req.body)) {
    res.sendStatus(200);
    return;
  }
  if (!moneybirdEnabled()) { res.sendStatus(404); return; }
  const settings = moneybirdSettings();
  if (!settings) { res.sendStatus(503); return; }
  if (!Buffer.isBuffer(req.body) || !validMoneybirdSignature(
    req.body, req.get("Moneybird-Signature") ?? "", settings.secret, Math.floor(Date.now() / 1000),
  )) { res.sendStatus(401); return; }
  if (!/^application\/json(?:\s*;|$)/i.test(req.get("Content-Type") ?? "")) {
    res.sendStatus(415);
    return;
  }

  let payload: unknown;
  try {
    payload = JSON.parse(req.body.toString("utf8"));
  } catch {
    res.sendStatus(400);
    return;
  }
  const parsed = eventSchema.safeParse(payload);
  if (!parsed.success) { res.sendStatus(400); return; }
  const event = parsed.data;
  if (process.env.BILLING_V2_ENABLED === "true") {
    if (event.administration_id !== settings.administration || event.entity_type !== "SalesInvoice" || event.action.length > 80) { res.sendStatus(200); return; }
    try {
      await (await import("./billingService")).acceptBillingWebhook(event, req.body);
      res.sendStatus(200);
    } catch { res.sendStatus(503); }
    return;
  }
  if (event.administration_id !== settings.administration || event.action !== paidAction || event.entity_type !== "SalesInvoice") {
    res.sendStatus(200);
    return;
  }
  const pilot = pilotBinding();
  // Reject non-pilot contacts before any database access or provider invoice call.
  if (!pilot || event.entity.contact_id !== pilot.contactId) {
    res.sendStatus(200);
    return;
  }
  const db = await getDb();
  if (!db) { res.sendStatus(503); return; }
  const providerEventId = eventIdentity(event);
  let stored = (await db.select().from(paymentWebhookEvents).where(and(
    eq(paymentWebhookEvents.provider, "moneybird"),
    eq(paymentWebhookEvents.providerEventId, providerEventId),
  )).limit(1))[0];
  if (!stored) {
    try {
      const minimalPayload = JSON.stringify({
        administration_id: event.administration_id,
        entity_type: event.entity_type,
        entity_id: event.entity_id,
        action: event.action,
        entity: {
          contact_id: event.entity.contact_id,
          subscription_id: event.entity.subscription_id ?? null,
        },
      });
      await db.insert(paymentWebhookEvents).values({
        provider: "moneybird",
        providerEventId,
        idempotencyKey: providerEventId,
        eventType: event.action,
        resourceId: event.entity_id,
        status: "received",
        payloadHash: payloadHash(req.body),
        payload: minimalPayload,
      });
    } catch {
      // A concurrent delivery may have inserted the same event. Read it back and continue idempotently.
    }
    stored = (await db.select().from(paymentWebhookEvents).where(and(
      eq(paymentWebhookEvents.provider, "moneybird"),
      eq(paymentWebhookEvents.providerEventId, providerEventId),
    )).limit(1))[0];
  }
  if (!stored) { res.sendStatus(503); return; }
  if (stored.status === "processed" || stored.status === "ignored") { res.sendStatus(200); return; }

  try {
    const running = webhookProcessing.get(stored.id);
    if (running) {
      await running;
    } else {
      const processing = processStoredWebhookEvent(stored, settings);
      webhookProcessing.set(stored.id, processing);
      try {
        await processing;
      } finally {
        webhookProcessing.delete(stored.id);
      }
    }
    res.sendStatus(200);
  } catch (error) {
    await markWebhook(db, stored.id, "failed", error instanceof Error ? error.message.slice(0, 255) : "WEBHOOK_PROCESSING_FAILED");
    res.sendStatus(503);
  }
});
