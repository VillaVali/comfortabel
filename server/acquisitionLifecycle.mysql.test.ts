import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import { createIsolatedTestPool } from "./test/isolatedDatabaseGuard";
import { projectAcquisitionMilestones } from "./acquisitionLifecycle";
import { acquisitionEvents } from "../drizzle/acquisitionSchema";
import { quickActivateRequests } from "../drizzle/quickActivateSchema";
import { billingBindings, billingEntitlements, billingInvoices } from "../drizzle/billingSchema";
import { customers, properties, subscriptions, users } from "../drizzle/schema";
import { REGISTRATION_PRIVACY_VERSION, REGISTRATION_TERMS_VERSION } from "../shared/registrationContract";

// Actual MySQL only after explicit opt-in. The shared guard forbids runtime
// database URLs and accepts only the synthetic loopback TEST_DATABASE_URL.
// No migrations, provider adapters, runtime getDb(), resets or real fixtures.
const suite = process.env.QUICK_ACTIVATE_DB_TEST === "true" ? describe : describe.skip;
suite("Quick Activate acquisition attribution: actual isolated MySQL", () => {
  let pool: ReturnType<typeof createIsolatedTestPool> | undefined;
  let db: ReturnType<typeof drizzle>;
  const prefix = `attr-${randomUUID().slice(0, 8)}`;
  const ownUsers: number[] = [], ownCustomers: number[] = [], ownProperties: number[] = [];
  const ownSubscriptions: number[] = [], ownBindings: number[] = [], ownInvoices: number[] = [];
  const ownEntitlements: number[] = [], ownRequests: number[] = [], ownFunnels: string[] = [];
  const previewBefore = process.env.ACQUISITION_PREVIEW;
  // Whole-second values match request TIMESTAMP precision; no sleeps/fake clock.
  const base = Math.floor(Date.now() / 1000) * 1000;
  const at = (secondsFromNow: number) => new Date(base + secondsFromNow * 1000);

  beforeAll(() => {
    pool = createIsolatedTestPool();
    db = drizzle(pool);
    process.env.ACQUISITION_PREVIEW = "true";
  });
  afterAll(async () => {
    try {
      if (!pool) return;
      // Every delete is bounded to IDs/UUIDs inserted by this suite's pool.
      // Delete children first; never truncate or disable foreign-key checks.
      if (ownFunnels.length) await db.delete(acquisitionEvents).where(inArray(acquisitionEvents.funnelId, ownFunnels));
      if (ownEntitlements.length) await db.delete(billingEntitlements).where(inArray(billingEntitlements.id, ownEntitlements));
      if (ownInvoices.length) await db.delete(billingInvoices).where(inArray(billingInvoices.id, ownInvoices));
      if (ownBindings.length) await db.delete(billingBindings).where(inArray(billingBindings.id, ownBindings));
      if (ownSubscriptions.length) await db.delete(subscriptions).where(inArray(subscriptions.id, ownSubscriptions));
      if (ownRequests.length) await db.delete(quickActivateRequests).where(inArray(quickActivateRequests.id, ownRequests));
      if (ownProperties.length) await db.delete(properties).where(inArray(properties.id, ownProperties));
      if (ownCustomers.length) await db.delete(customers).where(inArray(customers.id, ownCustomers));
      if (ownUsers.length) await db.delete(users).where(inArray(users.id, ownUsers));
    } finally {
      if (previewBefore === undefined) delete process.env.ACQUISITION_PREVIEW;
      else process.env.ACQUISITION_PREVIEW = previewBefore;
      await pool?.end();
    }
  });

  async function resident() {
    const email = `${prefix}-${randomUUID()}@synthetisch.invalid`;
    const [u] = await db.insert(users).values({ name: "Synthetic attribution resident", email, role: "user", isActive: true });
    const userId = Number(u.insertId); ownUsers.push(userId);
    const [c] = await db.insert(customers).values({ userId, email, firstName: "Synthetic", lastName: "Attribution" });
    const customerId = Number(c.insertId); ownCustomers.push(customerId);
    const normalizedAddressKey = `${prefix}-${randomUUID()}`;
    const [p] = await db.insert(properties).values({ customerId, street: "Synthetische Teststraat", houseNumber: "1",
      postalCode: "9999 ZZ", city: "Teststad", normalizedAddressKey, createdByUserId: userId, subscriptionType: "free" });
    const propertyId = Number(p.insertId); ownProperties.push(propertyId);
    return { userId, customerId, propertyId, email, normalizedAddressKey };
  }
  type Resident = Awaited<ReturnType<typeof resident>>;

  async function request(r: Resident, createdAt: Date, confirmedAt: Date, analyticsConsent = true) {
    const requestKey = randomUUID(), funnelId = randomUUID(); ownFunnels.push(funnelId);
    const [q] = await db.insert(quickActivateRequests).values({ requestKey, payloadHash: randomUUID().replaceAll("-", ""),
      tokenHash: randomUUID().replaceAll("-", ""), email: r.email, firstName: "Synthetic", lastName: "Attribution",
      addressJson: JSON.stringify({ street: "Synthetische Teststraat", houseNumber: "1", postalCode: "9999 ZZ", city: "Teststad" }),
      normalizedAddressKey: r.normalizedAddressKey, privacyVersion: REGISTRATION_PRIVACY_VERSION, termsVersion: REGISTRATION_TERMS_VERSION,
      termsAcceptedAt: createdAt, analyticsConsent, campaignId: "instagram", funnelId, pageSlug: "free-passport",
      mode: "self_service", status: "confirmed", deliveryStatus: "sent", sentAt: createdAt,
      expiresAt: at(86400), confirmedAt, userId: r.userId, propertyId: r.propertyId, createdAt, updatedAt: confirmedAt });
    const id = Number(q.insertId); ownRequests.push(id);
    return { id, funnelId };
  }

  async function binding(r: Resident, preparedAt: Date) {
    const contactId = `syn-${randomUUID().slice(0, 20)}`;
    const [s] = await db.insert(subscriptions).values({ customerId: r.customerId, propertyId: r.propertyId, planCode: "digital",
      status: "active", currency: "EUR", amountMinor: 995, vatRateBps: 2100, vatAmountMinor: 173, provider: "synthetic-test",
      providerCustomerId: contactId, createdAt: preparedAt, updatedAt: preparedAt });
    const subscriptionId = Number(s.insertId); ownSubscriptions.push(subscriptionId);
    // billingBindings has no createdAt: preparedAt is the immutable timestamp
    // set on first creation by billingService, not renewed with invoice periods.
    const [b] = await db.insert(billingBindings).values({ requestId: `${prefix}-${randomUUID()}`, userId: r.userId,
      customerId: r.customerId, propertyId: r.propertyId, subscriptionId, administrationId: "synthetic-admin", contactId,
      productId: "synthetic-product", templateId: "synthetic-template", workflowId: "synthetic-workflow",
      baselineSubscriptionIds: [], preparedAt, nextPollAt: at(86400) });
    const id = Number(b.insertId); ownBindings.push(id);
    return id;
  }
  async function period(r: Resident, bindingId: number, startsAt: Date, endsAt: Date,
    state: "paid" | "unpaid" | "reversed" = "paid", active = true) {
    const invoiceId = `syn-${randomUUID().slice(0, 20)}`;
    const [i] = await db.insert(billingInvoices).values({ bindingId, administrationId: "synthetic-admin", invoiceId,
      periodStart: startsAt, periodEnd: endsAt, state, everPaid: state === "paid", checkedAt: at(-60) });
    ownInvoices.push(Number(i.insertId));
    const [e] = await db.insert(billingEntitlements).values({ bindingId, invoiceId, propertyId: r.propertyId, startsAt, endsAt, active });
    ownEntitlements.push(Number(e.insertId));
  }
  const project = (r: Resident, completenessScore = 100, userRole = "user") => projectAcquisitionMilestones(db,
    { userId: r.userId, userRole, propertyId: r.propertyId, completenessScore });
  const events = (funnelId: string) => db.select().from(acquisitionEvents).where(eq(acquisitionEvents.funnelId, funnelId));
  const conversions = (r: Resident) => db.select({ id: acquisitionEvents.id, funnelId: acquisitionEvents.funnelId }).from(acquisitionEvents)
    .innerJoin(quickActivateRequests, eq(quickActivateRequests.funnelId, acquisitionEvents.funnelId))
    .where(and(eq(acquisitionEvents.event, "subscription_started"), eq(quickActivateRequests.userId, r.userId),
      eq(quickActivateRequests.propertyId, r.propertyId)));
  const billingSnapshot = async (bindingId: number) => ({
    bindings: await db.select().from(billingBindings).where(eq(billingBindings.id, bindingId)),
    invoices: await db.select().from(billingInvoices).where(eq(billingInvoices.bindingId, bindingId)),
    entitlements: await db.select().from(billingEntitlements).where(eq(billingEntitlements.bindingId, bindingId)),
  });

  it("two confirmed funnels and one paid period count only the latest, including repeated and parallel calls", async () => {
    const r = await resident();
    const older = await request(r, at(-7200), at(-7000));
    const latest = await request(r, at(-6000), at(-5800));
    const b = await binding(r, at(-5900));
    await period(r, b, at(-5700), at(86400));
    const before = await billingSnapshot(b);
    await project(r, 99);
    expect((await events(latest.funnelId)).map(e => e.event).sort()).toEqual(["passport_started", "subscription_started"]);
    await project(r);
    await project(r);
    await Promise.all(Array.from({ length: 8 }, () => project(r)));
    expect(await events(older.funnelId)).toEqual([]);
    expect((await events(latest.funnelId)).map(e => e.event).sort()).toEqual(["passport_completed", "passport_started", "subscription_started"]);
    expect(await conversions(r)).toEqual([{ id: expect.any(Number), funnelId: latest.funnelId }]);
    expect(await billingSnapshot(b)).toEqual(before);
  });

  it("an existing paid binding older than the request plus an active paid renewal counts no conversion", async () => {
    const r = await resident();
    const b = await binding(r, at(-20000));
    await period(r, b, at(-19000), at(-8000), "paid", false);
    const q = await request(r, at(-7000), at(-6500));
    await period(r, b, at(-6000), at(86400));
    const before = await billingSnapshot(b);
    await project(r);
    await Promise.all(Array.from({ length: 8 }, () => project(r)));
    expect(await conversions(r)).toEqual([]);
    expect((await events(q.funnelId)).map(e => e.event).sort()).toEqual(["passport_completed", "passport_started"]);
    expect(await billingSnapshot(b)).toEqual(before);
  });

  it("a new request after the first attribution never counts a second conversion, even with a new eligible binding", async () => {
    const r = await resident();
    const first = await request(r, at(-12000), at(-11500));
    const original = await binding(r, at(-11800));
    await period(r, original, at(-11000), at(86400));
    await project(r);
    expect(await conversions(r)).toEqual([{ id: expect.any(Number), funnelId: first.funnelId }]);
    const later = await request(r, at(-7000), at(-6500));
    // The same contract's renewal alone must not attribute to the later funnel.
    await period(r, original, at(-6000), at(172800));
    await project(r);
    expect(await conversions(r)).toHaveLength(1);
    // Exercise the historical event join independently of the creation guard:
    // this second synthetic binding WOULD otherwise be newly eligible.
    const newer = await binding(r, at(-6800));
    await period(r, newer, at(-5900), at(86400));
    await Promise.all(Array.from({ length: 8 }, () => project(r)));
    await project(r);
    expect(await conversions(r)).toEqual([{ id: expect.any(Number), funnelId: first.funnelId }]);
    expect((await events(later.funnelId)).map(e => e.event).sort()).toEqual(["passport_completed", "passport_started"]);
  });

  it("binding creation equal to request creation qualifies and tied confirmations use the newest request ID", async () => {
    const r = await resident();
    const older = await request(r, at(-7200), at(-6500));
    const latest = await request(r, at(-7000), at(-6500));
    const b = await binding(r, at(-7000));
    await period(r, b, at(-6000), at(86400));
    await Promise.all(Array.from({ length: 8 }, () => project(r)));
    expect(await events(older.funnelId)).toEqual([]);
    expect(await conversions(r)).toEqual([{ id: expect.any(Number), funnelId: latest.funnelId }]);
  });

  it.each([
    { label: "starts exactly at confirmation", start: -6500, end: 86400, state: "paid" as const, active: true },
    { label: "future paid period", start: 3600, end: 86400, state: "paid" as const, active: true },
    { label: "expired paid period", start: -6000, end: -60, state: "paid" as const, active: true },
    { label: "unpaid invoice", start: -6000, end: 86400, state: "unpaid" as const, active: true },
    { label: "reversed invoice", start: -6000, end: 86400, state: "reversed" as const, active: true },
    { label: "inactive entitlement", start: -6000, end: 86400, state: "paid" as const, active: false },
  ])("$label is not paid conversion evidence but preserves usage and completion", async ({ start, end, state, active }) => {
    const r = await resident(), q = await request(r, at(-7000), at(-6500));
    const b = await binding(r, at(-6800));
    await period(r, b, at(start), at(end), state, active);
    await project(r);
    expect(await conversions(r)).toEqual([]);
    expect((await events(q.funnelId)).map(e => e.event).sort()).toEqual(["passport_completed", "passport_started"]);
  });

  it("staff use and consent-off requests do not project resident milestones", async () => {
    const r = await resident(), q = await request(r, at(-7000), at(-6500));
    const b = await binding(r, at(-6800));
    await period(r, b, at(-6000), at(86400));
    await project(r, 100, "admin");
    expect(await events(q.funnelId)).toEqual([]);
    await db.update(quickActivateRequests).set({ analyticsConsent: false }).where(eq(quickActivateRequests.id, q.id));
    await project(r);
    expect(await events(q.funnelId)).toEqual([]);
  });
});
