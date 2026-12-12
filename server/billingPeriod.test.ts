import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./db", () => ({ getDb: vi.fn(() => { throw new Error("DATABASE_FORBIDDEN"); }) }));
import { getDb } from "./db";
import { decideInvoice, detailPeriod, invoicePeriod, monthBoundary, type BillingScope } from "./billingPolicy";
import { verifiedNativePremiumInvoice } from "./moneybird";

const scope: BillingScope = {
  administrationId: "601", contactId: "401", productId: "501", workflowId: "701",
  providerSubscriptionId: "901", recurringId: "902", contractStart: "2026-12-01",
  preparedAt: new Date("2026-12-01T11:45:00.000Z"), cancellationPaidEnd: null,
};
const invoice = {
  id: "903", administration_id: "601", contact_id: "401", subscription_id: "901",
  workflow_id: "701", recurring_sales_invoice_id: "902", invoice_date: "2026-11-15",
  paid_at: "2026-12-03", created_at: "2026-12-01T11:46:00.000Z", state: "paid", currency: "EUR",
  total_price_incl_tax: "9.95", total_paid: "9.95", total_unpaid: "0.00",
  details: [{ product_id: "501", period: "20261201..20261231" }],
  payments: [{ payment_transaction_id: "904", price: "9.95", created_at: "2026-12-01T11:47:00.000Z", payment_date: "2026-12-03" }],
};
const mandate = { sepa_mandate: true, type: "sepa", created_at: "2026-12-01T11:46:00.000Z" };
const forbiddenFetch = vi.fn(() => { throw new Error("PROVIDER_FORBIDDEN"); });
const decision = (raw: unknown = invoice, s: BillingScope = scope) => decideInvoice(raw, "903", s, mandate);

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-10T12:00:00.000Z"));
  vi.stubGlobal("fetch", forbiddenFetch);
});
afterEach(() => {
  expect(getDb).not.toHaveBeenCalled();
  expect(forbiddenFetch).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("strict Moneybird detail period / anchored contract month", () => {
  it.each([
    ["2026-12-01", "20261201..20261231", "2026-12-01", "2027-01-01", true],
    ["2026-12-01", "20270101..20270131", "2027-01-01", "2027-02-01", false],
    ["2027-01-31", "20270131..20270227", "2027-01-31", "2027-02-28", true],
    ["2027-01-31", "20270228..20270330", "2027-02-28", "2027-03-31", false],
    ["2028-01-31", "20280229..20280330", "2028-02-29", "2028-03-31", false],
    ["2028-02-01", "20280201..20280229", "2028-02-01", "2028-03-01", true],
  ])("%s / %s becomes one inclusive-to-exclusive month", (contract, wire, start, end, initial) => {
    expect(detailPeriod(contract, wire)).toEqual({ start: new Date(`${start}T00:00:00.000Z`), end: new Date(`${end}T00:00:00.000Z`), initial });
  });
  it.each(["2026-12", "2026-12-01..2026-12-31", "20261201-20261231", "20261201...20261231", " 20261201..20261231", "20261201..20261231 ", "2026121..20261231", {}, [], 20261201, false])("rejects unsupported populated wire %j", value => {
    expect(() => detailPeriod(scope.contractStart, value)).toThrow("BILLING_DETAIL_PERIOD_UNSUPPORTED");
    expect(() => decision({ ...invoice, invoice_date: "2026-12-01", details: [{ product_id: "501", period: value }] })).toThrow("BILLING_DETAIL_PERIOD_UNSUPPORTED");
  });
  it.each(["20260229..20260331", "20260230..20260331", "20261301..20261331", "20261200..20261231", "20261201..20261131", "20261231..20261201"]) ("rejects calendar-invalid or reversed period %s", period => {
    expect(() => decision({ ...invoice, invoice_date: "2026-12-01", details: [{ product_id: "501", period }] })).toThrow("BILLING_DETAIL_PERIOD_INVALID");
  });
  it.each(["20261202..20261231", "20261201..20261230", "20261201..20270101", "20261201..20270131", "20261215..20270114"]) ("rejects non-contract-month %s without invoice-date fallback", period => {
    expect(() => decision({ ...invoice, invoice_date: "2026-12-01", details: [{ product_id: "501", period }] })).toThrow("BILLING_DETAIL_PERIOD_MONTH_MISMATCH");
  });
  it("rejects a complete month before contract start", () => {
    expect(() => decision({ ...invoice, details: [{ product_id: "501", period: "20261101..20261130" }] })).toThrow("BILLING_STALE_BEFORE_CONTRACT");
  });
  it.each([undefined, null, ""]) ("only absent/null/empty %j uses invoice_date", period => {
    expect(decision({ ...invoice, invoice_date: "2026-12-01", details: [{ product_id: "501", period }] })).toMatchObject({ state: "paid", start: monthBoundary(scope.contractStart, 0), end: monthBoundary(scope.contractStart, 1) });
    expect(() => decision({ ...invoice, details: [{ product_id: "501", period }] })).toThrow("BILLING_STALE_BEFORE_CONTRACT");
  });
  it("retains the existing invoice-day anchored fallback", () => {
    expect(invoicePeriod("2026-11-30", "2026-12-29").start.toISOString()).toBe("2026-11-30T00:00:00.000Z");
  });
});

describe("verified period evidence never fabricates provider invoice_date", () => {
  it.each(["2026-11-15", "2026-12-01", "2027-01-02"]) ("accepts invoice_date %s with a verified December window", invoice_date => {
    const raw = { ...invoice, invoice_date };
    const before = structuredClone(raw);
    expect(decision(raw)).toMatchObject({ state: "paid", paymentId: "904", start: new Date("2026-12-01T00:00:00.000Z"), end: new Date("2027-01-01T00:00:00.000Z"), initial: true, sepaMandate: true, mandateType: "sepa", mandateCreatedAt: mandate.created_at });
    expect(raw).toEqual(before);
  });
  it("leaves native validator unchanged; policy handles the verified service window", () => {
    expect(verifiedNativePremiumInvoice(invoice, { administrationId: "601", contactId: "401", productId: "501", workflowId: "701", subscriptionId: "901", recurringId: "902", preparedAt: scope.preparedAt.toISOString(), periodEnd: "2027-01-01" })).toBeNull();
    expect(decision().state).toBe("paid");
  });
  it("rejects invalid invoice_date even with a valid detail period", () => {
    expect(() => decision({ ...invoice, invoice_date: "2026-02-30" })).toThrow();
  });
  it.each(["administration_id", "contact_id", "subscription_id", "workflow_id", "recurring_sales_invoice_id"]) ("keeps exact %s identity", field => {
    expect(() => decision({ ...invoice, [field]: "999" })).toThrow("BILLING_INVOICE_SCOPE_INVALID");
  });
  it("keeps expected invoice id and product identity", () => {
    expect(() => decideInvoice(invoice, "999", scope, mandate)).toThrow("BILLING_INVOICE_SCOPE_INVALID");
    expect(() => decision({ ...invoice, details: [{ product_id: "999", period: "20261201..20261231" }] })).toThrow("BILLING_INVOICE_SCOPE_INVALID");
  });
  it("keeps exactly EUR 9.95", () => {
    expect(() => decision({ ...invoice, currency: "USD" })).toThrow();
    expect(() => decision({ ...invoice, total_price_incl_tax: "10.00" })).toThrow("BILLING_INVOICE_SCOPE_INVALID");
  });
  it.each([
    ["partial payment", { total_paid: "9.94", total_unpaid: "0.01" }],
    ["nonzero remainder", { total_unpaid: "0.01" }],
    ["wrong payment amount", { payments: [{ ...invoice.payments[0], price: "9.94" }] }],
    ["no payment", { payments: [] }],
    ["multiple payments", { payments: [invoice.payments[0], invoice.payments[0]] }],
    ["invalid payment id", { payments: [{ ...invoice.payments[0], payment_transaction_id: "bad" }] }],
    ["not paid", { state: "open" }],
    ["invalid paid day", { paid_at: "2026-02-30" }],
    ["before baseline paid day", { paid_at: "2026-11-30", payments: [{ ...invoice.payments[0], payment_date: "2026-11-30" }] }],
    ["exclusive-end paid day", { paid_at: "2027-01-01", payments: [{ ...invoice.payments[0], payment_date: "2027-01-01" }] }],
    ["missing invoice freshness", { created_at: undefined }],
    ["stale invoice freshness", { created_at: "2026-12-01T11:39:59.999Z" }],
    ["future invoice freshness", { created_at: "2026-12-10T12:05:00.001Z" }],
    ["missing payment freshness", { payments: [{ ...invoice.payments[0], created_at: undefined }] }],
    ["stale payment freshness", { payments: [{ ...invoice.payments[0], created_at: "2026-12-01T11:39:59.999Z" }] }],
    ["future payment freshness", { payments: [{ ...invoice.payments[0], created_at: "2026-12-10T12:05:00.001Z" }] }],
    ["mismatched book day", { payments: [{ ...invoice.payments[0], payment_date: "2026-12-02" }] }],
  ])("keeps fail-closed %s", (_label, change) => { expect(decision({ ...invoice, ...change }).state).toBe("unpaid"); });
  it("retains timestamp paid_at and its freshness window", () => {
    expect(decision({ ...invoice, paid_at: "2026-12-01T11:46:00.000Z", created_at: undefined, payments: [{ payment_transaction_id: "904", price: "9.95" }] }).state).toBe("paid");
    expect(decision({ ...invoice, paid_at: "2026-12-01T11:39:59.999Z" }).state).toBe("unpaid");
    expect(decision({ ...invoice, paid_at: "2026-12-10T12:05:00.001Z" }).state).toBe("unpaid");
  });
  it("retains SEPA and cancellation paid-end restrictions", () => {
    expect(decideInvoice(invoice, "903", scope, { sepa_mandate: false }).state).toBe("unpaid");
    expect(decision(invoice, { ...scope, cancellationPaidEnd: new Date("2026-12-31T00:00:00.000Z") }).state).toBe("unpaid");
    expect(decision(invoice, { ...scope, cancellationPaidEnd: new Date("2027-01-01T00:00:00.000Z") }).state).toBe("paid");
  });
  it("uses period.start as renewal freshness baseline, not invoice_date", () => {
    vi.setSystemTime(new Date("2027-01-10T12:00:00.000Z"));
    const renewal = { ...invoice, invoice_date: "2026-12-20", details: [{ product_id: "501", period: "20270101..20270131" }], paid_at: "2027-01-03", created_at: "2027-01-01T00:00:00.000Z", payments: [{ ...invoice.payments[0], created_at: "2027-01-01T00:00:00.000Z", payment_date: "2027-01-03" }] };
    expect(decision(renewal)).toMatchObject({ state: "paid", initial: false, start: new Date("2027-01-01T00:00:00.000Z") });
    expect(decision({ ...renewal, created_at: "2026-12-31T23:54:59.999Z" }).state).toBe("unpaid");
  });
  it("retains reversed-payment recovery approval and new payment identity", () => {
    const old = { everPaid: true, state: "reversed", paymentId: "904", recoveryPaymentId: "905" };
    expect(decideInvoice(invoice, "903", scope, mandate, old).state).toBe("reversed");
    const recovered = { ...invoice, payments: [{ ...invoice.payments[0], payment_transaction_id: "905" }] };
    expect(decideInvoice(recovered, "903", scope, mandate, old).state).toBe("paid");
    expect(decideInvoice(recovered, "903", scope, mandate, { ...old, recoveryPaymentId: null }).state).toBe("reversed");
    expect(decideInvoice({ ...recovered, total_unpaid: "0.01" }, "903", scope, mandate, old).state).toBe("reversed");
  });
  it("retains protection against unapproved payment replacement while paid", () => {
    const changed = { ...invoice, payments: [{ ...invoice.payments[0], payment_transaction_id: "906" }] };
    expect(decideInvoice(changed, "903", scope, mandate, { everPaid: true, state: "paid", paymentId: "904", recoveryPaymentId: null }).state).toBe("reversed");
  });
});
