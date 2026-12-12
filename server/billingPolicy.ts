import { z } from "zod";
import { verifiedNativePremiumInvoice, verifiedPremiumInvoice } from "./moneybird";

export const billingV2Enabled = () => process.env.BILLING_V2_ENABLED === "true";
export const billingProviderWritesEnabled = () => process.env.BILLING_V2_PROVIDER_WRITES_ENABLED === "true";
export const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(day => {
  const d = new Date(`${day}T00:00:00.000Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === day;
});
const id = z.string().regex(/^\d{1,30}$/);
export type BillingScope = {
  administrationId: string; contactId: string; productId: string; workflowId: string;
  providerSubscriptionId: string; recurringId: string | null; contractStart: string;
  preparedAt: Date; cancellationPaidEnd: Date | null;
};
export function monthBoundary(start: string, offset: number): Date {
  daySchema.parse(start);
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1200) throw new Error("BILLING_PERIOD_RANGE");
  const base = new Date(`${start}T00:00:00.000Z`);
  const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + offset, 1));
  d.setUTCDate(Math.min(base.getUTCDate(), new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return d;
}
export function invoicePeriod(contractStart: string, invoiceDay: string) {
  daySchema.parse(invoiceDay);
  const day = new Date(`${invoiceDay}T00:00:00.000Z`);
  const base = monthBoundary(contractStart, 0);
  if (day < base) throw new Error("BILLING_STALE_BEFORE_CONTRACT");
  let n = (day.getUTCFullYear() - base.getUTCFullYear()) * 12 + day.getUTCMonth() - base.getUTCMonth();
  if (day < monthBoundary(contractStart, n)) n--;
  return { start: monthBoundary(contractStart, n), end: monthBoundary(contractStart, n + 1), initial: n === 0 };
}
/** Moneybird's YYYYMMDD..YYYYMMDD detail period includes its last day. */
export function detailPeriod(contractStart: string, value: unknown) {
  if (typeof value !== "string" || !/^\d{8}\.\.\d{8}$/.test(value)) throw new Error("BILLING_DETAIL_PERIOD_UNSUPPORTED");
  const calendarDay = (compact: string) => `${compact.slice(0, 4)}-${compact.slice(4, 6)}-${compact.slice(6, 8)}`;
  const startDay = calendarDay(value.slice(0, 8));
  const endDay = calendarDay(value.slice(10));
  if (!daySchema.safeParse(startDay).success || !daySchema.safeParse(endDay).success || endDay < startDay) {
    throw new Error("BILLING_DETAIL_PERIOD_INVALID");
  }
  const start = new Date(`${startDay}T00:00:00.000Z`);
  const end = new Date(`${endDay}T00:00:00.000Z`);
  end.setUTCDate(end.getUTCDate() + 1);
  const period = invoicePeriod(contractStart, startDay);
  if (start.getTime() !== period.start.getTime() || end.getTime() !== period.end.getTime()) {
    throw new Error("BILLING_DETAIL_PERIOD_MONTH_MISMATCH");
  }
  return period;
}
const scopedInvoice = z.object({
  id, administration_id: id, contact_id: id, subscription_id: id, workflow_id: id,
  recurring_sales_invoice_id: id.nullish(), invoice_date: daySchema,
  currency: z.literal("EUR"), state: z.enum(["draft", "scheduled", "open", "pending_payment", "reminded", "late", "paid", "uncollectible"]), total_price_incl_tax: z.string(),
  total_paid: z.string(), total_unpaid: z.string(),
  details: z.tuple([z.object({ product_id: id, period: z.unknown().optional() })]),
});
const money = (s: string) => /^\d{1,8}(?:\.\d{1,2}0*)?$/.test(s) ? Math.round(Number(s) * 100) : NaN;
export type InvoiceDecision = {
  invoiceId: string; start: Date; end: Date; initial: boolean;
  state: "unpaid" | "paid" | "reversed"; paymentId: string | null;
  sepaMandate: boolean; mandateType: string | null; mandateCreatedAt: string | null;
};
const paymentTiming = z.object({
  paid_at: z.union([daySchema, z.string().datetime({ offset: true })]),
  created_at: z.string().datetime({ offset: true }).optional(),
  payments: z.tuple([z.object({
    created_at: z.string().datetime({ offset: true }).optional(),
    payment_date: daySchema.optional(),
  })]),
});
/**
 * Policy-only evidence check for a verified detail period when invoice_date is
 * outside the service window. The native validator predates details[].period.
 * Keep its exact payment freshness rules and financial checker, but do not
 * fabricate invoice_date (or any other field) in the original provider record.
 * Scope/identity and the exact anchored month have already been checked above.
 */
function verifiedDetailPeriodInvoice(raw: unknown, invoiceId: string, scope: BillingScope, preparedAt: string, periodEnd: string) {
  const timing = paymentTiming.safeParse(raw);
  const baseline = Date.parse(preparedAt);
  const now = Date.now();
  if (!timing.success || !Number.isFinite(baseline)) return null;
  const v = timing.data;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v.paid_at)) {
    const invoiceCreated = Date.parse(v.created_at ?? "");
    const paymentCreated = Date.parse(v.payments[0].created_at ?? "");
    if (!Number.isFinite(invoiceCreated) || invoiceCreated < baseline - 300000 || invoiceCreated > now + 300000
      || !Number.isFinite(paymentCreated) || paymentCreated < baseline - 300000 || paymentCreated > now + 300000
      || v.payments[0].payment_date !== v.paid_at
      || v.paid_at < preparedAt.slice(0, 10) || v.paid_at >= periodEnd) return null;
  } else if (Date.parse(v.paid_at) < baseline - 300000 || Date.parse(v.paid_at) > now + 300000) return null;
  return verifiedPremiumInvoice(raw, invoiceId, scope.productId, scope.providerSubscriptionId, scope.contactId);
}
export function decideInvoice(raw: unknown, expectedInvoiceId: string, scope: BillingScope,
  mandate: { sepa_mandate: boolean; type?: string | null; created_at?: string | null },
  old?: { everPaid: boolean; state: string; paymentId: string | null; recoveryPaymentId: string | null }) : InvoiceDecision {
  const v = scopedInvoice.parse(raw);
  if (v.id !== expectedInvoiceId || v.administration_id !== scope.administrationId || v.contact_id !== scope.contactId
    || v.subscription_id !== scope.providerSubscriptionId || v.workflow_id !== scope.workflowId
    || scope.recurringId !== (v.recurring_sales_invoice_id ?? null) || v.details[0].product_id !== scope.productId
    || money(v.total_price_incl_tax) !== 995) throw new Error("BILLING_INVOICE_SCOPE_INVALID");
  // Only an absent/null/empty period falls back to invoice_date. A populated
  // unknown, invalid or non-contract-month value must never trigger fallback.
  const hasDetailPeriod = v.details[0].period !== undefined && v.details[0].period !== null && v.details[0].period !== "";
  const period = hasDetailPeriod ? detailPeriod(scope.contractStart, v.details[0].period) : invoicePeriod(scope.contractStart, v.invoice_date);
  const expected = {
    administrationId: scope.administrationId, contactId: scope.contactId, productId: scope.productId,
    workflowId: scope.workflowId, subscriptionId: scope.providerSubscriptionId, recurringId: scope.recurringId,
    preparedAt: (period.initial ? scope.preparedAt : period.start).toISOString(), periodEnd: period.end.toISOString().slice(0, 10),
  };
  const nativeEvidence = verifiedNativePremiumInvoice(raw, expected);
  const invoiceDayOutsideWindow = v.invoice_date < expected.preparedAt.slice(0, 10) || v.invoice_date >= expected.periodEnd;
  const evidence = nativeEvidence ?? (hasDetailPeriod && invoiceDayOutsideWindow
    ? verifiedDetailPeriodInvoice(raw, expectedInvoiceId, scope, expected.preparedAt, expected.periodEnd) : null);
  let paid = !!evidence && mandate.sepa_mandate;
  const paymentId = evidence?.payments[0].payment_transaction_id ?? null;
  if (old?.everPaid && old.state !== "paid" && (!paymentId || paymentId !== old.recoveryPaymentId || paymentId === old.paymentId)) paid = false;
  if (old?.state === "paid" && paymentId && old.paymentId !== paymentId && old.recoveryPaymentId !== paymentId) paid = false;
  if (scope.cancellationPaidEnd && period.end > scope.cancellationPaidEnd) paid = false;
  return { invoiceId: v.id, ...period, state: paid ? "paid" : old?.everPaid ? "reversed" : "unpaid",
    paymentId, sepaMandate: mandate.sepa_mandate, mandateType: mandate.type ?? null, mandateCreatedAt: mandate.created_at ?? null };
}
export const retryAt = (attempt: number, now: Date) => new Date(now.getTime() + Math.min(3600000, 1000 * 2 ** Math.min(12, attempt)));
export const entitlementValid = (r: { active: boolean; startsAt: Date; endsAt: Date }, now: Date) => r.active && r.startsAt <= now && now < r.endsAt;
