import { and, desc, eq, inArray, isNull, ne, or } from "drizzle-orm";
import { MySqlDialect } from "drizzle-orm/mysql-core";
import type { SQL } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  customers, paymentCheckoutRequests, paymentTransactions, paymentWebhookEvents,
  properties, propertyMembers, subscriptionAuditEvents, subscriptions,
} from "../drizzle/schema";

const mocks = vi.hoisted(() => ({
  getDb: vi.fn(), prepare: vi.fn(), listSubscriptions: vi.fn(),
  listInvoices: vi.fn(), generate: vi.fn(), verifyContact: vi.fn(),
}));
// Never import the actual repository (or a mysql pool), even without DATABASE_URL.
vi.mock("./db", () => ({ getDb: mocks.getDb }));
vi.mock("./moneybirdHosted", async importOriginal => ({
  ...await importOriginal<typeof import("./moneybirdHosted")>(),
  prepareNativeMoneybirdContext: mocks.prepare,
  listNativeMoneybirdSubscriptions: mocks.listSubscriptions,
  listNativeMoneybirdInvoices: mocks.listInvoices,
  generateNativeMoneybirdSalesLink: mocks.generate,
  verifyNativeMoneybirdContact: mocks.verifyContact,
}));
import {
  createMoneybirdCheckoutRequest, moneybirdPilotReady, verifiedNativePremiumInvoice,
  resolveMoneybirdCheckoutCustomer, verifyMoneybirdNativeCheckout,
} from "./moneybird";
import {
  nativeCheckoutSnapshotSchema, nativeSubscriptionSchema, selectNewNativeSubscription,
} from "./moneybirdHosted";

const userId = 101;
const customerId = 201;
const propertyId = 301;
const contactId = "401";
const productId = "501";
const administrationId = "601";
const workflowId = "701";
const templateId = "801";
const remoteSubscriptionId = "901";
const recurringId = "902";
const invoiceId = "903";
const paymentId = "904";
const requestId = "mbreq_synthetic_native";
const input = { userId, userEmail: "pilot@example.test", customerId, propertyId };
const settings = {
  administration: administrationId, product: productId,
  settingsToken: "synthetic-settings-token", invoiceToken: "synthetic-invoice-token",
};
// Freeze on the current UTC day, not a historical/future subscription fixture.
const now = new Date();
const today = now.toISOString().slice(0, 10);
const preparedAt = new Date(now.getTime() - 60_000).toISOString();
const end = new Date(now);
end.setUTCDate(1);
end.setUTCMonth(end.getUTCMonth() + 1);
end.setUTCDate(Math.min(now.getUTCDate(), new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate()));
const periodEnd = end.toISOString().slice(0, 10);
const context = { settings, templateId, workflowId, baselineSubscriptionIds: ["899"] };
const snapshot = {
  requestId, propertyId, templateId, workflowId, productId, administrationId,
  baselineSubscriptionIds: ["899"], preparedAt,
};
const request = {
  id: 11, requestId, userId, customerId, propertyId, provider: "moneybird",
  providerCustomerId: contactId, providerSubscriptionId: null,
  status: "pending_link", createdAt: new Date(preparedAt),
};
const localSubscription = {
  id: 21, customerId, propertyId, provider: "moneybird", providerCustomerId: contactId,
  providerSubscriptionId: remoteSubscriptionId, planCode: "digital", status: "pending",
  currency: "EUR", amountMinor: 995, vatRateBps: 2100, vatAmountMinor: 173,
};
const remoteSubscription = {
  id: remoteSubscriptionId, administration_id: administrationId, contact_id: contactId,
  product_id: productId, frequency: 1, frequency_type: "month", start_date: today,
  end_date: null, cancelled_at: null, recurring_sales_invoice_id: recurringId,
};
const invoice = {
  id: invoiceId, administration_id: administrationId, workflow_id: workflowId,
  contact_id: contactId, subscription_id: remoteSubscriptionId,
  recurring_sales_invoice_id: recurringId, invoice_date: today, paid_at: now.toISOString(),
  state: "paid", currency: "EUR", total_price_incl_tax: "9.95",
  total_paid: "9.95", total_unpaid: "0.00",
  details: [{ product_id: productId }],
  payments: [{ payment_transaction_id: paymentId, price: "9.95" }],
};
const expectedInvoice = {
  administrationId, contactId, productId, workflowId,
  subscriptionId: remoteSubscriptionId, recurringId, preparedAt, periodEnd,
};
const mandate = { sepa_mandate: true, created_at: preparedAt };
const fetchMock = vi.fn<typeof fetch>();

/* A scripted in-process repository, NOT an SQL engine or real transaction test.
 * Each operation/table/sequence must be requested explicitly. Real Drizzle SQL
 * predicates are compiled and compared for authorization and target writes.
 * Unknown methods, unplanned selects/transactions/writes and ALL webhook-table
 * access fail closed. There is no fallback to ./db or to the actual fetch.
 */
type Table = typeof customers | typeof properties | typeof propertyMembers
  | typeof subscriptions | typeof paymentCheckoutRequests | typeof paymentTransactions
  | typeof subscriptionAuditEvents | typeof paymentWebhookEvents;
type Row = Record<string, unknown>;
type Read = {
  kind: "select"; table: Table; rows: Row[]; where?: SQL;
  joins?: [Table, SQL][]; lock?: boolean; order?: SQL[]; limit?: number | false;
  selection?: Record<string, unknown>;
};
type Write = {
  kind: "insert" | "update"; table: Table; where?: SQL;
  check?: (value: Row) => void;
};
type Step = Read | Write | { kind: "transaction"; steps: Step[] };
type Written = { kind: "insert" | "update"; table: Table; value: Row; where?: SQL };
const dialect = new MySqlDialect();
const sql = (value: SQL) => dialect.sqlToQuery(value);
let repositories: ReturnType<typeof repository>[] = [];

function repository(steps: Step[], written: Written[] = []) {
  const queue = [...steps];
  function take(kind: Step["kind"], table?: Table): Step {
    if (table === paymentWebhookEvents) throw new Error("Forbidden native webhook-table access");
    const next = queue.shift();
    if (!next || next.kind !== kind) throw new Error(`Unplanned repository operation: ${kind}`);
    if ("table" in next && table) expect(next.table).toBe(table);
    return next;
  }
  const db = {
    select: vi.fn((selection?: Record<string, unknown>) => {
      const step = take("select") as Read;
      if (step.selection) expect(selection).toEqual(step.selection);
      let from: Table | undefined;
      let where: SQL | undefined;
      let lock = false;
      let limit: number | undefined;
      let order: SQL[] = [];
      const joins: [Table, SQL][] = [];
      const chain = {
        from(table: Table) {
          if (table === paymentWebhookEvents) throw new Error("Forbidden native webhook-table access");
          expect(table).toBe(step.table); from = table; return chain;
        },
        innerJoin(table: Table, condition: SQL) { joins.push([table, condition]); return chain; },
        where(condition: SQL) { expect(where).toBeUndefined(); where = condition; return chain; },
        limit(count: number) { limit = count; return chain; },
        orderBy(...conditions: SQL[]) { order = conditions; return chain; },
        for(mode: string) { expect(mode).toBe("update"); lock = true; return chain; },
        then(resolve: (rows: Row[]) => unknown, reject: (error: unknown) => unknown) {
          return Promise.resolve().then(() => {
            expect(from).toBe(step.table);
            expect(where).toBeDefined();
            if (step.where) expect(sql(where!)).toEqual(sql(step.where));
            expect(joins.map(([table, condition]) => [table, sql(condition)]))
              .toEqual((step.joins ?? []).map(([table, condition]) => [table, sql(condition)]));
            expect(lock).toBe(step.lock ?? false);
            expect(limit).toBe(step.limit === false ? undefined : step.limit ?? 1);
            expect(order.map(sql)).toEqual((step.order ?? []).map(sql));
            return step.rows.map(row => ({ ...row }));
          }).then(resolve, reject);
        },
      };
      return chain;
    }),
    insert: vi.fn((table: Table) => {
      const step = take("insert", table) as Write;
      return { values: async (value: Row) => {
        step.check?.(value); written.push({ kind: "insert", table, value });
      } };
    }),
    update: vi.fn((table: Table) => {
      const step = take("update", table) as Write;
      return { set: (value: Row) => ({ where: async (condition: SQL) => {
        if (step.where) expect(sql(condition)).toEqual(sql(step.where));
        step.check?.(value); written.push({ kind: "update", table, value, where: condition });
      } }) };
    }),
    transaction: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => {
      const step = take("transaction") as Extract<Step, { kind: "transaction" }>;
      const tx = repository(step.steps, written);
      const result = await callback(tx.db);
      tx.done();
      return result;
    }),
  };
  return { db, written, done: () => expect(queue).toEqual([]) };
}
function read(table: Table, rows: Row[], rest: Omit<Read, "kind" | "table" | "rows"> = {}): Read {
  return { kind: "select", table, rows, ...rest };
}
function useDb(steps: Step[]) {
  const repo = repository(steps);
  repositories.push(repo);
  mocks.getDb.mockResolvedValue(repo.db);
  return repo;
}
function resolveScope(args = input, rows: Row[] = [{ customerId }]): Read {
  return read(customers, rows, {
    selection: { customerId: customers.id },
    limit: 2,
    where: and(eq(customers.userId, args.userId), eq(customers.isActive, true),
      eq(properties.isActive, true), or(isNull(properties.customerId), eq(properties.customerId, customers.id))),
    joins: [
      [properties, eq(properties.id, args.propertyId)],
      [propertyMembers, and(eq(propertyMembers.propertyId, properties.id),
        eq(propertyMembers.userId, args.userId), eq(propertyMembers.status, "active"),
        ne(propertyMembers.role, "pending_applicant"))!],
    ],
  });
}
function verifyScope(args = input, rows: Row[] = [{ id: customerId }]): Read {
  return read(customers, rows, {
    where: and(eq(customers.id, args.customerId), eq(customers.userId, args.userId),
      eq(properties.id, args.propertyId), eq(properties.isActive, true)),
    joins: [
      [properties, and(eq(properties.id, args.propertyId),
        or(isNull(properties.customerId), eq(properties.customerId, customers.id)))!],
      [propertyMembers, and(eq(propertyMembers.propertyId, properties.id),
        eq(propertyMembers.userId, args.userId), eq(propertyMembers.status, "active"),
        ne(propertyMembers.role, "pending_applicant"))!],
    ],
  });
}
function createScope(args = input, rows: Row[] = [{
  customerId, customerUserId: userId, customerEmail: input.userEmail,
  propertyId, propertyCustomerId: customerId, memberId: 31,
}]): Read {
  return read(customers, rows, {
    where: and(eq(customers.id, args.customerId), eq(customers.userId, args.userId), eq(properties.isActive, true)),
    joins: [
      [properties, eq(properties.id, args.propertyId)],
      [propertyMembers, and(eq(propertyMembers.propertyId, args.propertyId),
        eq(propertyMembers.userId, args.userId), eq(propertyMembers.status, "active"),
        ne(propertyMembers.role, "pending_applicant"))!],
    ],
  });
}
function requestRead(rows: Row[] = [request]): Read {
  return read(paymentCheckoutRequests, rows, {
    where: and(eq(paymentCheckoutRequests.userId, userId), eq(paymentCheckoutRequests.customerId, customerId),
      eq(paymentCheckoutRequests.propertyId, propertyId), eq(paymentCheckoutRequests.provider, "moneybird"),
      eq(paymentCheckoutRequests.providerCustomerId, contactId),
      inArray(paymentCheckoutRequests.status, ["pending_link", "linked", "consumed"])),
    order: [desc(paymentCheckoutRequests.createdAt), desc(paymentCheckoutRequests.id)],
  });
}
function createRequestRead(rows: Row[] = []): Read {
  return read(paymentCheckoutRequests, rows, { where: and(
    eq(paymentCheckoutRequests.userId, userId), eq(paymentCheckoutRequests.customerId, customerId),
    eq(paymentCheckoutRequests.propertyId, propertyId), eq(paymentCheckoutRequests.provider, "moneybird"),
    eq(paymentCheckoutRequests.providerCustomerId, contactId),
    inArray(paymentCheckoutRequests.status, ["pending_link", "linked"]),
  ) });
}
function otherPendingRequestRead(rows: Row[] = []): Read {
  return read(paymentCheckoutRequests, rows, { where: and(
    eq(paymentCheckoutRequests.provider, "moneybird"), eq(paymentCheckoutRequests.providerCustomerId, contactId),
    inArray(paymentCheckoutRequests.status, ["pending_link", "linked"]),
  ) });
}
function createPendingSubscriptionRead(rows: Row[] = []): Read {
  return read(subscriptions, rows, { where: and(
    eq(subscriptions.customerId, customerId), eq(subscriptions.propertyId, propertyId),
    eq(subscriptions.provider, "moneybird"), eq(subscriptions.providerCustomerId, contactId),
    eq(subscriptions.status, "pending"), isNull(subscriptions.providerSubscriptionId),
  ) });
}
function verificationReads(metadata: unknown = snapshot, checkout: Row = request): Step[] {
  return [verifyScope(), requestRead([checkout]), read(subscriptionAuditEvents,
    metadata === undefined ? [] : [{ metadata: typeof metadata === "string" ? metadata : JSON.stringify(metadata) }], {
      where: and(eq(subscriptionAuditEvents.customerId, customerId),
        eq(subscriptionAuditEvents.correlationKey, `moneybird:native:${requestId}`)),
    })];
}
function bindingRead(rows: Row[] = [request]): Read {
  return read(paymentCheckoutRequests, rows, { limit: false, where: and(
    eq(paymentCheckoutRequests.provider, "moneybird"),
    eq(paymentCheckoutRequests.providerCustomerId, contactId),
    or(inArray(paymentCheckoutRequests.status, ["pending_link", "linked"]),
      and(eq(paymentCheckoutRequests.requestId, requestId), eq(paymentCheckoutRequests.status, "consumed"))),
    or(isNull(paymentCheckoutRequests.providerSubscriptionId),
      eq(paymentCheckoutRequests.providerSubscriptionId, remoteSubscriptionId)),
  ) });
}
function activationReads(): Step[] {
  return [...verificationReads(), bindingRead()];
}
function activationSteps(options: { existingPayment?: boolean; memberMissing?: boolean; subscription?: Row } = {}): Step {
  const subscription = options.subscription ?? localSubscription;
  const steps: Step[] = [
    read(subscriptions, [subscription], { lock: true }),
    read(paymentCheckoutRequests, [request], { lock: true }),
    read(propertyMembers, options.memberMissing ? [] : [{ id: 31 }], { lock: true,
      joins: [[customers, eq(customers.userId, propertyMembers.userId)], [properties, eq(properties.id, propertyMembers.propertyId)]],
      where: and(eq(customers.id, customerId), eq(propertyMembers.userId, userId), eq(propertyMembers.propertyId, propertyId),
        eq(propertyMembers.status, "active"), ne(propertyMembers.role, "pending_applicant"), eq(properties.isActive, true),
        or(isNull(properties.customerId), eq(properties.customerId, customerId))),
    }),
  ];
  if (!options.memberMissing) {
    steps.push(read(paymentTransactions, options.existingPayment ? [{ id: 41 }] : [], {
      lock: true, where: eq(paymentTransactions.idempotencyKey, `moneybird:initial:${invoiceId}`),
    }));
    if (!options.existingPayment) steps.push(
      { kind: "insert", table: paymentTransactions, check: value => expect(value).toEqual({
        subscriptionId: 21, customerId, provider: "moneybird", providerPaymentId: paymentId,
        mandateId: null, idempotencyKey: `moneybird:initial:${invoiceId}`,
        transactionType: "initial", status: "paid", currency: "EUR", amountMinor: 995,
      }) },
      { kind: "update", table: subscriptions, where: eq(subscriptions.id, 21), check: value => expect(value).toMatchObject({
        status: "active", currentPeriodStart: new Date(`${today}T00:00:00.000Z`),
        currentPeriodEnd: new Date(`${periodEnd}T00:00:00.000Z`), renewalAt: new Date(`${periodEnd}T00:00:00.000Z`),
      }) },
      { kind: "update", table: properties, where: eq(properties.id, propertyId), check: value => {
        expect(value).toMatchObject({
          subscriptionType: "digital", subscriptionActive: true,
          subscriptionStartDate: new Date(`${today}T00:00:00.000Z`), subscriptionEndDate: new Date(`${periodEnd}T00:00:00.000Z`),
        });
        expect(value).not.toHaveProperty("customerId");
      } },
      { kind: "update", table: paymentCheckoutRequests, where: eq(paymentCheckoutRequests.id, 11), check: value => expect(value).toMatchObject({ status: "consumed" }) },
      read(subscriptionAuditEvents, [], { where: eq(subscriptionAuditEvents.correlationKey, `moneybird:activated:${invoiceId}`) }),
      { kind: "insert", table: subscriptionAuditEvents, check: value => {
        expect(value).toMatchObject({ subscriptionId: 21, customerId, action: "moneybird_initial_payment_succeeded", toStatus: "active" });
        expect(JSON.parse(String(value.metadata))).toMatchObject({
          invoiceId, propertyId, requestId, verificationSource: "moneybird_native_api",
          mandateVerification: {
            source: "GET /contacts/{contact_id}/moneybird_payments_mandate.json",
            contactId, sepaMandate: true, createdAt: preparedAt, type: null,
          },
        });
      } },
    );
  }
  return { kind: "transaction", steps };
}
// Permission is explicit and synthetic, never a global permissive default.
// Only provider-evidence / checkout setup opts into this exact fixture identity.
function allowSyntheticContactIdentity() {
  mocks.verifyContact.mockImplementation(async (actualSettings, actualContactId, actualEmail) => {
    expect(actualSettings).toEqual(settings);
    expect(actualContactId).toBe(contactId);
    expect(actualEmail).toBe(input.userEmail);
  });
}
function checkoutSetup(checkoutContext = context) {
  allowSyntheticContactIdentity();
  mocks.prepare.mockResolvedValue(checkoutContext);
}
function providerEvidence(invoicePayload: unknown = invoice, mandatePayload: unknown = mandate) {
  allowSyntheticContactIdentity();
  mocks.prepare.mockResolvedValue(context);
  mocks.listSubscriptions.mockResolvedValue([nativeSubscriptionSchema.parse(remoteSubscription)]);
  mocks.listInvoices.mockResolvedValue([{ id: invoiceId, subscription_id: remoteSubscriptionId }]);
  const responses = [
    { url: `https://moneybird.com/api/v2/${administrationId}/sales_invoices/${invoiceId}.json`, payload: invoicePayload },
    { url: `https://moneybird.com/api/v2/${administrationId}/contacts/${contactId}/moneybird_payments_mandate.json`, payload: mandatePayload },
  ];
  fetchMock.mockImplementation(async (url, init) => {
    const expected = responses.shift();
    if (!expected) throw new Error("Unplanned provider request");
    expect(String(url)).toBe(expected.url);
    expect(init?.method ?? "GET").toBe("GET");
    expect(init?.redirect).toBe("error");
    expect(init?.headers).toEqual({ Authorization: "Bearer synthetic-invoice-token", Accept: "application/json" });
    return new Response(JSON.stringify(expected.payload), { status: 200 });
  });
}
function noFurtherProvider() {
  expect(mocks.prepare).not.toHaveBeenCalled();
  expect(mocks.listSubscriptions).not.toHaveBeenCalled();
  expect(mocks.listInvoices).not.toHaveBeenCalled();
  expect(mocks.generate).not.toHaveBeenCalled();
  expect(fetchMock).not.toHaveBeenCalled();
}
function noProvider() {
  expect(mocks.verifyContact).not.toHaveBeenCalled();
  noFurtherProvider();
}
function contactBeforePrepare() {
  expect(mocks.verifyContact).toHaveBeenCalledTimes(1);
  expect(mocks.verifyContact).toHaveBeenCalledWith(settings, contactId, input.userEmail);
  expect(mocks.verifyContact.mock.invocationCallOrder[0]).toBeLessThan(mocks.prepare.mock.invocationCallOrder[0]);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  vi.resetAllMocks();
  repositories = [];
  for (const [key, value] of Object.entries({
    MONEYBIRD_PILOT_ENABLED: "true", MONEYBIRD_PILOT_EMAIL: input.userEmail,
    MONEYBIRD_PILOT_CONTACT_ID: contactId, MONEYBIRD_ADMINISTRATION_ID: administrationId,
    MONEYBIRD_DIGITAL_PRODUCT_ID: productId, MONEYBIRD_API_TOKEN: settings.invoiceToken,
    MONEYBIRD_LINK_SETUP_TOKEN: settings.settingsToken,
  })) vi.stubEnv(key, value);
  vi.stubEnv("DATABASE_URL", undefined);
  vi.stubEnv("DRIZZLE_DATABASE_URL", undefined);
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("TEST_ISOLATED", "true");
  mocks.getDb.mockImplementation(() => { throw new Error("Unplanned getDb; actual DB is forbidden"); });
  for (const fn of [mocks.verifyContact, mocks.prepare, mocks.listSubscriptions, mocks.listInvoices, mocks.generate]) {
    fn.mockImplementation(() => { throw new Error("Unplanned hosted provider call"); });
  }
  fetchMock.mockImplementation(async () => { throw new Error("Unplanned fetch; actual network is forbidden"); });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  try { for (const repo of repositories) repo.done(); }
  finally { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.useRealTimers(); }
});

describe("moneybirdPilotReady — async provider identity gate, no DB", () => {
  it("keeps the unplanned contact-verification default fail closed", async () => {
    await expect(moneybirdPilotReady(input.userEmail)).resolves.toBe(false);
    expect(mocks.verifyContact).toHaveBeenCalledTimes(1);
    expect(mocks.verifyContact).toHaveBeenCalledWith(settings, contactId, input.userEmail);
    expect(mocks.getDb).not.toHaveBeenCalled(); noFurtherProvider();
  });
  it.each([
    "MONEYBIRD_NATIVE_CONTACT_IDENTITY_MISMATCH",
    "MONEYBIRD_NATIVE_CONTACT_INVALID",
    "MONEYBIRD_NATIVE_HTTP_403",
    "MONEYBIRD_NATIVE_HTTP_404",
    "MONEYBIRD_NATIVE_HTTP_503",
  ])("returns false, not readiness, for rejected provider identity/error %s", async code => {
    mocks.verifyContact.mockRejectedValueOnce(new Error(code));
    await expect(moneybirdPilotReady(input.userEmail)).resolves.toBe(false);
    expect(mocks.verifyContact).toHaveBeenCalledTimes(1);
    expect(mocks.verifyContact).toHaveBeenCalledWith(settings, contactId, input.userEmail);
    expect(mocks.getDb).not.toHaveBeenCalled(); noFurtherProvider();
  });
  it.each(["disabled", "wrong-email", "missing-email", "missing-token", "missing-contact", "malformed-contact", "malformed-pilot-email"])(
    "rejects %s before any DB/contact/provider access", async mode => {
      if (mode === "disabled") vi.stubEnv("MONEYBIRD_PILOT_ENABLED", "false");
      if (mode === "missing-token") vi.stubEnv("MONEYBIRD_API_TOKEN", "");
      if (mode === "missing-contact") vi.stubEnv("MONEYBIRD_PILOT_CONTACT_ID", "");
      if (mode === "malformed-contact") vi.stubEnv("MONEYBIRD_PILOT_CONTACT_ID", "401?admin=999");
      if (mode === "malformed-pilot-email") vi.stubEnv("MONEYBIRD_PILOT_EMAIL", "not-an-email");
      const email = mode === "wrong-email" ? "other@example.test" : mode === "missing-email" ? null : input.userEmail;
      await expect(moneybirdPilotReady(email)).resolves.toBe(false);
      expect(mocks.getDb).not.toHaveBeenCalled(); noProvider();
    },
  );
  it("awaits the exact synthetic contact identity before reporting ready, without DB access", async () => {
    checkoutSetup();
    let finishContact!: () => void;
    const contactPending = new Promise<void>(resolve => { finishContact = resolve; });
    const allowedIdentity = mocks.verifyContact.getMockImplementation()!;
    mocks.verifyContact.mockImplementation(async (...args) => {
      await allowedIdentity(...args);
      await contactPending;
    });
    let settled = false;
    const readiness = moneybirdPilotReady(` ${input.userEmail.toUpperCase()} `);
    void readiness.then(() => { settled = true; });
    await Promise.resolve();
    await Promise.resolve();
    expect(settled).toBe(false);
    expect(mocks.verifyContact).toHaveBeenCalledTimes(1);
    expect(mocks.verifyContact).toHaveBeenCalledWith(settings, contactId, input.userEmail);
    expect(mocks.getDb).not.toHaveBeenCalled(); noFurtherProvider();
    finishContact();
    await expect(readiness).resolves.toBe(true);
    expect(mocks.getDb).not.toHaveBeenCalled(); noFurtherProvider();
  });
  it("rechecks provider identity and closes again after a previously allowed result", async () => {
    checkoutSetup();
    await expect(moneybirdPilotReady(input.userEmail)).resolves.toBe(true);
    mocks.verifyContact.mockRejectedValueOnce(new Error("MONEYBIRD_NATIVE_CONTACT_IDENTITY_MISMATCH"));
    await expect(moneybirdPilotReady(input.userEmail)).resolves.toBe(false);
    expect(mocks.verifyContact).toHaveBeenCalledTimes(2);
    expect(mocks.getDb).not.toHaveBeenCalled(); noFurtherProvider();
  });
});

describe("resolve checkout billing customer — address-bound membership, scripted SQL proof", () => {
  it.each(["disabled", "wrong-email", "missing-email", "missing-token", "missing-contact", "malformed-contact"])(
    "rejects %s before any DB/contact/provider access", async mode => {
      if (mode === "disabled") vi.stubEnv("MONEYBIRD_PILOT_ENABLED", "false");
      if (mode === "missing-token") vi.stubEnv("MONEYBIRD_API_TOKEN", "");
      if (mode === "missing-contact") vi.stubEnv("MONEYBIRD_PILOT_CONTACT_ID", "");
      if (mode === "malformed-contact") vi.stubEnv("MONEYBIRD_PILOT_CONTACT_ID", "401?admin=999");
      const userEmail = mode === "wrong-email" ? "other@example.test" : mode === "missing-email" ? null : input.userEmail;
      await expect(resolveMoneybirdCheckoutCustomer({ userId, userEmail, propertyId }))
        .rejects.toThrow("MONEYBIRD_PILOT_UNAVAILABLE");
      expect(mocks.getDb).not.toHaveBeenCalled(); noProvider();
    },
  );
  it("resolves the sole own active customer using membership plus null-or-own legacy scope, without provider or writes", async () => {
    const repo = useDb([resolveScope()]);
    // Exact select/joins/predicate/limit are asserted: this mock is not a SQL engine.
    await expect(resolveMoneybirdCheckoutCustomer({ userId, userEmail: input.userEmail, propertyId }))
      .resolves.toBe(customerId);
    expect(mocks.getDb).toHaveBeenCalledTimes(1);
    expect(repo.written).toEqual([]); noProvider();
  });
  it.each([
    ["other user", { ...input, userId: 102 }],
    ["other property", { ...input, propertyId: 302 }],
    ["inactive customer", input],
    ["inactive property", input],
    ["inactive/revoked membership", input],
    ["pending applicant", input],
    ["foreign non-null legacy customer", input],
  ])("rejects zero scoped rows for %s without fallback or provider access", async (_label, args) => {
    const repo = useDb([resolveScope(args, [])]);
    await expect(resolveMoneybirdCheckoutCustomer({ userId: args.userId, userEmail: args.userEmail, propertyId: args.propertyId }))
      .rejects.toThrow("ACTIVE_PROPERTY_MEMBERSHIP_REQUIRED");
    expect(mocks.getDb).toHaveBeenCalledTimes(1);
    expect(repo.written).toEqual([]); noProvider();
  });
  it("rejects two own active billing customers instead of selecting the first", async () => {
    const repo = useDb([resolveScope(input, [{ customerId }, { customerId: 202 }])]);
    await expect(resolveMoneybirdCheckoutCustomer({ userId, userEmail: input.userEmail, propertyId }))
      .rejects.toThrow("MONEYBIRD_BILLING_CUSTOMER_AMBIGUOUS");
    expect(repo.written).toEqual([]); noProvider();
  });
  it("fails closed when the repository is unavailable without provider access", async () => {
    mocks.getDb.mockResolvedValueOnce(null);
    await expect(resolveMoneybirdCheckoutCustomer({ userId, userEmail: input.userEmail, propertyId }))
      .rejects.toThrow("Database unavailable");
    expect(mocks.getDb).toHaveBeenCalledTimes(1); noProvider();
  });
});

describe("native invoice evidence — real pure validation, fail closed", () => {
  it("accepts exactly the bound paid EUR 9.95 invoice in the current first period", () => {
    expect(verifiedNativePremiumInvoice(invoice, expectedInvoice)).toMatchObject({ id: invoiceId });
    expect(mocks.getDb).not.toHaveBeenCalled(); noProvider();
  });
  it.each([
    ["administration", { administration_id: "999" }],
    ["workflow", { workflow_id: "999" }],
    ["contact", { contact_id: "999" }],
    ["product", { details: [{ product_id: "999" }] }],
    ["subscription", { subscription_id: "999" }],
    ["recurring", { recurring_sales_invoice_id: "999" }],
    ["missing recurring", { recurring_sales_invoice_id: undefined }],
    ["currency", { currency: "USD" }],
    ["unpaid", { state: "open" }],
    ["gross amount", { total_price_incl_tax: "9.94" }],
    ["paid amount", { total_paid: "9.94" }],
    ["remaining amount", { total_unpaid: "0.01" }],
    ["payment amount", { payments: [{ payment_transaction_id: paymentId, price: "9.94" }] }],
    ["malformed money", { total_paid: "9,95" }],
    ["extra line", { details: [{ product_id: productId }, { product_id: productId }] }],
    ["extra payment", { payments: [...invoice.payments, ...invoice.payments] }],
    ["historical invoice date", { invoice_date: "2000-01-01" }],
    ["next period invoice date", { invoice_date: periodEnd }],
    ["paid before checkout tolerance", { paid_at: new Date(Date.parse(preparedAt) - 300_001).toISOString() }],
    ["future paid timestamp", { paid_at: new Date(now.getTime() + 300_001).toISOString() }],
    ["invalid paid timestamp", { paid_at: "not-a-date" }],
    ["missing administration", { administration_id: undefined }],
    ["missing workflow", { workflow_id: undefined }],
  ])("rejects %s mismatch without DB/provider access", (_label, patch) => {
    expect(verifiedNativePremiumInvoice({ ...invoice, ...patch }, expectedInvoice)).toBeNull();
    expect(mocks.getDb).not.toHaveBeenCalled(); noProvider();
  });
});

describe("native checkout authorization and immutable evidence", () => {
  it.each(["disabled", "wrong-email", "missing-email", "missing-token"])("%s never reaches DB or provider", async mode => {
    if (mode === "disabled") vi.stubEnv("MONEYBIRD_PILOT_ENABLED", "false");
    if (mode === "missing-token") vi.stubEnv("MONEYBIRD_API_TOKEN", "");
    const args = { ...input, userEmail: mode === "wrong-email" ? "other@example.test" : mode === "missing-email" ? null : input.userEmail };
    await expect(verifyMoneybirdNativeCheckout(args)).rejects.toThrow("MONEYBIRD_PILOT_UNAVAILABLE");
    await expect(createMoneybirdCheckoutRequest(args)).rejects.toThrow(/MONEYBIRD_PILOT|CUSTOMER_EMAIL_REQUIRED/);
    expect(mocks.getDb).not.toHaveBeenCalled(); noProvider();
  });
  it.each([
    ["other user", { ...input, userId: 102 }],
    ["other property", { ...input, propertyId: 302 }],
    ["inactive/revoked membership", input],
    ["pending applicant", input],
  ])("rejects %s at the real membership predicate before provider or writes", async (_label, args) => {
    const repo = useDb([verifyScope(args, []), createScope(args, [])]);
    await expect(verifyMoneybirdNativeCheckout(args)).rejects.toThrow("ACTIVE_PROPERTY_MEMBERSHIP_REQUIRED");
    await expect(createMoneybirdCheckoutRequest(args)).rejects.toThrow("ACTIVE_PROPERTY_MEMBERSHIP_REQUIRED");
    expect(repo.written).toEqual([]); noProvider();
  });
  it("rejects another non-null legacy customer at create runtime and verify SQL before provider or writes", async () => {
    const repo = useDb([
      createScope(input, [{
        customerId, customerUserId: userId, customerEmail: input.userEmail,
        propertyId, propertyCustomerId: 999, memberId: 31,
      }]),
      verifyScope(input, []),
    ]);
    await expect(createMoneybirdCheckoutRequest(input)).rejects.toThrow("ACTIVE_PROPERTY_MEMBERSHIP_REQUIRED");
    await expect(verifyMoneybirdNativeCheckout(input)).rejects.toThrow("ACTIVE_PROPERTY_MEMBERSHIP_REQUIRED");
    expect(repo.db.transaction).not.toHaveBeenCalled();
    expect(repo.written).toEqual([]); noProvider();
  });
  it("no checkout is not_started without provider access", async () => {
    const repo = useDb([verifyScope(), requestRead([])]);
    await expect(verifyMoneybirdNativeCheckout(input)).resolves.toEqual({ status: "not_started", propertyId });
    expect(repo.written).toEqual([]); noProvider();
  });
  it.each([
    ["missing", null], ["invalid JSON", "{"],
    ["request", { ...snapshot, requestId: "mbreq_other" }],
    ["property", { ...snapshot, propertyId: 302 }],
    ["administration", { ...snapshot, administrationId: "999" }],
    ["product", { ...snapshot, productId: "999" }],
    ["missing baseline", { ...snapshot, baselineSubscriptionIds: undefined }],
    ["invalid preparedAt", { ...snapshot, preparedAt: "invalid" }],
  ])("rejects %s snapshot before provider or writes", async (_label, metadata) => {
    const repo = useDb(verificationReads(metadata));
    await expect(verifyMoneybirdNativeCheckout(input)).rejects.toThrow("MONEYBIRD_NATIVE_BASELINE_REQUIRED");
    expect(repo.written).toEqual([]); noProvider();
  });
  it.each(["templateId", "workflowId"])("rejects changed %s without invoice reads or writes", async key => {
    const repo = useDb(verificationReads());
    checkoutSetup({ ...context, [key]: "999" });
    await expect(verifyMoneybirdNativeCheckout(input)).rejects.toThrow("MONEYBIRD_NATIVE_TEMPLATE_CHANGED");
    contactBeforePrepare();
    expect(mocks.prepare).toHaveBeenCalledWith(settings, contactId, fetchMock, true);
    expect(mocks.listSubscriptions).not.toHaveBeenCalled(); expect(fetchMock).not.toHaveBeenCalled();
    expect(repo.written).toEqual([]);
  });
  it.each([
    ["baseline contract", { ...remoteSubscription, id: "899" }],
    ["historical contract", { ...remoteSubscription, start_date: "2000-01-01" }],
    ["future contract", { ...remoteSubscription, start_date: "2099-01-01" }],
    ["annual contract", { ...remoteSubscription, frequency_type: "year" }],
    ["two-month contract", { ...remoteSubscription, frequency: 2 }],
    ["cancelled", { ...remoteSubscription, cancelled_at: preparedAt }],
    ["ended", { ...remoteSubscription, end_date: today }],
    ["other product", { ...remoteSubscription, product_id: "999" }],
    ["other contact", { ...remoteSubscription, contact_id: "999" }],
    ["other administration", { ...remoteSubscription, administration_id: "999" }],
  ])("does not activate %s (real selectNewNativeSubscription)", async (_label, candidate) => {
    const repo = useDb(verificationReads()); providerEvidence();
    mocks.listSubscriptions.mockResolvedValue([nativeSubscriptionSchema.parse(candidate)]);
    await expect(verifyMoneybirdNativeCheckout(input)).resolves.toEqual({ status: "pending_contract", propertyId });
    expect(mocks.listInvoices).not.toHaveBeenCalled(); expect(fetchMock).not.toHaveBeenCalled();
    expect(repo.written).toEqual([]);
  });
});

describe("native API activation — scripted repository only", () => {
  it("resolves and reuses a null-legacy checkout, activates through the null-or-own SQL lock, then rechecks without duplicate writes", async () => {
    const consumed = { ...request, status: "consumed", providerSubscriptionId: remoteSubscriptionId };
    const repo = useDb([
      resolveScope(),
      createScope(input, [{
        customerId, customerUserId: userId, customerEmail: input.userEmail,
        propertyId, propertyCustomerId: null, memberId: 31,
      }]),
      { kind: "transaction", steps: [
        read(customers, [{ id: customerId }], { lock: true, where: eq(customers.id, customerId) }),
        createRequestRead([{ requestId, providerCustomerId: contactId }]),
        read(subscriptionAuditEvents, [{ id: 51 }], { where: eq(subscriptionAuditEvents.correlationKey, `moneybird:native:${requestId}`) }),
      ] },
      ...activationReads(), read(subscriptions, [localSubscription]), activationSteps(),
      verifyScope(), requestRead([consumed]), read(subscriptions, [{ id: 21 }], {
        where: and(eq(subscriptions.provider, "moneybird"), eq(subscriptions.providerCustomerId, contactId),
          eq(subscriptions.providerSubscriptionId, remoteSubscriptionId), eq(subscriptions.customerId, customerId),
          eq(subscriptions.propertyId, propertyId), eq(subscriptions.status, "active")),
      }),
    ]);
    const resolvedCustomerId = await resolveMoneybirdCheckoutCustomer({ userId, userEmail: input.userEmail, propertyId });
    expect(resolvedCustomerId).toBe(customerId);
    const args = { ...input, customerId: resolvedCustomerId };
    checkoutSetup();
    mocks.generate.mockResolvedValue("https://mnbrd.com/s/synthetic-native");
    await expect(createMoneybirdCheckoutRequest(args)).resolves.toMatchObject({ requestId, reused: true });
    expect(repo.written).toEqual([]);
    providerEvidence();
    await expect(verifyMoneybirdNativeCheckout(args)).resolves.toEqual({ status: "active", propertyId });
    const writtenAfterActivation = [...repo.written];
    await expect(verifyMoneybirdNativeCheckout(args)).resolves.toEqual({ status: "active", propertyId });
    expect(repo.written).toEqual(writtenAfterActivation);
    expect(repo.written.filter(write => write.table === paymentTransactions)).toHaveLength(1);
    expect(repo.written.filter(write => write.table === subscriptionAuditEvents)).toHaveLength(1);
    const propertyWrites = repo.written.filter(write => write.table === properties);
    expect(propertyWrites).toHaveLength(1);
    expect(propertyWrites[0].value).not.toHaveProperty("customerId");
    expect(repo.written.some(write => write.table === customers || write.table === propertyMembers || write.table === paymentWebhookEvents)).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(mocks.verifyContact).toHaveBeenCalledTimes(2);
    expect(mocks.prepare).toHaveBeenCalledTimes(2);
    expect(mocks.listSubscriptions).toHaveBeenCalledTimes(1);
  });
  it("rejects a foreign non-null legacy customer at the activation membership recheck even after valid provider evidence", async () => {
    // Empty rows model the result of the exact null-or-own SQL predicate after
    // a concurrent foreign assignment; no permissive repository fallback exists.
    const repo = useDb([...activationReads(), read(subscriptions, [localSubscription]), activationSteps({ memberMissing: true })]);
    providerEvidence();
    await expect(verifyMoneybirdNativeCheckout(input)).rejects.toThrow("ACTIVE_PROPERTY_MEMBERSHIP_REQUIRED");
    expect(repo.db.transaction).toHaveBeenCalledTimes(1);
    expect(repo.written).toEqual([]);
  });
  it.each([
    "MONEYBIRD_NATIVE_CONTACT_IDENTITY_MISMATCH",
    "MONEYBIRD_NATIVE_CONTACT_INVALID",
    "MONEYBIRD_NATIVE_HTTP_404",
  ])("contact verification rejects %s after snapshot but before prepare/linking/payment/activation", async code => {
    const repo = useDb(verificationReads());
    mocks.verifyContact.mockImplementationOnce(async (...args) => {
      expect(args).toEqual([settings, contactId, input.userEmail]);
      repo.done(); // Ownership, checkout and valid immutable snapshot read first.
      throw new Error(code);
    });
    await expect(verifyMoneybirdNativeCheckout(input)).rejects.toThrow(code);
    expect(mocks.verifyContact).toHaveBeenCalledTimes(1);
    expect(repo.db.transaction).not.toHaveBeenCalled();
    expect(repo.db.insert).not.toHaveBeenCalled(); expect(repo.db.update).not.toHaveBeenCalled();
    expect(repo.written).toEqual([]); noFurtherProvider();
  });
  it("auto-links the single pending subscription and activates ONLY the bound property, with official mandate evidence, null mandateId and no webhook writes", async () => {
    const repo = useDb([
      ...activationReads(), read(subscriptions, []),
      { kind: "transaction", steps: [
        read(subscriptions, [{ id: 21 }], { limit: 2, lock: true, where: and(
          eq(subscriptions.provider, "moneybird"), eq(subscriptions.customerId, customerId),
          eq(subscriptions.propertyId, propertyId), eq(subscriptions.providerCustomerId, contactId),
          eq(subscriptions.status, "pending"), isNull(subscriptions.providerSubscriptionId),
        ) }),
        { kind: "update", table: subscriptions, where: eq(subscriptions.id, 21), check: value => expect(value).toEqual({ providerSubscriptionId: remoteSubscriptionId }) },
        { kind: "update", table: paymentCheckoutRequests, where: eq(paymentCheckoutRequests.id, 11), check: value => expect(value).toMatchObject({ providerSubscriptionId: remoteSubscriptionId, status: "linked" }) },
      ] },
      read(subscriptions, [localSubscription]), activationSteps(),
    ]);
    providerEvidence();
    await expect(verifyMoneybirdNativeCheckout(input)).resolves.toEqual({ status: "active", propertyId });
    contactBeforePrepare();
    expect(mocks.prepare).toHaveBeenCalledWith(settings, contactId, fetchMock, true);
    expect(mocks.listInvoices).toHaveBeenCalledWith(settings, contactId, recurringId);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(repo.written.filter(write => write.table === properties)).toHaveLength(1);
    expect(repo.written.some(write => write.table === paymentWebhookEvents)).toBe(false);
    expect(repo.written.some(write => write.table === customers || write.table === propertyMembers)).toBe(false);
  });
  it("unpaid invoice stays pending_payment with zero writes and no mandate request", async () => {
    const repo = useDb(activationReads());
    providerEvidence({ ...invoice, state: "open", total_paid: "0.00", total_unpaid: "9.95" });
    await expect(verifyMoneybirdNativeCheckout(input)).resolves.toEqual({ status: "pending_payment", propertyId });
    expect(fetchMock).toHaveBeenCalledTimes(1); expect(repo.written).toEqual([]);
  });
  it("inactive official SEPA mandate stays pending_mandate with zero writes", async () => {
    const repo = useDb(activationReads()); providerEvidence(invoice, { sepa_mandate: false, created_at: preparedAt });
    await expect(verifyMoneybirdNativeCheckout(input)).resolves.toEqual({ status: "pending_mandate", propertyId });
    expect(fetchMock).toHaveBeenCalledTimes(2); expect(repo.written).toEqual([]);
  });
  it("malformed mandate cannot activate", async () => {
    const repo = useDb(activationReads()); providerEvidence(invoice, { sepa_mandate: "true", id: contactId });
    await expect(verifyMoneybirdNativeCheckout(input)).rejects.toThrow("MONEYBIRD_MANDATE_RESPONSE_INVALID");
    expect(repo.written).toEqual([]);
  });
  it.each([
    ["none", []],
    ["multiple", [request, { ...request, id: 12, requestId: "mbreq_other" }]],
    ["another request", [{ ...request, requestId: "mbreq_other" }]],
  ])("rejects %s matching checkout bindings before invoices or writes", async (_label, bindings) => {
    const repo = useDb([...verificationReads(), bindingRead(bindings)]); providerEvidence();
    await expect(verifyMoneybirdNativeCheckout(input)).rejects.toThrow("AMBIGUOUS_CHECKOUT_BINDING");
    expect(mocks.listInvoices).not.toHaveBeenCalled(); expect(fetchMock).not.toHaveBeenCalled();
    expect(repo.written).toEqual([]);
  });
  it("two new matching contracts are ambiguous, with no invoice reads or writes", async () => {
    const repo = useDb(verificationReads()); providerEvidence();
    mocks.listSubscriptions.mockResolvedValue([remoteSubscription, { ...remoteSubscription, id: "999" }]);
    await expect(verifyMoneybirdNativeCheckout(input)).rejects.toThrow("MONEYBIRD_NATIVE_AMBIGUOUS_SUBSCRIPTION");
    expect(fetchMock).not.toHaveBeenCalled(); expect(repo.written).toEqual([]);
  });
  it("two valid paid invoices are ambiguous, with no mandate request or writes", async () => {
    const repo = useDb(activationReads()); providerEvidence();
    mocks.listInvoices.mockResolvedValue([
      { id: invoiceId, subscription_id: remoteSubscriptionId },
      { id: "905", subscription_id: remoteSubscriptionId },
    ]);
    fetchMock.mockImplementation(async url => {
      const match = String(url).match(/\/sales_invoices\/(903|905)\.json$/);
      if (!match) throw new Error("Unexpected fetch (including mandate)");
      return new Response(JSON.stringify({ ...invoice, id: match[1] }));
    });
    await expect(verifyMoneybirdNativeCheckout(input)).rejects.toThrow("MONEYBIRD_NATIVE_AMBIGUOUS_INVOICE");
    expect(fetchMock).toHaveBeenCalledTimes(2); expect(repo.written).toEqual([]);
  });
  it("ambiguous pending local subscriptions cannot auto-link or activate", async () => {
    const repo = useDb([...activationReads(), read(subscriptions, []),
      { kind: "transaction", steps: [read(subscriptions, [{ id: 21 }, { id: 22 }], { limit: 2, lock: true })] },
      read(subscriptions, []),
    ]); providerEvidence();
    await expect(verifyMoneybirdNativeCheckout(input)).rejects.toThrow("CHECKOUT_REQUEST_SCOPE_MISMATCH");
    expect(repo.written).toEqual([]);
  });
  it("a prebound remote contract cannot silently change", async () => {
    const repo = useDb(verificationReads(snapshot, { ...request, providerSubscriptionId: "999" })); providerEvidence();
    await expect(verifyMoneybirdNativeCheckout(input)).rejects.toThrow("MONEYBIRD_NATIVE_SUBSCRIPTION_BINDING_CHANGED");
    expect(mocks.listInvoices).not.toHaveBeenCalled(); expect(repo.written).toEqual([]);
  });
  it.each(["customerId", "propertyId"])("a local %s mismatch never activates", async key => {
    const repo = useDb([...activationReads(), read(subscriptions, [{ ...localSubscription, [key]: 999 }])]); providerEvidence();
    await expect(verifyMoneybirdNativeCheckout(input)).rejects.toThrow("CHECKOUT_REQUEST_SCOPE_MISMATCH");
    expect(repo.written).toEqual([]);
  });
  it("rechecks membership under the scripted transaction lock before activation writes", async () => {
    const repo = useDb([...activationReads(), read(subscriptions, [localSubscription]), activationSteps({ memberMissing: true })]);
    providerEvidence();
    await expect(verifyMoneybirdNativeCheckout(input)).rejects.toThrow("ACTIVE_PROPERTY_MEMBERSHIP_REQUIRED");
    expect(repo.written).toEqual([]);
  });
  it("existing invoice idempotency evidence causes no repeat writes or webhook mutation", async () => {
    const repo = useDb([...activationReads(), read(subscriptions, [localSubscription]), activationSteps({ existingPayment: true })]);
    providerEvidence();
    await expect(verifyMoneybirdNativeCheckout(input)).resolves.toEqual({ status: "active", propertyId });
    expect(repo.written).toEqual([]);
  });
  it.each([true, false])("consumed checkout returns existing active=%s without provider or writes", async active => {
    const consumed = { ...request, status: "consumed", providerSubscriptionId: remoteSubscriptionId };
    const repo = useDb([verifyScope(), requestRead([consumed]), read(subscriptions, active ? [{ id: 21 }] : [], {
      where: and(eq(subscriptions.provider, "moneybird"), eq(subscriptions.providerCustomerId, contactId),
        eq(subscriptions.providerSubscriptionId, remoteSubscriptionId), eq(subscriptions.customerId, customerId),
        eq(subscriptions.propertyId, propertyId), eq(subscriptions.status, "active")),
    })]);
    await expect(verifyMoneybirdNativeCheckout(input)).resolves.toEqual({ status: active ? "active" : "pending_payment", propertyId });
    expect(repo.written).toEqual([]); noProvider();
  });
  it("concurrent consumed rechecks are read-only (in-process mock, NOT real DB race/locking proof)", async () => {
    const consumed = { ...request, status: "consumed", providerSubscriptionId: remoteSubscriptionId };
    const repos = [0, 1].map(() => repository([verifyScope(), requestRead([consumed]), read(subscriptions, [{ id: 21 }])]));
    repositories.push(...repos);
    mocks.getDb.mockReset().mockResolvedValueOnce(repos[0].db).mockResolvedValueOnce(repos[1].db);
    expect(await Promise.all([verifyMoneybirdNativeCheckout(input), verifyMoneybirdNativeCheckout(input)]))
      .toEqual([{ status: "active", propertyId }, { status: "active", propertyId }]);
    expect(repos.flatMap(repo => repo.written)).toEqual([]); noProvider();
  });
});

describe("create native checkout — server binding, not payment proof", () => {
  it.each([
    "MONEYBIRD_NATIVE_CONTACT_IDENTITY_MISMATCH",
    "MONEYBIRD_NATIVE_CONTACT_INVALID",
    "MONEYBIRD_NATIVE_HTTP_403",
  ])("contact check rejects %s after membership but before prepare/transaction/link", async code => {
    const repo = useDb([createScope()]);
    mocks.verifyContact.mockImplementationOnce(async (...args) => {
      expect(args).toEqual([settings, contactId, input.userEmail]);
      repo.done(); // Membership reads have completed before identity verification.
      throw new Error(code);
    });
    await expect(createMoneybirdCheckoutRequest(input)).rejects.toThrow(code);
    expect(mocks.verifyContact).toHaveBeenCalledTimes(1);
    expect(repo.db.transaction).not.toHaveBeenCalled();
    expect(repo.db.insert).not.toHaveBeenCalled(); expect(repo.db.update).not.toHaveBeenCalled();
    expect(repo.written).toEqual([]); noFurtherProvider();
  });
  it.each([customerId, null])("creates pending binding plus immutable baseline audit for legacy customerId=%s, then generates only a hosted link", async propertyCustomerId => {
    let generatedRequestId = "";
    const repo = useDb([createScope(input, [{
      customerId, customerUserId: userId, customerEmail: input.userEmail,
      propertyId, propertyCustomerId, memberId: 31,
    }]), { kind: "transaction", steps: [
      read(customers, [{ id: customerId }], { lock: true, where: eq(customers.id, customerId) }),
      createRequestRead(), otherPendingRequestRead(), createPendingSubscriptionRead(),
      { kind: "insert", table: subscriptions, check: value => expect(value).toEqual({
        customerId, propertyId, planCode: "digital", status: "pending", currency: "EUR",
        amountMinor: 995, vatRateBps: 2100, vatAmountMinor: 173, provider: "moneybird", providerCustomerId: contactId,
      }) },
      { kind: "insert", table: paymentCheckoutRequests, check: value => {
        expect(value).toMatchObject({ userId, customerId, propertyId, provider: "moneybird", providerCustomerId: contactId, status: "pending_link" });
        expect(value.requestId).toMatch(/^mbreq_[a-f\d-]+$/); generatedRequestId = String(value.requestId);
      } },
      read(subscriptionAuditEvents, []),
      { kind: "insert", table: subscriptionAuditEvents, check: value => {
        expect(value).toMatchObject({ customerId, action: "moneybird_native_checkout_prepared", correlationKey: `moneybird:native:${generatedRequestId}` });
        expect(nativeCheckoutSnapshotSchema.parse(JSON.parse(String(value.metadata)))).toEqual({
          ...snapshot, requestId: generatedRequestId, preparedAt: now.toISOString(),
        });
      } },
    ] }]);
    checkoutSetup();
    mocks.generate.mockResolvedValue("https://mnbrd.com/s/synthetic-native");
    const result = await createMoneybirdCheckoutRequest(input);
    expect(result).toEqual({ requestId: generatedRequestId, provider: "moneybird", status: "pending_link", checkoutUrl: "https://mnbrd.com/s/synthetic-native", reused: false });
    contactBeforePrepare();
    expect(mocks.prepare.mock.invocationCallOrder[0]).toBeLessThan(repo.db.transaction.mock.invocationCallOrder[0]);
    expect(repo.db.transaction.mock.invocationCallOrder[0]).toBeLessThan(mocks.generate.mock.invocationCallOrder[0]);
    expect(mocks.prepare).toHaveBeenCalledWith(settings, contactId);
    expect(mocks.generate).toHaveBeenCalledWith(context, contactId);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(repo.written.some(write => write.table === properties || write.table === paymentTransactions || write.table === paymentWebhookEvents)).toBe(false);
  });
  it("reuses a pending binding without rewriting its original snapshot or subscription", async () => {
    const repo = useDb([createScope(), { kind: "transaction", steps: [
      read(customers, [{ id: customerId }], { lock: true }),
      createRequestRead([{ requestId, providerCustomerId: contactId }]),
      read(subscriptionAuditEvents, [{ id: 51 }], { where: eq(subscriptionAuditEvents.correlationKey, `moneybird:native:${requestId}`) }),
    ] }]);
    checkoutSetup({ ...context, baselineSubscriptionIds: ["899", "900"] });
    mocks.generate.mockResolvedValue("https://mnbrd.com/s/refreshed-native");
    await expect(createMoneybirdCheckoutRequest(input)).resolves.toMatchObject({ requestId, reused: true, checkoutUrl: "https://mnbrd.com/s/refreshed-native" });
    contactBeforePrepare();
    expect(repo.written).toEqual([]);
  });
  it("refuses a changed contact on the reused binding", async () => {
    const repo = useDb([createScope(), { kind: "transaction", steps: [
      read(customers, [{ id: customerId }], { lock: true }),
      // Deliberately inconsistent repository response tests defense in depth:
      // real SQL also excludes this wrong contact through createRequestRead.
      createRequestRead([{ requestId, providerCustomerId: "999" }]),
    ] }]); checkoutSetup();
    await expect(createMoneybirdCheckoutRequest(input)).rejects.toThrow("MONEYBIRD_NATIVE_CONTACT_BINDING_CHANGED");
    contactBeforePrepare();
    expect(repo.written).toEqual([]); expect(mocks.generate).not.toHaveBeenCalled();
  });
  it("does not create a second property's checkout for a contact with another pending binding", async () => {
    const repo = useDb([createScope(), { kind: "transaction", steps: [
      read(customers, [{ id: customerId }], { lock: true }), createRequestRead(),
      otherPendingRequestRead([{ id: 12 }]),
    ] }]); checkoutSetup();
    await expect(createMoneybirdCheckoutRequest(input)).rejects.toThrow("MONEYBIRD_NATIVE_OTHER_CHECKOUT_PENDING");
    contactBeforePrepare();
    expect(repo.written).toEqual([]); expect(mocks.generate).not.toHaveBeenCalled();
  });
  it("retains the real selector and schema instead of mocking acceptance of historical contracts", () => {
    expect(vi.isMockFunction(selectNewNativeSubscription)).toBe(false);
    expect(selectNewNativeSubscription([remoteSubscription], nativeCheckoutSnapshotSchema.parse(snapshot), contactId, now)?.id).toBe(remoteSubscriptionId);
    expect(selectNewNativeSubscription([{ ...remoteSubscription, id: "899" }], snapshot, contactId, now)).toBeNull();
  });
});
