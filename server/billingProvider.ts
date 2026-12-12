import { nativeMoneybirdSettings, prepareNativeMoneybirdContext, generateNativeMoneybirdSalesLink, verifyNativeMoneybirdContact, listNativeMoneybirdSubscriptions, listNativeMoneybirdInvoices, type NativeCheckoutContext } from "./moneybirdHosted";
import { fetchMoneybirdInvoice, fetchMoneybirdMandate, cancelMoneybirdProviderSubscription } from "./moneybird";
import { billingProviderWritesEnabled, daySchema } from "./billingPolicy";
import { z } from "zod";

const providerId = z.string().regex(/^\d{1,30}$/);
const stopReadbackSchema = z.object({
  id: providerId, administration_id: providerId, contact_id: providerId, product_id: providerId,
  frequency_type: z.literal("month"), frequency: z.literal(1),
  end_date: daySchema.nullable(),
  cancelled_at: z.string().datetime({ offset: true }).nullish(),
});

export function billingProvider(fetchImpl: typeof fetch = fetch) {
  const config = () => { const s = nativeMoneybirdSettings(); if (!s) throw new Error("BILLING_PROVIDER_CONFIG_MISSING"); return s; };
  return {
    settings: config,
    verifyContact: (contactId: string, email: string) => verifyNativeMoneybirdContact(config(), contactId, email, fetchImpl),
    prepare: (contactId: string, existing = false) => prepareNativeMoneybirdContext(config(), contactId, fetchImpl, existing),
    checkout: (context: NativeCheckoutContext, contactId: string) => {
      if (!billingProviderWritesEnabled()) throw new Error("BILLING_PROVIDER_WRITES_DISABLED");
      return generateNativeMoneybirdSalesLink(context, contactId, fetchImpl);
    },
    subscriptions: (contactId: string) => listNativeMoneybirdSubscriptions(config(), contactId, fetchImpl),
    invoices: (contactId: string, recurringId: string | null) => listNativeMoneybirdInvoices(config(), contactId, recurringId, fetchImpl),
    invoice: (invoiceId: string) => { const s = config(); return fetchMoneybirdInvoice({ administration: s.administration, apiToken: s.invoiceToken }, invoiceId, fetchImpl); },
    mandate: (contactId: string) => { const s = config(); return fetchMoneybirdMandate({ administration: s.administration, apiToken: s.invoiceToken }, contactId, fetchImpl); },
    async stop(contactId: string, subscriptionId: string, endDate: Date) {
      if (!providerId.safeParse(contactId).success || !providerId.safeParse(subscriptionId).success) throw new Error("BILLING_STOP_ID_INVALID");
      const day = daySchema.parse(endDate.toISOString().slice(0, 10));
      const settings = config();
      const read = async () => {
        // Documented GET /api/v2/{administration_id}/subscriptions/{id}.json.
        // A matching end_date on a filtered list is not resource identity proof.
        const response = await fetchImpl(`https://moneybird.com/api/v2/${settings.administration}/subscriptions/${subscriptionId}.json`, {
          method: "GET", headers: { Authorization: `Bearer ${settings.invoiceToken}`, Accept: "application/json" },
          signal: AbortSignal.timeout(8000), redirect: "error",
        });
        if (response.status === 404 || response.status === 204) throw new Error("BILLING_STOP_READBACK_MISSING");
        if (!response.ok) throw new Error(`BILLING_STOP_READBACK_HTTP_${response.status}`);
        let raw: unknown;
        try { raw = await response.json(); } catch { throw new Error("BILLING_STOP_READBACK_MISSING"); }
        if (raw == null) throw new Error("BILLING_STOP_READBACK_MISSING");
        const row = stopReadbackSchema.safeParse(raw);
        if (!row.success || row.data.id !== subscriptionId || row.data.administration_id !== settings.administration
          || row.data.contact_id !== contactId || row.data.product_id !== settings.product) throw new Error("BILLING_STOP_READBACK_SCOPE_INVALID");
        return row.data;
      };
      // Per Moneybird, a future end_date schedules the end of recurring billing.
      // cancelled_at may already be filled OR still be null/absent. Do not
      // require an immediate cancellation timestamp for a valid scheduled stop.
      if ((await read()).end_date === day) return { confirmed: true as const, wrote: false };
      if (!billingProviderWritesEnabled()) throw new Error("BILLING_PROVIDER_WRITES_DISABLED");
      await cancelMoneybirdProviderSubscription({ providerSubscriptionId: subscriptionId, endDate }, fetchImpl);
      if ((await read()).end_date !== day) throw new Error("BILLING_STOP_READBACK_FAILED");
      return { confirmed: true as const, wrote: true };
    },
  };
}
export type BillingProvider = ReturnType<typeof billingProvider>;
