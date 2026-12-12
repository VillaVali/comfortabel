import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "./db";
import { verifiedNativePremiumInvoice } from "./moneybird";

vi.mock("./db", () => ({
  getDb: vi.fn(() => { throw new Error("Database access is forbidden in native invoice date unit tests"); }),
}));

const now = new Date("2026-12-01T12:00:00.000Z");
const expected = {
  administrationId: "910000000000001",
  contactId: "910000000000002",
  productId: "910000000000003",
  workflowId: "910000000000004",
  subscriptionId: "910000000000005",
  recurringId: "910000000000006",
  preparedAt: "2026-12-01T11:45:00.000Z",
  periodEnd: "2027-01-01",
};
const invoice = {
  id: "910000000000007",
  administration_id: expected.administrationId,
  contact_id: expected.contactId,
  subscription_id: expected.subscriptionId,
  workflow_id: expected.workflowId,
  recurring_sales_invoice_id: expected.recurringId,
  state: "paid",
  currency: "EUR",
  invoice_date: "2026-12-01",
  paid_at: "2026-12-01",
  created_at: "2026-12-01T11:46:00.000Z",
  total_price_incl_tax: "9.95",
  total_paid: "9.95",
  total_unpaid: "0.00",
  details: [{ product_id: expected.productId }],
  payments: [{
    payment_transaction_id: "910000000000008", price: "9.95",
    created_at: "2026-12-01T11:47:00.000Z", payment_date: "2026-12-01",
  }],
};
const forbiddenFetch = vi.fn(() => { throw new Error("Provider access is forbidden in native invoice date unit tests"); });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
  vi.clearAllMocks();
  vi.stubGlobal("fetch", forbiddenFetch);
});

afterEach(() => {
  expect(getDb).not.toHaveBeenCalled();
  expect(forbiddenFetch).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("verifiedNativePremiumInvoice — documented date-only paid_at", () => {
  it("accepts a fully paid EUR 9.95 invoice on the preparation day even when midnight precedes preparation", () => {
    expect(verifiedNativePremiumInvoice(invoice, expected)).toMatchObject({ id: invoice.id, total_paid: "9.95" });
  });

  it("accepts a later booking day with fresh invoice and payment timestamps", () => {
    const earlierPreparation = { ...expected, preparedAt: "2026-11-30T23:59:00.000Z" };
    expect(verifiedNativePremiumInvoice({ ...invoice, created_at: "2026-12-01T00:00:00.000Z" }, earlierPreparation)).not.toBeNull();
  });

  it("accepts the observed two-day-later booking date only with fresh invoice and payment evidence", () => {
    // paid_at/payment_date are calendar dates, not the instant of payment or proof of a settlement cause.
    expect(verifiedNativePremiumInvoice({
      ...invoice, paid_at: "2026-12-03",
      payments: [{ ...invoice.payments[0], payment_date: "2026-12-03" }],
    }, expected)).not.toBeNull();
  });

  it("accepts a matching booking date on the last day before the exclusive period end", () => {
    expect(verifiedNativePremiumInvoice({
      ...invoice, paid_at: "2026-12-31",
      payments: [{ ...invoice.payments[0], payment_date: "2026-12-31" }],
    }, expected)).not.toBeNull();
  });

  it("accepts a real leap-day payment date", () => {
    vi.setSystemTime(new Date("2028-02-29T12:00:00.000Z"));
    expect(verifiedNativePremiumInvoice({
      ...invoice, invoice_date: "2028-02-29", paid_at: "2028-02-29", created_at: "2028-02-29T11:46:00.000Z",
      payments: [{ ...invoice.payments[0], created_at: "2028-02-29T11:47:00.000Z", payment_date: "2028-02-29" }],
    }, { ...expected, preparedAt: "2028-02-29T11:45:00.000Z", periodEnd: "2028-03-29" })).not.toBeNull();
  });

  it.each([
    ["non-leap February 29", "2026-02-29"],
    ["February 30", "2026-02-30"],
    ["November 31", "2026-11-31"],
    ["month zero", "2026-00-01"],
    ["month thirteen", "2026-13-01"],
    ["day zero", "2026-12-00"],
    ["unpadded date", "2026-12-1"],
    ["whitespace", " 2026-12-01"],
    ["empty date", ""],
    ["null date", null],
    ["missing date", undefined],
  ])("rejects %s paid_at", (_label, paid_at) => {
    // A wide valid preparation interval makes calendar validation decisive.
    const broadWindow = { ...expected, preparedAt: "2026-01-01T00:00:00.000Z" };
    expect(verifiedNativePremiumInvoice({
      ...invoice, paid_at, payments: [{ ...invoice.payments[0], payment_date: paid_at }],
    }, broadWindow)).toBeNull();
  });

  it("rejects the preceding calendar day even inside the timestamp five-minute tolerance", () => {
    expect(verifiedNativePremiumInvoice(invoice, expected)).not.toBeNull();
    expect(verifiedNativePremiumInvoice({
      ...invoice, paid_at: "2026-11-30", created_at: "2026-12-01T00:00:00.000Z",
      payments: [{ ...invoice.payments[0], created_at: "2026-12-01T00:00:00.000Z", payment_date: "2026-11-30" }],
    }, {
      ...expected, preparedAt: "2026-12-01T00:01:00.000Z",
    })).toBeNull();
  });

  it.each([
    ["at the exclusive period end", "2027-01-01"],
    ["after the exclusive period end", "2027-01-02"],
  ])("rejects a booking date %s even with fresh matching payment evidence", (_label, paid_at) => {
    expect(verifiedNativePremiumInvoice({
      ...invoice, paid_at, payments: [{ ...invoice.payments[0], payment_date: paid_at }],
    }, expected)).toBeNull();
  });

  it.each([
    ["missing", undefined],
    ["null", null],
    ["empty", ""],
    ["invalid", "not-a-date"],
    ["date-only", "2026-12-01"],
    ["calendar-invalid", "2026-02-30T11:46:00.000Z"],
    ["before preparation minus five minutes", "2026-12-01T11:39:59.999Z"],
    ["after now plus five minutes", "2026-12-01T12:05:00.001Z"],
  ])("rejects %s created_at for date-only payment evidence", (_label, created_at) => {
    expect(verifiedNativePremiumInvoice({ ...invoice, created_at }, expected)).toBeNull();
  });

  it.each([
    ["preparation minus five minutes", "2026-12-01T11:40:00.000Z"],
    ["now plus five minutes", "2026-12-01T12:05:00.000Z"],
    ["equivalent offset timestamp", "2026-12-01T12:46:00.000+01:00"],
  ])("accepts created_at at %s", (_label, created_at) => {
    expect(verifiedNativePremiumInvoice({ ...invoice, created_at }, expected)).not.toBeNull();
  });

  it("rejects a future booking day without any payment evidence", () => {
    expect(verifiedNativePremiumInvoice({ ...invoice, paid_at: "2026-12-03", payments: [] }, expected)).toBeNull();
  });

  it.each([
    ["missing", undefined],
    ["null", null],
    ["empty", ""],
    ["invalid", "not-a-date"],
    ["date-only", "2026-12-01"],
    ["calendar-invalid", "2026-02-30T11:47:00.000Z"],
    ["before preparation minus five minutes", "2026-12-01T11:39:59.999Z"],
    ["after now plus five minutes", "2026-12-01T12:05:00.001Z"],
  ])("rejects a future booking day with %s payment.created_at despite a fresh invoice", (_label, created_at) => {
    expect(verifiedNativePremiumInvoice({
      ...invoice, paid_at: "2026-12-03",
      payments: [{ ...invoice.payments[0], created_at, payment_date: "2026-12-03" }],
    }, expected)).toBeNull();
  });

  it.each([
    ["preparation minus five minutes", "2026-12-01T11:40:00.000Z"],
    ["now plus five minutes", "2026-12-01T12:05:00.000Z"],
    ["equivalent offset timestamp", "2026-12-01T12:47:00.000+01:00"],
  ])("accepts a future booking day with payment.created_at at %s", (_label, created_at) => {
    expect(verifiedNativePremiumInvoice({
      ...invoice, paid_at: "2026-12-03",
      payments: [{ ...invoice.payments[0], created_at, payment_date: "2026-12-03" }],
    }, expected)).not.toBeNull();
  });

  it.each([
    ["missing", undefined],
    ["null", null],
    ["invalid calendar date", "2026-02-30"],
    ["timestamp instead of date", "2026-12-03T11:47:00.000Z"],
    ["different valid day", "2026-12-01"],
  ])("rejects a future booking day with %s payment.payment_date", (_label, payment_date) => {
    expect(verifiedNativePremiumInvoice({
      ...invoice, paid_at: "2026-12-03", payments: [{ ...invoice.payments[0], payment_date }],
    }, expected)).toBeNull();
  });
});

describe("verifiedNativePremiumInvoice — existing timestamp compatibility", () => {
  it("continues accepting timestamp paid_at without invoice.created_at or the optional payment timing fields", () => {
    expect(verifiedNativePremiumInvoice({
      ...invoice, paid_at: "2026-12-01T11:46:00.000Z", created_at: undefined,
      payments: [{ payment_transaction_id: invoice.payments[0].payment_transaction_id, price: "9.95" }],
    }, expected)).not.toBeNull();
  });

  it.each([
    ["UTC timestamp", "2026-12-01T11:46:00.000Z"],
    ["offset timestamp", "2026-12-01T12:46:00.000+01:00"],
    ["preparation minus five minutes", "2026-12-01T11:40:00.000Z"],
    ["now plus five minutes", "2026-12-01T12:05:00.000Z"],
  ])("still accepts %s paid_at", (_label, paid_at) => {
    expect(verifiedNativePremiumInvoice({ ...invoice, paid_at }, expected)).not.toBeNull();
  });

  it.each([
    ["older than preparation tolerance", "2026-12-01T11:39:59.999Z"],
    ["newer than future tolerance", "2026-12-01T12:05:00.001Z"],
    ["invalid timestamp", "2026-12-01T25:00:00.000Z"],
  ])("still rejects %s paid_at", (_label, paid_at) => {
    expect(verifiedNativePremiumInvoice({ ...invoice, paid_at }, expected)).toBeNull();
  });
});

describe("verifiedNativePremiumInvoice — unchanged financial and contract scope", () => {
  it("rejects a calendar-invalid invoice_date even inside the billing period", () => {
    expect(verifiedNativePremiumInvoice({ ...invoice, invoice_date: "2026-11-31" }, {
      ...expected, preparedAt: "2026-11-01T11:45:00.000Z",
    })).toBeNull();
  });

  it("rejects an invalid preparation baseline rather than bypassing chronological checks", () => {
    expect(verifiedNativePremiumInvoice(invoice, { ...expected, preparedAt: "not-a-date" })).toBeNull();
  });

  it.each([
    ["malformed invoice id", { id: "not-a-provider-id" }],
    ["wrong administration", { administration_id: "920000000000001" }],
    ["wrong contact", { contact_id: "920000000000002" }],
    ["wrong workflow", { workflow_id: "920000000000004" }],
    ["wrong subscription contract", { subscription_id: "920000000000005" }],
    ["wrong recurring contract", { recurring_sales_invoice_id: "920000000000006" }],
    ["missing recurring contract", { recurring_sales_invoice_id: undefined }],
    ["wrong product", { details: [{ product_id: "920000000000003" }] }],
    ["wrong currency", { currency: "USD" }],
    ["not paid", { state: "open" }],
    ["partial payment", { total_paid: "9.94", total_unpaid: "0.01" }],
    ["wrong gross total", { total_price_incl_tax: "9.94" }],
    ["wrong paid total", { total_paid: "9.94" }],
    ["unpaid remainder", { total_unpaid: "0.01" }],
    ["wrong payment amount", { payments: [{ ...invoice.payments[0], price: "9.94" }] }],
    ["invalid payment transaction id", { payments: [{ ...invoice.payments[0], payment_transaction_id: "invalid" }] }],
    ["no payment", { payments: [] }],
    ["multiple payments", { payments: [invoice.payments[0], invoice.payments[0]] }],
    ["no product line", { details: [] }],
    ["multiple product lines", { details: [invoice.details[0], invoice.details[0]] }],
    ["invoice before preparation day", { invoice_date: "2026-11-30" }],
    ["invoice at exclusive period end", { invoice_date: "2027-01-01" }],
  ])("rejects date-only evidence with %s", (_label, change) => {
    expect(verifiedNativePremiumInvoice({ ...invoice, ...change }, expected)).toBeNull();
  });
});
