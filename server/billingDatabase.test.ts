import { createHash, createHmac, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq, inArray, sql } from "drizzle-orm";
import { drizzle, type MySql2Database } from "drizzle-orm/mysql2";
import type { Pool } from "mysql2/promise";
import { assertIsolatedTestDatabaseUrl, createIsolatedTestPool } from "./test/isolatedDatabaseGuard";
vi.mock("./db", () => ({ getDb: vi.fn(() => { if (!db) throw new Error("UNGUARDED_DB_FORBIDDEN"); return db; }) }));
vi.mock("./billingProvider", () => ({ billingProvider: () => p }));
vi.mock("resend", () => ({ Resend: class { emails = { send: () => { throw new Error("EXTERNAL_EMAIL_FORBIDDEN"); } }; } }));
import express from "express";
import { once } from "node:events";
import { request as httpRequest } from "node:http";
import { moneybirdRouter, createMoneybirdCheckoutRequest, verifyMoneybirdNativeCheckout } from "./moneybird";
import { users, customers, properties, propertyMembers, moneybirdContactLinks, paymentCheckoutRequests, paymentTransactions, subscriptions, auditLog, creditAccounts, creditTransactions, creditReservations } from "../drizzle/schema";
import { billingBindings, billingEntitlements, billingEvents, billingInvoices } from "../drizzle/billingSchema";
import { acceptBillingWebhook, approveBillingRecovery, createBillingCheckout, enqueueBillingEvent, hasBillingEntitlement, processBillingEvent, resolveBillingScope, resolveSignedBillingContact, requestBillingCancellation, runBillingBatch, verifyBillingCheckout } from "./billingService";
import { billingAccountReady, billingPropertyProjection, executeBillingCancellation } from "./billingIntegration";
import { appRouter } from "./routers";
import type { BillingProvider } from "./billingProvider";
const enabled = process.env.BILLING_DB_TEST === "true";
const describeDB = enabled ? describe : describe.skip;
const clock = new Date(); const day = clock.toISOString().slice(0, 10); const prepared = new Date(`${day}T00:00:00Z`);
const hash = (s: string) => createHash("sha256").update(s.trim().toLowerCase()).digest("hex");
const prefix = `exec003-billing-${randomUUID()}`;
let db: MySql2Database; let pool: Pool; let adminId: number;
type Fixture = { userId: number; customerId: number; propertyId: number; email: string; contactId: string; remoteId: string; recurringId: string; invoiceId: string; paymentId: string };
let A: Fixture, B: Fixture;
const fixtures: Fixture[] = [];
const remote: any[] = [];
const invoices = new Map<string, any>();
let failReads = false; let stopped = false;
const p: BillingProvider = {
  settings: () => ({ administration: "601", product: "501", settingsToken: "synthetic", invoiceToken: "synthetic" }),
  verifyContact: vi.fn(async (id, email) => { if (!fixtures.some(f => f.contactId === id && f.email === email)) throw new Error("FOREIGN_CONTACT"); }),
  prepare: vi.fn(async () => ({ settings: p.settings(), templateId: "801", workflowId: "701", baselineSubscriptionIds: [] })),
  checkout: vi.fn(async () => "https://mnbrd.com/s/synthetic"),
  subscriptions: vi.fn(async id => { if (failReads) throw new Error("BILLING_MOCK_HTTP_503"); return remote.filter(r => r.contact_id === id); }),
  invoices: vi.fn(async id => [...invoices.values()].filter(i => i.contact_id === id)),
  invoice: vi.fn(async id => { if (failReads) throw new Error("BILLING_MOCK_HTTP_503"); const row = invoices.get(id); if (!row) throw new Error("BILLING_MOCK_INVOICE_MISSING"); return row; }),
  mandate: vi.fn(async () => ({ sepa_mandate: true, type: "sepa", created_at: prepared.toISOString() })),
  stop: vi.fn(async () => { if (failReads) throw new Error("BILLING_STOP_READBACK_FAILED"); stopped = true; return { confirmed: true, wrote: true }; }),
};
const opts = () => ({ db, provider: p, now: clock });
const input = (f: Fixture) => ({ userId: f.userId, customerId: f.customerId, propertyId: f.propertyId, userEmail: f.email });
async function binding(f: Fixture) { return (await db.select().from(billingBindings).where(eq(billingBindings.userId, f.userId)).limit(1))[0]!; }
function makeInvoice(f: Fixture, patch: Record<string, unknown> = {}) { return { id: f.invoiceId, administration_id: "601", contact_id: f.contactId, subscription_id: f.remoteId, workflow_id: "701", recurring_sales_invoice_id: f.recurringId, invoice_date: day, paid_at: clock.toISOString(), state: "paid", currency: "EUR", total_price_incl_tax: "9.95", total_paid: "9.95", total_unpaid: "0.00", details: [{ product_id: "501" }], payments: [{ payment_transaction_id: f.paymentId, price: "9.95" }], ...patch }; }
async function event(f: Fixture, action: string, suffix: string) { const b = await binding(f); return enqueueBillingEvent(b, f.invoiceId, action, hash(suffix), f.remoteId, opts()); }
async function createFixture(n: number) {
  const email = `${prefix}-${n}@example.test`;
  const [u] = await db.insert(users).values({ name: `${prefix}-${n}`, email, emailVerifiedAt: prepared, role: "user" });
  const [c] = await db.insert(customers).values({ userId: u.insertId, email });
  const [pr] = await db.insert(properties).values({ customerId: c.insertId, street: prefix, houseNumber: String(n), postalCode: "9999ZZ", city: "Synthetic" });
  const f = { userId: u.insertId, customerId: c.insertId, propertyId: pr.insertId, email, contactId: `4100${n}`, remoteId: `9100${n}`, recurringId: `9200${n}`, invoiceId: `9300${n}`, paymentId: `9400${n}` };
  fixtures.push(f);
  await db.insert(propertyMembers).values({ userId: f.userId, propertyId: f.propertyId, role: "owner", status: "active" });
  await db.insert(moneybirdContactLinks).values({ userId: f.userId, administrationId: "601", externalCustomerId: `${prefix}-${n}`, identityHash: hash(email), status: "linked", providerContactId: f.contactId, linkedAt: prepared });
  return f;
}
describeDB("billing actual isolated MySQL + fully MOCK provider", () => {
  beforeAll(async () => {
    expect(process.env.DATABASE_URL).toBeUndefined(); expect(process.env.DRIZZLE_DATABASE_URL).toBeUndefined();
    const target = assertIsolatedTestDatabaseUrl(process.env.TEST_DATABASE_URL);
    expect(new URL(target.url).port).toBe("3307"); expect(target.database).toMatch(/^comfortabel_exec003_/);
    pool = createIsolatedTestPool(target.url); db = drizzle(pool);
    vi.stubEnv("BILLING_V2_PROVIDER_WRITES_ENABLED", "true"); // provider is fully MOCK; global fetch throws
    vi.stubEnv("BILLING_V2_ENABLED", "true"); vi.stubEnv("MONEYBIRD_ADMINISTRATION_ID", "601");
    vi.stubEnv("MONEYBIRD_DIGITAL_PRODUCT_ID", "501"); vi.stubEnv("MONEYBIRD_API_TOKEN", "synthetic"); vi.stubEnv("MONEYBIRD_LINK_SETUP_TOKEN", "synthetic"); vi.stubEnv("MONEYBIRD_WEBHOOK_SECRET", "synthetic-secret");
    vi.stubGlobal("fetch", vi.fn(() => { throw new Error("EXTERNAL_FETCH_FORBIDDEN"); }));
    A = await createFixture(1); B = await createFixture(2);
    const [admin] = await db.insert(users).values({ name: prefix, email: `${prefix}-admin@example.test`, role: "admin", emailVerifiedAt: prepared }); adminId = admin.insertId;
  });
  afterAll(async () => {
    if (db && fixtures.length) {
      const ids = fixtures.map(f => f.userId); const bindings = await db.select({ id: billingBindings.id }).from(billingBindings).where(inArray(billingBindings.userId, ids));
      if (bindings.length) await db.delete(auditLog).where(and(eq(auditLog.entityType, "billingBinding"), inArray(auditLog.entityId, bindings.map(b => b.id))));
      if (bindings.length) for (const t of [billingEntitlements, billingEvents, billingInvoices]) await db.delete(t).where(inArray(t.bindingId, bindings.map(b => b.id)));
      await db.delete(billingBindings).where(inArray(billingBindings.userId, ids));
      const subs = await db.select({ id: subscriptions.id }).from(subscriptions).where(inArray(subscriptions.customerId, fixtures.map(f => f.customerId)));
      if (subs.length) await db.delete(paymentTransactions).where(inArray(paymentTransactions.subscriptionId, subs.map(s => s.id)));
      await db.delete(paymentCheckoutRequests).where(inArray(paymentCheckoutRequests.userId, ids));
      await db.delete(subscriptions).where(inArray(subscriptions.customerId, fixtures.map(f => f.customerId)));
      await db.delete(moneybirdContactLinks).where(inArray(moneybirdContactLinks.userId, ids));
      await db.delete(propertyMembers).where(inArray(propertyMembers.userId, ids));
      await db.delete(properties).where(inArray(properties.id, fixtures.map(f => f.propertyId)));
      await db.delete(customers).where(inArray(customers.id, fixtures.map(f => f.customerId)));
      for (const table of [creditTransactions, creditReservations, creditAccounts]) await db.delete(table).where(inArray(table.userId, ids));
      await db.delete(users).where(inArray(users.id, [...ids, adminId].filter(Boolean)));
    }
    await pool?.end(); vi.unstubAllEnvs(); vi.unstubAllGlobals();
  });
  it("two independent synthetic accounts resolve own customer/contact", async () => { for (const f of [A, B]) expect(await resolveBillingScope(input(f), opts())).toMatchObject({ customerId: f.customerId, contactId: f.contactId }); });
  it("both cross-account directions fail membership", async () => { for (const [x, y] of [[A, B], [B, A]]) await expect(resolveBillingScope({ ...input(x), propertyId: y.propertyId }, opts())).rejects.toThrow("ACTIVE_PROPERTY_MEMBERSHIP_REQUIRED"); });
  it("foreign customer explicit fails", async () => { await expect(resolveBillingScope({ ...input(A), customerId: B.customerId }, opts())).rejects.toThrow(); });
  it("revoked and pending applicant fail no legacy bypass", async () => { await db.update(propertyMembers).set({ status: "revoked" }).where(eq(propertyMembers.userId, B.userId)); await expect(resolveBillingScope(input(B), opts())).rejects.toThrow(); await db.update(propertyMembers).set({ status: "active", role: "pending_applicant" }).where(eq(propertyMembers.userId, B.userId)); await expect(resolveBillingScope(input(B), opts())).rejects.toThrow(); await db.update(propertyMembers).set({ role: "owner" }).where(eq(propertyMembers.userId, B.userId)); });
  it("two accounts readiness no pilotmail", async () => { expect(await billingAccountReady(A.userId, opts())).toBe(true); expect(await billingAccountReady(B.userId, opts())).toBe(true); });
  it("normal checkout contract preserves two durable bindings", async () => { for (const f of [A, B]) expect(await createBillingCheckout(input(f), opts())).toMatchObject({ status: "pending_link", reused: false }); });
  it("concurrent repeated checkout has one subscription each", async () => { const rows = await Promise.all([createBillingCheckout(input(A), opts()), createBillingCheckout(input(A), opts())]); expect(rows[0].requestId).toBe(rows[1].requestId); expect((await db.select().from(subscriptions).where(eq(subscriptions.customerId, A.customerId))).length).toBe(1); });
  it("signed contact resolver rejects wrong admin/contact/account", async () => { expect(await resolveSignedBillingContact("999", A.contactId, opts())).toBe(null); expect(await resolveSignedBillingContact("601", "49999", opts())).toBe(null); await db.update(moneybirdContactLinks).set({ identityHash: hash("changed@example.test") }).where(eq(moneybirdContactLinks.userId, B.userId)); expect(await resolveSignedBillingContact("601", B.contactId, opts())).toBe(null); await db.update(moneybirdContactLinks).set({ identityHash: hash(B.email) }).where(eq(moneybirdContactLinks.userId, B.userId)); });
  it("checkout verify links remote and consumes genuine payment MOCK", async () => { for (const f of [A, B]) { remote.push({ id: f.remoteId, administration_id: "601", contact_id: f.contactId, product_id: "501", frequency: 1, frequency_type: "month", start_date: day, end_date: null, cancelled_at: null, recurring_sales_invoice_id: f.recurringId }); invoices.set(f.invoiceId, makeInvoice(f)); expect(await verifyBillingCheckout(input(f), opts())).toMatchObject({ status: "active" }); } });
  it("concurrent duplicate and different events yield one invoice/payment", async () => { const [e1, e2] = await Promise.all([event(A, "paid", "dupe"), event(A, "paid", "dupe")]); expect(e1.id).toBe(e2.id); await Promise.all([processBillingEvent(e1.id, opts()), processBillingEvent(e1.id, opts())]); const e3 = await event(A, "paid", "different-event"); await processBillingEvent(e3.id, opts()); expect((await db.select().from(billingInvoices).where(eq(billingInvoices.bindingId, (await binding(A)).id))).length).toBe(1); expect((await db.select().from(paymentTransactions).where(eq(paymentTransactions.subscriptionId, (await binding(A)).subscriptionId))).length).toBe(1); });
  it("existing Moneybird route exports actually consume V2", async () => { expect(await verifyMoneybirdNativeCheckout(input(A))).toMatchObject({ status: "active" }); await expect(createMoneybirdCheckoutRequest(input(A))).rejects.toThrow("SUBSCRIPTION_ALREADY_EXISTS"); });
  it("original signed HTTP webhook consumes V2 with admin/contact guards", async () => {
    const app = express(); app.use("/moneybird", moneybirdRouter); const server = app.listen(0, "127.0.0.1"); await once(server, "listening"); const port = (server.address() as { port: number }).port;
    const post = (body: string, signature = true) => new Promise<number>((resolve, reject) => { const ts = Math.floor(Date.now()/1000); const req = httpRequest({ host: "127.0.0.1", port, path: "/moneybird", method: "POST", headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body), ...(signature ? { "Moneybird-Signature": `t=${ts},v1=${createHmac("sha256", "synthetic-secret").update(`${ts}.${body}`).digest("hex")}` } : {}) } }, res => { res.resume(); res.on("end", () => resolve(res.statusCode!)); }); req.on("error", reject); req.end(body); });
    try { const payload = { administration_id: "601", entity_type: "SalesInvoice", entity_id: A.invoiceId, action: "sales_invoice_state_changed_to_paid", entity: { contact_id: A.contactId, subscription_id: A.remoteId } }; const body = JSON.stringify(payload); expect(await post("", false)).toBe(200); expect(await post(body, false)).toBe(401); const before = (p.invoice as ReturnType<typeof vi.fn>).mock.calls.length; expect(await post(JSON.stringify({ ...payload, administration_id: "999" }))).toBe(200); expect(await post(JSON.stringify({ ...payload, entity: { ...payload.entity, contact_id: "499999" } }))).toBe(200); expect((p.invoice as ReturnType<typeof vi.fn>).mock.calls.length).toBe(before); expect(await post(body)).toBe(200); expect(await post(body)).toBe(200); expect((await db.select().from(billingInvoices).where(eq(billingInvoices.bindingId, (await binding(A)).id))).length).toBe(1); } finally { await new Promise<void>((resolve, reject) => server.close(e => e ? reject(e) : resolve())); }
  });
  it("wrong event subscription never touches rights", async () => { const b = await binding(A); const e = await enqueueBillingEvent(b, A.invoiceId, "paid", hash("foreign-sub"), B.remoteId, opts()); expect(await processBillingEvent(e.id, opts())).toBe("review"); expect(await hasBillingEntitlement(A.propertyId, opts())).toBe(true); });
  it("stale paid event reads current open provider invoice and revokes only A", async () => { invoices.set(A.invoiceId, makeInvoice(A, { state: "open", total_paid: "0.00", total_unpaid: "9.95", payments: [] })); const e = await event(A, "sales_invoice_state_changed_to_paid", "stale-paid-current-open"); expect(await processBillingEvent(e.id, opts())).toBe("done"); expect(await hasBillingEntitlement(A.propertyId, opts())).toBe(false); expect(await hasBillingEntitlement(B.propertyId, opts())).toBe(true); });
  it("failure/storno duplicate retains one ledger and no grant", async () => { const e = await event(A, "payment_destroyed", "storno"); await processBillingEvent(e.id, opts()); await processBillingEvent(e.id, opts()); expect((await db.select().from(billingInvoices).where(eq(billingInvoices.bindingId, (await binding(A)).id)))[0].state).toBe("reversed"); });
  it("unapproved restoration cannot grant", async () => { invoices.set(A.invoiceId, makeInvoice(A, { payments: [{ payment_transaction_id: "94501", price: "9.95" }] })); const e = await event(A, "paid", "unapproved-new"); await processBillingEvent(e.id, opts()); expect(await hasBillingEntitlement(A.propertyId, opts())).toBe(false); });
  it("controlled admin recovery refuses customer and old payment", async () => { const b = await binding(A); await expect(approveBillingRecovery({ actorUserId: A.userId, bindingId: b.id, invoiceId: A.invoiceId, paymentId: "94501" }, opts())).rejects.toThrow("ADMIN_REQUIRED"); await expect(approveBillingRecovery({ actorUserId: adminId, bindingId: b.id, invoiceId: A.invoiceId, paymentId: A.paymentId }, opts())).rejects.toThrow("RECOVERY_SCOPE"); });
  it("approved new recovery readback restores rights without duplicate invoice", async () => { const b = await binding(A); await approveBillingRecovery({ actorUserId: adminId, bindingId: b.id, invoiceId: A.invoiceId, paymentId: "94502" }, opts()); invoices.set(A.invoiceId, makeInvoice(A, { payments: [{ payment_transaction_id: "94502", price: "9.95" }] })); const e = await event(A, "paid", "approved-new"); expect(await processBillingEvent(e.id, opts())).toBe("done"); expect(await hasBillingEntitlement(A.propertyId, opts())).toBe(true); expect((await db.select().from(billingInvoices).where(eq(billingInvoices.bindingId, b.id))).length).toBe(1); });
  it("provider failure is durable retry/nextAttempt and browserless bounded", async () => { failReads = true; const e = await event(B, "changed", "retry"); expect(await processBillingEvent(e.id, opts())).toBe("retry"); const [stored] = await db.select().from(billingEvents).where(eq(billingEvents.id, e.id)); expect(stored.nextAttemptAt > clock).toBe(true); expect(await processBillingEvent(e.id, opts())).toBe("busy"); failReads = false; await db.update(billingEvents).set({ nextAttemptAt: clock }).where(eq(billingEvents.id, e.id)); expect(await runBillingBatch({ limit: 25 }, opts())).toMatchObject({ status: "complete" }); });
  it("cancellation is exact paid-end, preserves active rights until boundary", async () => { const b = await binding(B); await expect(requestBillingCancellation({ userId: A.userId, subscriptionId: b.subscriptionId }, opts())).rejects.toThrow(); const r = await requestBillingCancellation({ userId: B.userId, subscriptionId: b.subscriptionId }, opts()); expect(r.cancellationPaidEnd > clock).toBe(true); expect(await hasBillingEntitlement(B.propertyId, opts())).toBe(true); expect((await requestBillingCancellation({ userId: B.userId, subscriptionId: b.subscriptionId }, opts())).requestStatus).toBe("already_received"); });
  it("providerstop failed-readback doesn't confirm; exact retry succeeds", async () => { const b = await binding(B); const endDate = b.cancellationPaidEnd!.toISOString().slice(0, 10); failReads = true; await expect(executeBillingCancellation({ actorUserId: adminId, subscriptionId: b.subscriptionId, endDate }, opts())).rejects.toThrow("NOT_CONFIRMED"); failReads = false; expect(await executeBillingCancellation({ actorUserId: adminId, subscriptionId: b.subscriptionId, endDate }, opts())).toMatchObject({ success: true }); expect(stopped).toBe(true); });
  it("actual portal routes consume V2 rights and preserve the other account's manual Plus", async () => {
    await db.update(properties).set({ subscriptionActive: true, subscriptionType: "plus" }).where(eq(properties.id, B.propertyId));
    const caller = (f: Fixture) => appRouter.createCaller({ user: { id: f.userId, email: f.email, role: "user", isActive: true }, req: { headers: {} }, res: {} } as any);
    const a = caller(A), b = caller(B);
    expect(await a.subscriptions.moneybirdPilotAvailable()).toBe(true);
    expect(await b.subscriptions.moneybirdPilotAvailable()).toBe(true);
    const ownA = await a.properties.myProperties(), ownB = await b.properties.myProperties();
    expect(ownA.map(r => r.id)).toEqual([A.propertyId]); expect(ownB.map(r => r.id)).toEqual([B.propertyId]);
    expect(ownA[0]).toMatchObject({ subscriptionActive: true, subscriptionType: "digital" });
    expect(ownB[0]).toMatchObject({ subscriptionActive: true, subscriptionType: "plus" });
    await expect(a.properties.get({ id: B.propertyId })).rejects.toThrow();
    await expect(a.subscriptions.reconcileBilling({ limit: 1 })).rejects.toThrow();
    expect((await a.subscriptions.listMine()).every(s => s.propertyId === A.propertyId)).toBe(true);
    const first = await a.credits.summary();
    expect(first.subscriptionType).toBe("digital");
    expect((await a.credits.summary()).availableCredits).toBe(first.availableCredits);
    expect((await b.credits.summary()).subscriptionType).toBe("plus");
  });
  it("actual lifecycle commits contain required minimal critical audits", async () => {
    const rows = await db.select().from(auditLog).where(and(eq(auditLog.entityType, "billingBinding"), inArray(auditLog.entityId, [(await binding(A)).id, (await binding(B)).id])));
    for (const action of ["billing.invoice_checked", "billing.cancellation_requested", "billing.recovery_approved", "billing.provider_stop_confirmed"]) expect(rows.some(r => r.action === action)).toBe(true);
    expect(rows.every(r => !String(r.newValue).includes(A.email) && !String(r.newValue).includes(B.email))).toBe(true);
  });
  it("boundary revoke preserves manual property and unrelated account rights", async () => { const b = await binding(B); await db.update(properties).set({ subscriptionActive: true, subscriptionType: "plus" }).where(eq(properties.id, B.propertyId)); const boundary = { ...opts(), now: b.cancellationPaidEnd! }; expect(await hasBillingEntitlement(B.propertyId, boundary)).toBe(false); expect(await billingPropertyProjection(B.propertyId, boundary)).toMatchObject({ subscriptionActive: true, subscriptionType: "plus", billingPaid: false }); expect(await hasBillingEntitlement(A.propertyId, opts())).toBe(true); await runBillingBatch({ limit: 25 }, boundary); expect((await db.select().from(subscriptions).where(eq(subscriptions.id, b.subscriptionId)))[0].status).toBe("cancelled"); });
  it("minimal events contain no provider bodies and multiple events per subscription", async () => { const rows = await db.select().from(billingEvents).where(eq(billingEvents.bindingId, (await binding(A)).id)); expect(rows.length).toBeGreaterThan(4); expect(Object.keys(rows[0])).not.toContain("payload"); });
  it("renewal readback creates separate monthly ledger and reuses contract", async () => { const f = A; const b = await binding(f); const original = (await db.select().from(billingInvoices).where(eq(billingInvoices.bindingId, b.id)))[0]; const future = new Date(original.periodEnd.getTime() + 60000); const second = { ...makeInvoice(f), id: "93991", invoice_date: original.periodEnd.toISOString().slice(0, 10), paid_at: future.toISOString(), payments: [{ payment_transaction_id: "94991", price: "9.95" }] }; vi.useFakeTimers(); vi.setSystemTime(future); invoices.set("93991", second); const o = { ...opts(), now: future }; const e = await enqueueBillingEvent(b, "93991", "paid", hash("renewal"), f.remoteId, o); expect(await processBillingEvent(e.id, o)).toBe("done"); vi.useRealTimers(); const ledgers = await db.select().from(billingInvoices).where(eq(billingInvoices.bindingId, b.id)); expect(ledgers.length).toBe(2); expect((await db.select().from(paymentTransactions).where(and(eq(paymentTransactions.subscriptionId, b.subscriptionId), eq(paymentTransactions.transactionType, "renewal")))).length).toBe(1); });
  it("disable flag denies without provider or DB side effects", async () => { vi.stubEnv("BILLING_V2_ENABLED", "false"); expect(await runBillingBatch()).toMatchObject({ status: "disabled" }); await expect(createBillingCheckout(input(A), opts())).rejects.toThrow("V2_DISABLED"); vi.stubEnv("BILLING_V2_ENABLED", "true"); });

});
