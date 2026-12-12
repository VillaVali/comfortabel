import { z } from "zod";

const id = z.string().regex(/^\d{1,30}$/);
const settingsSchema = z.object({
  administration: id,
  product: id,
  settingsToken: z.string().min(1),
  invoiceToken: z.string().min(1),
});
export type NativeMoneybirdSettings = z.infer<typeof settingsSchema>;

// Native billing does not depend on a webhook secret or a cached expiring URL.
export function nativeMoneybirdSettings(): NativeMoneybirdSettings | null {
  const result = settingsSchema.safeParse({
    administration: process.env.MONEYBIRD_ADMINISTRATION_ID,
    product: process.env.MONEYBIRD_DIGITAL_PRODUCT_ID,
    settingsToken: process.env.MONEYBIRD_LINK_SETUP_TOKEN,
    invoiceToken: process.env.MONEYBIRD_API_TOKEN,
  });
  return result.success ? result.data : null;
}

const productSchema = z.object({
  id,
  administration_id: id,
  currency: z.literal("EUR"),
  price: z.string().regex(/^\d+(?:\.\d{1,8})?$/),
  frequency: z.literal(1),
  frequency_type: z.literal("month"),
  tax_rate_id: id,
});
const templateSchema = z.object({ id, administration_id: id, workflow_id: id, products: z.array(z.unknown()) });
const workflowSchema = z.object({
  id, administration_id: id, active: z.literal(true), currency: z.literal("EUR"),
  prices_are_incl_tax: z.boolean(),
  payment_methods: z.array(z.string()),
  collection_method: z.literal("adyen_recurring"),
});
const taxSchema = z.object({ id, administration_id: id, percentage: z.string(), active: z.literal(true), tax_rate_type: z.literal("sales_invoice") });

export const nativeSubscriptionSchema = z.object({
  id, administration_id: id, contact_id: id, product_id: id,
  frequency: z.number().int(), frequency_type: z.string(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  cancelled_at: z.string().nullable(),
  recurring_sales_invoice_id: id.nullable(),
});
export type NativeMoneybirdSubscription = z.infer<typeof nativeSubscriptionSchema>;

export const nativeCheckoutSnapshotSchema = z.object({
  requestId: z.string().min(1).max(160), propertyId: z.number().int().positive(),
  templateId: id, workflowId: id, productId: id, administrationId: id,
  baselineSubscriptionIds: z.array(id), preparedAt: z.string().datetime(),
});
export type NativeCheckoutSnapshot = z.infer<typeof nativeCheckoutSnapshotSchema>;

export function selectNewNativeSubscription(
  candidates: NativeMoneybirdSubscription[], snapshot: NativeCheckoutSnapshot,
  contactId: string, now = new Date(),
): NativeMoneybirdSubscription | null {
  const today = now.toISOString().slice(0, 10);
  const matches = candidates.filter(s => s.administration_id === snapshot.administrationId
    && s.contact_id === contactId && s.product_id === snapshot.productId
    && !snapshot.baselineSubscriptionIds.includes(s.id)
    && s.frequency === 1 && s.frequency_type === "month" && !s.cancelled_at
    && s.start_date >= snapshot.preparedAt.slice(0, 10) && s.start_date <= today
    && (!s.end_date || s.end_date > today));
  if (matches.length > 1) throw new Error("MONEYBIRD_NATIVE_AMBIGUOUS_SUBSCRIPTION");
  return matches[0] ?? null;
}

function base(settings: NativeMoneybirdSettings) {
  return `https://moneybird.com/api/v2/${settings.administration}`;
}
async function readJson(url: string, token: string, fetchImpl: typeof fetch) {
  const response = await fetchImpl(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    signal: AbortSignal.timeout(8000), redirect: "error",
  });
  if (!response.ok) throw new Error(`MONEYBIRD_NATIVE_HTTP_${response.status}`);
  return response.json() as Promise<unknown>;
}

export async function verifyNativeMoneybirdContact(settings: NativeMoneybirdSettings, contactId: string, email: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  if (!id.safeParse(contactId).success || !z.string().email().safeParse(email).success) throw new Error("MONEYBIRD_NATIVE_CONTACT_INVALID");
  const contact = z.object({ id, administration_id: id, email: z.string().email() }).safeParse(
    await readJson(`${base(settings)}/contacts/${contactId}.json`, settings.invoiceToken, fetchImpl),
  );
  if (!contact.success || contact.data.id !== contactId || contact.data.administration_id !== settings.administration
    || contact.data.email.trim().toLowerCase() !== email.trim().toLowerCase()) {
    throw new Error("MONEYBIRD_NATIVE_CONTACT_IDENTITY_MISMATCH");
  }
}

async function paginatedList(url: string, token: string, fetchImpl: typeof fetch): Promise<unknown[]> {
  const all: unknown[] = [];
  for (let page = 1; page <= 10; page++) {
    const parsedUrl = new URL(url);
    parsedUrl.searchParams.set("per_page", "100");
    parsedUrl.searchParams.set("page", String(page));
    const response = await fetchImpl(parsedUrl.toString(), {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal: AbortSignal.timeout(8000), redirect: "error",
    });
    if (!response.ok) throw new Error(`MONEYBIRD_NATIVE_HTTP_${response.status}`);
    const records: unknown = await response.json();
    if (!Array.isArray(records)) throw new Error("MONEYBIRD_NATIVE_LIST_INVALID");
    all.push(...records);
    if (records.length < 100) return all;
  }
  throw new Error("MONEYBIRD_NATIVE_PAGINATION_LIMIT");
}

export function isNativeHostedUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:"
      && ["mnbrd.com", "checkout.moneybird.com"].includes(url.hostname)
      && !url.username && !url.password && !url.port && !url.search && !url.hash
      && /^\/(?:o|s)\/[a-zA-Z0-9_-]+$/.test(url.pathname);
  } catch { return false; }
}

export async function listNativeMoneybirdSubscriptions(settings: NativeMoneybirdSettings, contactId: string, fetchImpl: typeof fetch = fetch) {
  if (!id.safeParse(contactId).success) throw new Error("MONEYBIRD_NATIVE_CONTACT_INVALID");
  const data = await readJson(`${base(settings)}/subscriptions.json?contact_id=${encodeURIComponent(contactId)}`, settings.invoiceToken, fetchImpl);
  const parsed = z.array(nativeSubscriptionSchema).safeParse(data);
  if (!parsed.success) throw new Error("MONEYBIRD_NATIVE_SUBSCRIPTIONS_INVALID");
  // Never silently filter a response from another administration or contact.
  if (parsed.data.some(s => s.administration_id !== settings.administration || s.contact_id !== contactId)) {
    throw new Error("MONEYBIRD_NATIVE_SUBSCRIPTION_SCOPE_MISMATCH");
  }
  return parsed.data;
}

export type NativeCheckoutContext = {
  settings: NativeMoneybirdSettings;
  templateId: string;
  workflowId: string;
  baselineSubscriptionIds: string[];
};

/** Read-only preflight: product, period, tax and automatic collection are provider facts. */
export async function prepareNativeMoneybirdContext(settings: NativeMoneybirdSettings, contactId: string, fetchImpl: typeof fetch = fetch, allowExisting = false): Promise<NativeCheckoutContext> {
  const templates = await paginatedList(`${base(settings)}/subscription_templates.json`, settings.settingsToken, fetchImpl);
  const matches = templates.map(t => templateSchema.safeParse(t)).filter(t => t.success)
    .map(t => t.data!)
    .filter(t => t.administration_id === settings.administration && t.products.some(p => {
      const product = productSchema.safeParse(p);
      return product.success && product.data.id === settings.product && product.data.administration_id === settings.administration;
    }));
  if (matches.length !== 1) throw new Error("MONEYBIRD_NATIVE_TEMPLATE_NOT_UNIQUE");
  const template = matches[0];
  const product = template.products.map(p => productSchema.safeParse(p)).find(p => p.success && p.data.id === settings.product)?.data;
  if (!product) throw new Error("MONEYBIRD_NATIVE_MONTHLY_PRODUCT_INVALID");
  const workflowResult = workflowSchema.safeParse(await readJson(`${base(settings)}/workflows/${template.workflow_id}.json`, settings.settingsToken, fetchImpl));
  if (!workflowResult.success) throw new Error("MONEYBIRD_NATIVE_RECURRING_WORKFLOW_REQUIRED");
  const workflow = workflowResult.data;
  if (workflow.id !== template.workflow_id || workflow.administration_id !== settings.administration
    || !workflow.payment_methods.some(method => method === "adyen_ideal" || method === "adyen_credit_card")) {
    throw new Error("MONEYBIRD_NATIVE_WORKFLOW_SCOPE_INVALID");
  }
  const taxes = await paginatedList(`${base(settings)}/tax_rates.json`, settings.settingsToken, fetchImpl);
  const tax = taxes.map(t => taxSchema.safeParse(t)).find(t => t.success && t.data.id === product.tax_rate_id)?.data;
  if (!tax || tax.administration_id !== settings.administration || tax.percentage !== "21.0" && tax.percentage !== "21") {
    throw new Error("MONEYBIRD_NATIVE_TAX_RATE_INVALID");
  }
  const grossMinor = Math.round(Number(product.price) * (workflow.prices_are_incl_tax ? 1 : 1 + Number(tax.percentage) / 100) * 100);
  if (grossMinor !== 995) throw new Error("MONEYBIRD_NATIVE_CONSUMER_PRICE_INVALID");
  const subscriptions = await listNativeMoneybirdSubscriptions(settings, contactId, fetchImpl);
  const today = new Date().toISOString().slice(0, 10);
  if (!allowExisting && subscriptions.some(s => s.product_id === settings.product && (!s.end_date || s.end_date >= today))) {
    // Prevent a second contract even if the local property still says Free.
    throw new Error("MONEYBIRD_NATIVE_SUBSCRIPTION_ALREADY_EXISTS");
  }
  return { settings, templateId: template.id, workflowId: workflow.id, baselineSubscriptionIds: subscriptions.map(s => s.id) };
}

/** This only generates a short-lived URL. It never starts a subscription or a payment. */
export async function generateNativeMoneybirdSalesLink(context: NativeCheckoutContext, contactId: string, fetchImpl: typeof fetch = fetch) {
  if (!id.safeParse(contactId).success) throw new Error("MONEYBIRD_NATIVE_CONTACT_INVALID");
  const url = new URL(`${base(context.settings)}/subscription_templates/${context.templateId}/sales_link.json`);
  url.searchParams.set("contact_id", contactId);
  url.searchParams.set("product_id", context.settings.product);
  const response = await fetchImpl(url.toString(), {
    method: "POST",
    headers: { Authorization: `Bearer ${context.settings.settingsToken}`, Accept: "application/json" },
    signal: AbortSignal.timeout(8000), redirect: "error",
  });
  if (response.status !== 201) throw new Error(`MONEYBIRD_NATIVE_LINK_HTTP_${response.status}`);
  const link: unknown = await response.json();
  if (typeof link !== "string") throw new Error("MONEYBIRD_NATIVE_LINK_INVALID");
  let secureLink: string;
  try {
    const url = new URL(link);
    // Production API returns http://mnbrd.com/o/... (201, observed 2026-12-01).
    // The exact same resource served HTTPS 200. Never send the customer over
    // HTTP, change the host/path, or relax the hosted HTTPS allowlist.
    if (url.protocol === "http:") url.protocol = "https:";
    secureLink = url.toString();
  } catch { throw new Error("MONEYBIRD_NATIVE_LINK_INVALID"); }
  if (!isNativeHostedUrl(secureLink)) throw new Error("MONEYBIRD_NATIVE_LINK_INVALID");
  return secureLink;
}

export async function listNativeMoneybirdInvoices(settings: NativeMoneybirdSettings, contactId: string, recurringId: string | null, fetchImpl: typeof fetch = fetch) {
  if (!id.safeParse(contactId).success || recurringId !== null && !id.safeParse(recurringId).success) {
    throw new Error("MONEYBIRD_NATIVE_INVOICE_SCOPE_INVALID");
  }
  const url = new URL(`${base(settings)}/sales_invoices.json`);
  url.searchParams.set("filter", `contact_id:${contactId}${recurringId ? `,recurring_sales_invoice_id:${recurringId}` : ""},state:all`);
  return paginatedList(url.toString(), settings.invoiceToken, fetchImpl);
}
