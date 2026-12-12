import { createHash, randomUUID } from "node:crypto";
import { and, eq, gt, inArray, isNull, lte, ne, or } from "drizzle-orm";
import type { MySql2Database } from "drizzle-orm/mysql2";
import { customers, moneybirdContactLinks, paymentCheckoutRequests, paymentTransactions, properties, propertyMembers, subscriptions, users } from "../drizzle/schema";
import { billingBindings, billingEntitlements, billingEvents, billingInvoices } from "../drizzle/billingSchema";
import { getDb } from "./db";
import { getLinkedMoneybirdContact } from "./moneybirdContacts";
import { nativeCheckoutSnapshotSchema, selectNewNativeSubscription } from "./moneybirdHosted";
import { writeCriticalAudit } from "./lib/audit";
import { billingProvider, type BillingProvider } from "./billingProvider";
import { billingV2Enabled, billingProviderWritesEnabled, decideInvoice, entitlementValid, retryAt, type BillingScope } from "./billingPolicy";

type Db = MySql2Database;
type Binding = typeof billingBindings.$inferSelect;
type Event = typeof billingEvents.$inferSelect;
export type BillingOptions = { db?: Db; provider?: BillingProvider; now?: Date };
const hash = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
const enabled = () => { if (!billingV2Enabled()) throw new Error("BILLING_V2_DISABLED"); };
const database = async (o: BillingOptions) => { const db = o.db ?? await getDb(); if (!db) throw new Error("Database unavailable"); return db; };
const providerOf = (o: BillingOptions) => o.provider ?? billingProvider();
const nowOf = (o: BillingOptions) => o.now ?? new Date();
const codeOf = (error: unknown) => error instanceof Error && /^[A-Z][A-Z0-9_]{1,79}$/.test(error.message) ? error.message : "BILLING_READBACK_OR_COMMIT_FAILED";

/** Exact active account -> own customer -> own active membership -> unique verified contact. No staff/legacy bypass. */
export async function resolveBillingScope(input: { userId: number; propertyId: number; customerId?: number }, o: BillingOptions = {}) {
  enabled();
  const db = await database(o);
  const rows = await db.select({ customerId: customers.id, email: users.email }).from(customers)
    .innerJoin(users, and(eq(users.id, input.userId), eq(users.id, customers.userId), eq(users.isActive, true), eq(users.role, "user")))
    .innerJoin(properties, eq(properties.id, input.propertyId))
    .innerJoin(propertyMembers, and(eq(propertyMembers.propertyId, input.propertyId), eq(propertyMembers.userId, input.userId), eq(propertyMembers.status, "active"), ne(propertyMembers.role, "pending_applicant")))
    .where(and(eq(customers.userId, input.userId), eq(customers.isActive, true), eq(properties.isActive, true),
      or(isNull(properties.customerId), eq(properties.customerId, customers.id)), input.customerId === undefined ? undefined : eq(customers.id, input.customerId))).limit(2);
  if (!rows.length) throw new Error("ACTIVE_PROPERTY_MEMBERSHIP_REQUIRED");
  if (rows.length !== 1) throw new Error("MONEYBIRD_BILLING_CUSTOMER_AMBIGUOUS");
  const contactId = await getLinkedMoneybirdContact(input.userId, db);
  if (!contactId) throw new Error("BILLING_VERIFIED_CONTACT_REQUIRED");
  return { userId: input.userId, propertyId: input.propertyId, customerId: rows[0].customerId, email: rows[0].email, contactId };
}

export async function createBillingCheckout(input: { userId: number; propertyId: number; customerId: number; userEmail?: string | null }, o: BillingOptions = {}) {
  enabled();
  if (!billingProviderWritesEnabled()) throw new Error("BILLING_PROVIDER_WRITES_DISABLED");
  const db = await database(o); const p = providerOf(o);
  const s = await resolveBillingScope(input, { ...o, db });
  await p.verifyContact(s.contactId, s.email);
  // A contact/product has exactly one native contract. The existing immutable binding is reused, never replaced.
  const [previous] = await db.select().from(billingBindings).where(and(eq(billingBindings.administrationId, p.settings().administration), eq(billingBindings.contactId, s.contactId), eq(billingBindings.productId, p.settings().product))).limit(1);
  if (previous && (previous.userId !== s.userId || previous.customerId !== s.customerId || previous.propertyId !== s.propertyId)) throw new Error("MONEYBIRD_NATIVE_OTHER_CHECKOUT_PENDING");
  if (previous?.providerSubscriptionId) throw new Error("MONEYBIRD_NATIVE_SUBSCRIPTION_ALREADY_EXISTS");
  const context = await p.prepare(s.contactId);
  const binding = await db.transaction(async tx => {
    await tx.select({ id: customers.id }).from(customers).where(eq(customers.id, s.customerId)).limit(1).for("update");
    await resolveBillingScope(input, { ...o, db: tx as unknown as Db });
    const [existing] = await tx.select().from(billingBindings).where(and(eq(billingBindings.administrationId, context.settings.administration), eq(billingBindings.contactId, s.contactId), eq(billingBindings.productId, context.settings.product))).limit(1).for("update");
    if (existing) {
      if (existing.userId !== s.userId || existing.customerId !== s.customerId || existing.propertyId !== s.propertyId) throw new Error("MONEYBIRD_NATIVE_OTHER_CHECKOUT_PENDING");
      if (existing.providerSubscriptionId) throw new Error("MONEYBIRD_NATIVE_SUBSCRIPTION_ALREADY_EXISTS");
      return { ...existing, reused: true };
    }
    const legacy = await tx.select({ id: subscriptions.id }).from(subscriptions).where(and(eq(subscriptions.provider, "moneybird"), eq(subscriptions.providerCustomerId, s.contactId), inArray(subscriptions.status, ["pending", "active", "past_due"]))).limit(1);
    if (legacy.length) throw new Error("BILLING_EXISTING_LEGACY_CONTRACT_REQUIRES_REVIEW");
    const [inserted] = await tx.insert(subscriptions).values({ customerId: s.customerId, propertyId: s.propertyId, planCode: "digital", status: "pending", currency: "EUR", amountMinor: 995, vatRateBps: 2100, vatAmountMinor: 173, provider: "moneybird", providerCustomerId: s.contactId });
    const requestId = `mbreq_${randomUUID()}`;
    await tx.insert(paymentCheckoutRequests).values({ requestId, userId: s.userId, customerId: s.customerId, propertyId: s.propertyId, provider: "moneybird", providerCustomerId: s.contactId, status: "pending_link" });
    await tx.insert(billingBindings).values({ requestId, userId: s.userId, customerId: s.customerId, propertyId: s.propertyId, subscriptionId: inserted.insertId, administrationId: context.settings.administration, contactId: s.contactId, productId: context.settings.product, templateId: context.templateId, workflowId: context.workflowId, baselineSubscriptionIds: context.baselineSubscriptionIds, preparedAt: nowOf(o), nextPollAt: nowOf(o) });
    const [created] = await tx.select().from(billingBindings).where(eq(billingBindings.requestId, requestId)).limit(1);
    return { ...created!, reused: false };
  });
  const checkoutUrl = await p.checkout({ ...context, templateId: binding.templateId, workflowId: binding.workflowId }, s.contactId);
  return { requestId: binding.requestId, provider: "moneybird" as const, status: "pending_link" as const, checkoutUrl, reused: binding.reused };
}

/** Signed webhook contact resolution happens before durable enqueue or provider HTTP. */
export async function resolveSignedBillingContact(administrationId: string, contactId: string, o: BillingOptions = {}) {
  enabled(); const db = await database(o);
  const matches = await db.select({ binding: billingBindings }).from(billingBindings)
    .innerJoin(moneybirdContactLinks, and(eq(moneybirdContactLinks.userId, billingBindings.userId), eq(moneybirdContactLinks.administrationId, administrationId), eq(moneybirdContactLinks.providerContactId, contactId), eq(moneybirdContactLinks.status, "linked")))
    .where(and(eq(billingBindings.administrationId, administrationId), eq(billingBindings.contactId, contactId))).limit(2);
  if (matches.length !== 1) return null;
  const b = matches[0].binding;
  try { const scope = await resolveBillingScope(b, { ...o, db }); return scope.contactId === contactId ? b : null; } catch { return null; }
}

export async function enqueueBillingEvent(binding: Binding, invoiceId: string, action: string, payloadHash: string, providerSubscriptionId: string | null, o: BillingOptions = {}) {
  enabled(); const db = await database(o);
  const eventKey = hash(`${binding.administrationId}:${binding.id}:${invoiceId}:${action}:${providerSubscriptionId}:${payloadHash}`);
  await db.insert(billingEvents).values({ bindingId: binding.id, invoiceId, action, payloadHash, eventKey, providerSubscriptionId, nextAttemptAt: nowOf(o) }).onDuplicateKeyUpdate({ set: { eventKey } });
  const [event] = await db.select().from(billingEvents).where(eq(billingEvents.eventKey, eventKey)).limit(1);
  if (!event) throw new Error("BILLING_EVENT_STORAGE_FAILED");
  return event;
}

async function discover(binding: Binding, p: BillingProvider, db: Db) {
  const s = await resolveBillingScope(binding, { db });
  if (s.contactId !== binding.contactId) throw new Error("BILLING_CONTACT_BINDING_CHANGED");
  await p.verifyContact(binding.contactId, s.email);
  const context = await p.prepare(binding.contactId, true);
  if (context.settings.administration !== binding.administrationId || context.settings.product !== binding.productId || context.workflowId !== binding.workflowId || context.templateId !== binding.templateId) throw new Error("BILLING_TEMPLATE_CHANGED");
  const candidates = await p.subscriptions(binding.contactId);
  if (binding.providerSubscriptionId) {
    const remote = candidates.find(r => r.id === binding.providerSubscriptionId);
    if (!remote || remote.administration_id !== binding.administrationId || remote.contact_id !== binding.contactId || remote.product_id !== binding.productId || remote.frequency !== 1 || remote.frequency_type !== "month" || remote.start_date !== binding.contractStart || remote.recurring_sales_invoice_id !== binding.recurringId) throw new Error("BILLING_CONTRACT_READBACK_INVALID");
    return remote;
  }
  let baseline: unknown = binding.baselineSubscriptionIds;
  // MariaDB JSON aliases may return text through mysql2. Decode only the array; never default to empty.
  for (let i = 0; i < 2 && typeof baseline === "string"; i++) baseline = JSON.parse(baseline);
  return selectNewNativeSubscription(candidates, nativeCheckoutSnapshotSchema.parse({ ...binding, baselineSubscriptionIds: baseline, preparedAt: binding.preparedAt.toISOString() }), binding.contactId);
}
const scopeOf = (b: Binding): BillingScope => {
  if (!b.providerSubscriptionId || !b.contractStart) throw new Error("BILLING_CONTRACT_PENDING");
  return { ...b, providerSubscriptionId: b.providerSubscriptionId, contractStart: b.contractStart };
};
const bindingLease = (b: Binding, token: string, now: Date) => and(eq(billingBindings.id, b.id), eq(billingBindings.leaseToken, token), gt(billingBindings.leaseExpiresAt, now));

async function syncSubscription(tx: any, b: Binding, now: Date) {
  const rights: (typeof billingEntitlements.$inferSelect)[] = await tx.select().from(billingEntitlements).where(eq(billingEntitlements.bindingId, b.id));
  const valid = rights.filter(r => entitlementValid(r, now));
  const paid: (typeof billingInvoices.$inferSelect)[] = await tx.select().from(billingInvoices).where(and(eq(billingInvoices.bindingId, b.id), eq(billingInvoices.state, "paid")));
  paid.sort((a, z) => z.periodEnd.getTime() - a.periodEnd.getTime());
  const cancelled = !!b.cancellationPaidEnd && now >= b.cancellationPaidEnd;
  await tx.update(subscriptions).set({ status: cancelled ? "cancelled" : valid.length ? "active" : paid.length ? "past_due" : "pending", currentPeriodStart: paid[0]?.periodStart ?? null, currentPeriodEnd: paid[0]?.periodEnd ?? null, renewalAt: cancelled ? null : paid[0]?.periodEnd ?? null, ...(cancelled ? { cancelledAt: now } : {}) }).where(eq(subscriptions.id, b.subscriptionId));
  // Deliberately no properties.subscriptionActive rewrite: the parent consumes hasBillingEntitlement OR existing/manual grants.
}

export async function processBillingEvent(eventId: number, o: BillingOptions = {}) : Promise<"disabled" | "busy" | "done" | "retry" | "review"> {
  if (!billingV2Enabled()) return "disabled";
  const db = await database(o), p = providerOf(o), now = nowOf(o), token = randomUUID();
  const claim = await db.transaction(async tx => {
    const [e] = await tx.select().from(billingEvents).where(eq(billingEvents.id, eventId)).limit(1).for("update");
    if (!e || e.status === "done" || e.status === "review") return null;
    if (e.nextAttemptAt > now || e.leaseExpiresAt && e.leaseExpiresAt > now) return null;
    const [b] = await tx.select().from(billingBindings).where(eq(billingBindings.id, e.bindingId)).limit(1).for("update");
    if (!b || b.leaseExpiresAt && b.leaseExpiresAt > now) return null;
    await tx.update(billingEvents).set({ status: "processing", attempt: e.attempt + 1, leaseToken: token, leaseExpiresAt: new Date(now.getTime() + 120000) }).where(eq(billingEvents.id, e.id));
    await tx.update(billingBindings).set({ leaseToken: token, leaseExpiresAt: new Date(now.getTime() + 120000) }).where(eq(billingBindings.id, b.id));
    return { e: { ...e, attempt: e.attempt + 1 }, b };
  });
  if (!claim) return "busy";
  try {
    const remote = await discover(claim.b, p, db);
    if (!remote) throw new Error("BILLING_CONTRACT_PENDING");
    if (claim.e.providerSubscriptionId && claim.e.providerSubscriptionId !== remote.id) throw new Error("BILLING_EVENT_SUBSCRIPTION_MISMATCH");
    const bound = { ...claim.b, providerSubscriptionId: remote.id, recurringId: remote.recurring_sales_invoice_id, contractStart: remote.start_date };
    const raw = await p.invoice(claim.e.invoiceId);
    const mandate = await p.mandate(bound.contactId);
    return await db.transaction(async tx => {
      const [e] = await tx.select().from(billingEvents).where(eq(billingEvents.id, eventId)).limit(1).for("update");
      const [current] = await tx.select().from(billingBindings).where(bindingLease(bound, token, nowOf(o))).limit(1).for("update");
      if (!e || e.leaseToken !== token || e.status !== "processing" || !current) return "busy" as const;
      const own = await resolveBillingScope(current, { ...o, db: tx as unknown as Db });
      if (own.contactId !== current.contactId || current.providerSubscriptionId && current.providerSubscriptionId !== remote.id) throw new Error("BILLING_CONTACT_BINDING_CHANGED");
      const b = { ...bound, cancellationPaidEnd: current.cancellationPaidEnd };
      const [old] = await tx.select().from(billingInvoices).where(and(eq(billingInvoices.administrationId, b.administrationId), eq(billingInvoices.invoiceId, e.invoiceId))).limit(1).for("update");
      if (old && old.bindingId !== b.id) throw new Error("BILLING_FOREIGN_INVOICE");
      const d = decideInvoice(raw, e.invoiceId, scopeOf(b), mandate, old);
      const values = { bindingId: b.id, administrationId: b.administrationId, invoiceId: d.invoiceId, paymentId: d.state === "paid" ? d.paymentId : old?.paymentId ?? null, periodStart: d.start, periodEnd: d.end, state: d.state, everPaid: old?.everPaid || d.state === "paid", sepaMandate: d.sepaMandate, mandateType: d.mandateType, mandateCreatedAt: d.mandateCreatedAt, checkedAt: nowOf(o) };
      if (old) await tx.update(billingInvoices).set(values).where(eq(billingInvoices.id, old.id)); else await tx.insert(billingInvoices).values(values);
      if (d.state === "paid" && d.paymentId) {
        const key = `moneybird:v2:${b.administrationId}:${d.invoiceId}:${d.paymentId}`;
        await tx.insert(paymentTransactions).values({ subscriptionId: b.subscriptionId, customerId: b.customerId, provider: "moneybird", providerPaymentId: d.paymentId, idempotencyKey: key, transactionType: d.initial ? "initial" : "renewal", status: "paid", currency: "EUR", amountMinor: 995, mandateId: null }).onDuplicateKeyUpdate({ set: { idempotencyKey: key } });
        const [payment] = await tx.select().from(paymentTransactions).where(and(eq(paymentTransactions.provider, "moneybird"), eq(paymentTransactions.providerPaymentId, d.paymentId))).limit(1);
        if (!payment || payment.idempotencyKey !== key || payment.subscriptionId !== b.subscriptionId || payment.customerId !== b.customerId) throw new Error("BILLING_FOREIGN_PAYMENT");
      }
      if (old?.state === "paid" && d.state !== "paid" && old.paymentId) await tx.update(paymentTransactions).set({ status: "charged_back", failureCode: "PROVIDER_PAID_EVIDENCE_REVERSED" }).where(and(eq(paymentTransactions.provider, "moneybird"), eq(paymentTransactions.providerPaymentId, old.paymentId), eq(paymentTransactions.subscriptionId, b.subscriptionId)));
      await tx.insert(billingEntitlements).values({ bindingId: b.id, invoiceId: d.invoiceId, propertyId: b.propertyId, startsAt: d.start, endsAt: d.end, active: d.state === "paid" }).onDuplicateKeyUpdate({ set: { active: d.state === "paid", startsAt: d.start, endsAt: d.end } });
      await tx.update(billingBindings).set({ providerSubscriptionId: remote.id, recurringId: remote.recurring_sales_invoice_id, contractStart: remote.start_date, leaseToken: null, leaseExpiresAt: null, pollAttempt: 0 }).where(eq(billingBindings.id, b.id));
      await tx.update(subscriptions).set({ providerSubscriptionId: remote.id }).where(eq(subscriptions.id, b.subscriptionId));
      await tx.update(paymentCheckoutRequests).set({ providerSubscriptionId: remote.id, status: d.state === "paid" ? "consumed" : "linked", linkedAt: nowOf(o), ...(d.state === "paid" ? { consumedAt: nowOf(o) } : {}) }).where(eq(paymentCheckoutRequests.requestId, b.requestId));
      await syncSubscription(tx, b, nowOf(o));
      await tx.update(billingEvents).set({ status: "done", lastError: null, leaseToken: null, leaseExpiresAt: null }).where(eq(billingEvents.id, e.id));
      await writeCriticalAudit(tx, { action: "billing.invoice_checked", entityType: "billingBinding", entityId: b.id, newValue: { eventId: e.id, state: d.state, periodStart: d.start, periodEnd: d.end } });
      return "done" as const;
    });
  } catch (error) {
    const review = claim.e.attempt >= 8 || ["BILLING_EVENT_SUBSCRIPTION_MISMATCH", "BILLING_FOREIGN_INVOICE", "BILLING_FOREIGN_PAYMENT"].includes(codeOf(error));
    await db.transaction(async tx => {
      await tx.update(billingEvents).set({ status: review ? "review" : "retry", lastError: codeOf(error), nextAttemptAt: retryAt(claim.e.attempt, nowOf(o)), leaseToken: null, leaseExpiresAt: null }).where(and(eq(billingEvents.id, eventId), eq(billingEvents.leaseToken, token)));
      await tx.update(billingBindings).set({ leaseToken: null, leaseExpiresAt: null }).where(and(eq(billingBindings.id, claim.b.id), eq(billingBindings.leaseToken, token)));
    });
    return review ? "review" : "retry";
  }
}

export async function acceptBillingWebhook(event: { administration_id: string; entity_id: string; action: string; entity: { contact_id: string; subscription_id?: string | null } }, raw: Buffer, o: BillingOptions = {}) {
  const binding = await resolveSignedBillingContact(event.administration_id, event.entity.contact_id, o);
  if (!binding) return false;
  const e = await enqueueBillingEvent(binding, event.entity_id, event.action, hash(raw), event.entity.subscription_id ?? null, o);
  await processBillingEvent(e.id, o);
  return true;
}

export async function hasBillingEntitlement(propertyId: number, o: BillingOptions = {}) {
  if (!billingV2Enabled()) return false;
  const db = await database(o), now = nowOf(o);
  const rows = await db.select().from(billingEntitlements).where(and(eq(billingEntitlements.propertyId, propertyId), eq(billingEntitlements.active, true), lte(billingEntitlements.startsAt, now), gt(billingEntitlements.endsAt, now))).limit(1);
  return !!rows.length;
}

export async function requestBillingCancellation(input: { userId: number; subscriptionId: number; reason?: string }, o: BillingOptions = {}) {
  enabled(); const db = await database(o);
  return db.transaction(async tx => {
    const [b] = await tx.select().from(billingBindings).where(and(eq(billingBindings.subscriptionId, input.subscriptionId), eq(billingBindings.userId, input.userId))).limit(1).for("update");
    if (!b) throw new Error("BILLING_SUBSCRIPTION_NOT_FOUND");
    await resolveBillingScope(b, { ...o, db: tx as unknown as Db });
    if (b.cancellationPaidEnd) return { success: true, cancellationPaidEnd: b.cancellationPaidEnd, requestStatus: "already_received" as const, providerActionRequired: !b.providerStopped };
    const paid = await tx.select().from(billingInvoices).where(and(eq(billingInvoices.bindingId, b.id), eq(billingInvoices.state, "paid")));
    const ends = paid.map(r => r.periodEnd).sort((a, z) => z.getTime() - a.getTime());
    if (!ends[0] || ends[0] <= nowOf(o)) throw new Error("BILLING_PAID_PERIOD_REQUIRED");
    await tx.update(billingBindings).set({ cancellationPaidEnd: ends[0], nextPollAt: nowOf(o) }).where(eq(billingBindings.id, b.id));
    await tx.update(subscriptions).set({ cancelAt: ends[0], cancellationReason: input.reason ?? "customer_request" }).where(eq(subscriptions.id, b.subscriptionId));
    await writeCriticalAudit(tx, { actorUserId: input.userId, action: "billing.cancellation_requested", entityType: "billingBinding", entityId: b.id, newValue: { subscriptionId: b.subscriptionId, paidEnd: ends[0], providerActionRequired: true } });
    return { success: true, cancellationPaidEnd: ends[0], requestStatus: "received" as const, providerActionRequired: true };
  });
}

/** Admin approves one NEW provider payment identifier after reversal. This never itself grants rights. */
export async function approveBillingRecovery(input: { actorUserId: number; bindingId: number; invoiceId: string; paymentId: string }, o: BillingOptions = {}) {
  enabled(); if (!/^\d{1,30}$/.test(input.paymentId)) throw new Error("BILLING_PAYMENT_ID_INVALID");
  const db = await database(o);
  await db.transaction(async tx => {
    const [admin] = await tx.select({ id: users.id }).from(users).where(and(eq(users.id, input.actorUserId), eq(users.role, "admin"), eq(users.isActive, true))).limit(1);
    if (!admin) throw new Error("BILLING_ADMIN_REQUIRED");
    const [b] = await tx.select().from(billingBindings).where(eq(billingBindings.id, input.bindingId)).limit(1).for("update");
    if (!b || b.cancellationPaidEnd) throw new Error("BILLING_RECOVERY_SCOPE_INVALID");
    const [i] = await tx.select().from(billingInvoices).where(and(eq(billingInvoices.bindingId, b.id), eq(billingInvoices.invoiceId, input.invoiceId))).limit(1).for("update");
    if (!i || i.state !== "reversed" || i.paymentId === input.paymentId) throw new Error("BILLING_RECOVERY_SCOPE_INVALID");
    await tx.update(billingInvoices).set({ recoveryPaymentId: input.paymentId, recoveryApprovedBy: input.actorUserId }).where(eq(billingInvoices.id, i.id));
    await tx.update(billingBindings).set({ nextPollAt: nowOf(o) }).where(eq(billingBindings.id, b.id));
    await writeCriticalAudit(tx, { actorUserId: input.actorUserId, action: "billing.recovery_approved", entityType: "billingBinding", entityId: b.id, newValue: { invoiceId: i.id, rightsGranted: false } });
  });
}

export async function verifyBillingCheckout(input: { userId: number; propertyId: number; customerId: number; userEmail?: string | null }, o: BillingOptions = {}) {
  await resolveBillingScope(input, o); const db = await database(o);
  const [b] = await db.select().from(billingBindings).where(and(eq(billingBindings.userId, input.userId), eq(billingBindings.customerId, input.customerId), eq(billingBindings.propertyId, input.propertyId))).limit(1);
  const result = (status: "active" | "not_started" | "pending_contract" | "pending_payment" | "pending_mandate") => ({ status, propertyId: input.propertyId });
  if (!b) return result("not_started");
  await pollBinding(b.id, o);
  const events = await db.select().from(billingEvents).where(and(eq(billingEvents.bindingId, b.id), inArray(billingEvents.status, ["pending", "retry"]), lte(billingEvents.nextAttemptAt, nowOf(o)))).limit(25);
  for (const e of events) await processBillingEvent(e.id, o);
  const rights = await db.select().from(billingEntitlements).where(eq(billingEntitlements.bindingId, b.id));
  if (rights.some(r => entitlementValid(r, nowOf(o)))) return result("active");
  const [updated] = await db.select().from(billingBindings).where(eq(billingBindings.id, b.id)).limit(1);
  return result(updated?.providerSubscriptionId ? "pending_payment" : "pending_contract");
}

/** No timer, scheduler, registration or service. One finite bounded call with cross-instance leases. */
export async function pollBinding(bindingId: number, o: BillingOptions = {}) {
  enabled();
  const db = await database(o), p = providerOf(o), now = nowOf(o), token = randomUUID();
  const b = await db.transaction(async tx => {
    const [row] = await tx.select().from(billingBindings).where(eq(billingBindings.id, bindingId)).limit(1).for("update");
    if (!row || row.nextPollAt > now || row.leaseExpiresAt && row.leaseExpiresAt > now) return null;
    await tx.update(billingBindings).set({ leaseToken: token, leaseExpiresAt: new Date(now.getTime() + 120000) }).where(eq(billingBindings.id, row.id));
    return row;
  });
  if (!b) return "busy";
  try {
    const remote = await discover(b, p, db);
    if (!remote) throw new Error("BILLING_CONTRACT_PENDING");
    const bound = { ...b, providerSubscriptionId: remote.id, recurringId: remote.recurring_sales_invoice_id, contractStart: remote.start_date };
    const invoices = await p.invoices(b.contactId, remote.recurring_sales_invoice_id);
    if (invoices.length > 25) throw new Error("BILLING_BATCH_INVOICE_LIMIT_REQUIRES_REVIEW");
    // Existing documented subscription readback proves stop. No guessed recurring-invoice endpoint.
    let stopped = b.providerStopped;
    if (b.cancellationPaidEnd && !stopped) stopped = (await p.stop(b.contactId, remote.id, b.cancellationPaidEnd)).confirmed;
    await db.transaction(async tx => {
      const [current] = await tx.select().from(billingBindings).where(bindingLease(b, token, nowOf(o))).limit(1).for("update");
      if (!current) throw new Error("BILLING_LEASE_LOST");
      await resolveBillingScope(b, { ...o, db: tx as unknown as Db });
      await tx.update(billingBindings).set({ providerSubscriptionId: remote.id, recurringId: remote.recurring_sales_invoice_id, contractStart: remote.start_date, providerStopped: stopped, nextPollAt: new Date(nowOf(o).getTime() + 60000), pollAttempt: 0, leaseToken: null, leaseExpiresAt: null }).where(eq(billingBindings.id, b.id));
      await tx.update(subscriptions).set({ providerSubscriptionId: remote.id }).where(eq(subscriptions.id, b.subscriptionId));
      await tx.update(paymentCheckoutRequests).set({ providerSubscriptionId: remote.id, linkedAt: nowOf(o) }).where(eq(paymentCheckoutRequests.requestId, b.requestId));
      await syncSubscription(tx, { ...bound, cancellationPaidEnd: current.cancellationPaidEnd }, nowOf(o));
      for (const raw of invoices) {
        if (!raw || typeof raw !== "object") continue;
        const v = raw as Record<string, unknown>;
        if (typeof v.id !== "string" || !/^\d{1,30}$/.test(v.id) || v.subscription_id !== remote.id) continue;
        await enqueueBillingEvent(bound, v.id, "provider_readback", hash(JSON.stringify(raw) + nowOf(o).toISOString().slice(0, 16)), remote.id, { ...o, db: tx as unknown as Db });
      }
      if (stopped && !current.providerStopped) await writeCriticalAudit(tx, { action: "billing.provider_stop_confirmed", entityType: "billingBinding", entityId: b.id, newValue: { paidEnd: current.cancellationPaidEnd, readbackConfirmed: true } });
    });
    return "done";
  } catch (error) {
    await db.update(billingBindings).set({ nextPollAt: retryAt(b.pollAttempt + 1, nowOf(o)), pollAttempt: b.pollAttempt + 1, leaseToken: null, leaseExpiresAt: null }).where(and(eq(billingBindings.id, b.id), eq(billingBindings.leaseToken, token)));
    return "retry";
  }
}

export async function runBillingBatch(input: { limit?: number } = {}, o: BillingOptions = {}) {
  if (!billingV2Enabled()) return { status: "disabled", polled: 0, processed: 0, retry: 0, busy: 0, review: 0 };
  const limit = input.limit ?? 10;
  if (!Number.isInteger(limit) || limit < 1 || limit > 25) throw new Error("BILLING_BATCH_LIMIT_INVALID");
  const db = await database(o); const result = { status: "complete", polled: 0, processed: 0, retry: 0, busy: 0, review: 0 };
  const bindings = await db.select().from(billingBindings).where(lte(billingBindings.nextPollAt, nowOf(o))).orderBy(billingBindings.nextPollAt, billingBindings.id).limit(limit);
  for (const b of bindings) { const state = await pollBinding(b.id, o); result.polled++; if (state === "retry") result.retry++; }
  const events = await db.select().from(billingEvents).where(and(inArray(billingEvents.status, ["pending", "retry", "processing"]), lte(billingEvents.nextAttemptAt, nowOf(o)), or(isNull(billingEvents.leaseExpiresAt), lte(billingEvents.leaseExpiresAt, nowOf(o))))).orderBy(billingEvents.nextAttemptAt, billingEvents.id).limit(limit);
  for (const e of events) { const state = await processBillingEvent(e.id, o); if (state === "done") result.processed++; else if (state === "retry") result.retry++; else if (state === "review") result.review++; else result.busy++; }
  // Boundary selection is independent of nextPollAt/provider backoff. Already-cancelled rows cannot starve the next batch.
  const boundaries = await db.select({ binding: billingBindings }).from(billingBindings).innerJoin(subscriptions, eq(subscriptions.id, billingBindings.subscriptionId)).where(and(lte(billingBindings.cancellationPaidEnd, nowOf(o)), ne(subscriptions.status, "cancelled"))).orderBy(billingBindings.cancellationPaidEnd, billingBindings.id).limit(limit);
  const localBindings = [...bindings, ...boundaries.map(r => r.binding)];
  for (const b of localBindings) await db.transaction(async tx => { const [current] = await tx.select().from(billingBindings).where(eq(billingBindings.id, b.id)).limit(1).for("update"); if (current) await syncSubscription(tx, current, nowOf(o)); });
  return result;
}
