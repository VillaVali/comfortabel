import { createHash } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, inArray, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import type mysql from "mysql2/promise";
import {
  auditLog, consents, customers, emailVerificationTokens, founding100Leads,
  invitations, moneybirdContactLinks, properties, subscriptions, userProfile, users,
} from "../drizzle/schema";
import { REGISTRATION_PRIVACY_VERSION, REGISTRATION_TERMS_VERSION } from "../shared/registrationContract";
import { activateInvitation } from "./invitationActivation";
import { getLinkedMoneybirdContact, processMoneybirdContact, queueMoneybirdContact } from "./moneybirdContacts";
import { exportMyPrivacyData } from "./privacy";
import { createIsolatedTestPool } from "./test/isolatedDatabaseGuard";

// No dotenv, default DB connection or live provider calls. The existing guard is
// intentionally stricter than a DATABASE_URL fallback: it requires an explicit
// TEST_DATABASE_URL, no inherited production DSN, NODE_ENV=test, TEST_ISOLATED=true,
// exactly 127.0.0.1 and the disposable comfortabel_ database namespace.
const TEST_URL = process.env.TEST_DATABASE_URL;
const isolated = process.env.NODE_ENV === "test" && process.env.TEST_ISOLATED === "true" && TEST_URL ? describe : describe.skip;
const ADMIN = "100000000000000001";
const TOKEN = "synthetic-contact-only-token";
const past = () => new Date(Date.now() - 120_000);
type Db = ReturnType<typeof drizzle>;
type Link = typeof moneybirdContactLinks.$inferSelect;
let pool: mysql.Pool | undefined;
let db: Db;
const fixtureEmails = new Set<string>();
const emailFor = (label: string) => `mb-contact-it-${label}@synthetic.invalid`;
const fetchMock = vi.fn<typeof fetch>();
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });
const missing = () => new Response(null, { status: 404 });
const remote = (link: Link, email: string, id = "300000000000000001", overrides: Record<string, unknown> = {}) => ({
  id, administration_id: ADMIN, customer_id: link.externalCustomerId, email, archived: false, ...overrides,
});
async function ownLink(userId: number): Promise<Link> {
  const [link] = await db.select().from(moneybirdContactLinks).where(eq(moneybirdContactLinks.userId, userId));
  expect(link).toBeDefined();
  return link;
}
async function queue(userId: number) {
  await db.transaction(tx => queueMoneybirdContact(tx, userId));
  return ownLink(userId);
}
async function due(userId: number) {
  await db.update(moneybirdContactLinks).set({ status: "retry_wait", nextAttemptAt: past(), leaseToken: null, leaseExpiresAt: null }).where(eq(moneybirdContactLinks.userId, userId));
}
async function linkAudits(linkId: number, action?: string) {
  return db.select().from(auditLog).where(and(eq(auditLog.entityType, "moneybirdContactLink"), eq(auditLog.entityId, linkId), action ? eq(auditLog.action, action) : undefined));
}

/** Only exact, suite-owned emails/IDs; never truncate, disable FKs or reset other data. */
async function cleanupEmail(email: string) {
  const existingUsers = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  const userIds = existingUsers.map(row => row.id);
  const existingCustomers = await db.select({ id: customers.id }).from(customers).where(eq(customers.email, email));
  const customerIds = existingCustomers.map(row => row.id);
  if (userIds.length) {
    const links = await db.select({ id: moneybirdContactLinks.id }).from(moneybirdContactLinks).where(inArray(moneybirdContactLinks.userId, userIds));
    if (links.length) await db.delete(auditLog).where(and(eq(auditLog.entityType, "moneybirdContactLink"), inArray(auditLog.entityId, links.map(row => row.id))));
    await db.delete(moneybirdContactLinks).where(inArray(moneybirdContactLinks.userId, userIds));
    await db.delete(auditLog).where(or(inArray(auditLog.actorUserId, userIds), and(eq(auditLog.entityType, "user"), inArray(auditLog.entityId, userIds))));
    await db.delete(emailVerificationTokens).where(inArray(emailVerificationTokens.userId, userIds));
    await db.delete(consents).where(inArray(consents.userId, userIds));
    await db.delete(userProfile).where(inArray(userProfile.userId, userIds));
  }
  if (customerIds.length) {
    await db.delete(auditLog).where(and(eq(auditLog.entityType, "customer"), inArray(auditLog.entityId, customerIds)));
    await db.delete(subscriptions).where(inArray(subscriptions.customerId, customerIds));
    await db.delete(properties).where(inArray(properties.customerId, customerIds));
    await db.delete(invitations).where(inArray(invitations.customerId, customerIds));
    await db.delete(founding100Leads).where(inArray(founding100Leads.customerId, customerIds));
    await db.delete(customers).where(inArray(customers.id, customerIds));
  }
  if (userIds.length) await db.delete(users).where(inArray(users.id, userIds));
}
async function user(label: string, overrides: Partial<typeof users.$inferInsert> = {}) {
  const email = emailFor(label);
  fixtureEmails.add(email);
  await cleanupEmail(email); // Recover only this exact old synthetic fixture.
  const inserted = await db.insert(users).values({ name: "Synthetische Testklant", email, loginMethod: "email", role: "user", isActive: true, emailVerifiedAt: new Date(), ...overrides });
  return { id: Number(inserted[0].insertId), email };
}

beforeEach(() => {
  vi.stubEnv("MONEYBIRD_CONTACT_PROVISIONING_ENABLED", "true");
  vi.stubEnv("MONEYBIRD_ADMINISTRATION_ID", ADMIN);
  vi.stubEnv("MONEYBIRD_CONTACTS_API_TOKEN", TOKEN);
  fetchMock.mockReset();
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("REAL_PROVIDER_CALL_FORBIDDEN"); }));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("Moneybird contacts fail-closed guards (no database required)", () => {
  it("disabled means zero DB access, no queue and no HTTP", async () => {
    vi.stubEnv("MONEYBIRD_CONTACT_PROVISIONING_ENABLED", "false");
    const touched = vi.fn(() => { throw new Error("DB_ACCESS_FORBIDDEN"); });
    const forbiddenDb = new Proxy({}, { get: touched }) as Db;
    await queueMoneybirdContact(forbiddenDb, 123);
    await expect(processMoneybirdContact(123, { db: forbiddenDb, fetchImpl: fetchMock })).resolves.toBe("disabled");
    expect(touched).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  }, 6_000);

  it("missing dedicated token never falls back to invoice/setup credentials or accesses DB/HTTP", async () => {
    vi.stubEnv("MONEYBIRD_CONTACTS_API_TOKEN", "");
    vi.stubEnv("MONEYBIRD_API_TOKEN", "synthetic-invoice-token-forbidden");
    vi.stubEnv("MONEYBIRD_API_KEY", "synthetic-invoice-key-forbidden");
    vi.stubEnv("MONEYBIRD_PILOT_CONTACT_SETUP_TOKEN", "synthetic-setup-token-forbidden");
    const touched = vi.fn(() => { throw new Error("DB_ACCESS_FORBIDDEN"); });
    await expect(processMoneybirdContact(123, { db: new Proxy({}, { get: touched }) as Db, fetchImpl: fetchMock })).resolves.toBe("pending");
    expect(touched).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  }, 6_000);
});

isolated("Moneybird contact provisioning — guarded loopback integration", () => {
  beforeAll(() => { pool = createIsolatedTestPool(TEST_URL!); db = drizzle(pool); }, 6_000);
  afterEach(async () => {
    // Dependants (invited account/customer) precede their fixture administrator.
    for (const email of [...fixtureEmails].reverse()) await cleanupEmail(email);
    fixtureEmails.clear();
  }, 6_000);
  afterAll(async () => { await pool?.end(); }, 6_000);

  it.each([
    ["unverified", { emailVerifiedAt: null }],
    ["inactive", { isActive: false }],
    ["admin", { role: "admin" as const }],
  ])("rejects %s accounts before queue or HTTP", async (label, overrides) => {
    const account = await user(label, overrides);
    await expect(db.transaction(tx => queueMoneybirdContact(tx, account.id))).rejects.toThrow();
    expect(await db.select().from(moneybirdContactLinks).where(eq(moneybirdContactLinks.userId, account.id))).toHaveLength(0);
    await processMoneybirdContact(account.id, { db, fetchImpl: fetchMock });
    expect(fetchMock).not.toHaveBeenCalled();
  }, 6_000);

  it("creates independent A/B references and contacts, with safe account-owned lookup", async () => {
    const a = await user("success-a"); const b = await user("success-b");
    const la = await queue(a.id); const lb = await queue(b.id);
    expect(la.externalCustomerId).toMatch(/^comf_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    expect(lb.externalCustomerId).not.toBe(la.externalCustomerId);
    expect(la.externalCustomerId).not.toContain(a.email);
    expect(la.identityHash).toBe(createHash("sha256").update(a.email).digest("hex"));
    fetchMock.mockResolvedValueOnce(missing()).mockResolvedValueOnce(json(remote(la, a.email, "300000000000000001"), 201))
      .mockResolvedValueOnce(missing()).mockResolvedValueOnce(json(remote(lb, b.email, "300000000000000002"), 201));
    expect(await processMoneybirdContact(a.id, { db, fetchImpl: fetchMock })).toBe("linked");
    expect(await processMoneybirdContact(b.id, { db, fetchImpl: fetchMock })).toBe("linked");
    expect(await getLinkedMoneybirdContact(a.id, db)).toBe("300000000000000001");
    expect(await getLinkedMoneybirdContact(b.id, db)).toBe("300000000000000002");
    expect(await getLinkedMoneybirdContact(-1, db)).toBeNull();
    const outsider = await user("success-outsider");
    expect(await getLinkedMoneybirdContact(outsider.id, db)).toBeNull();
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(2);
    expect(fetchMock.mock.calls[0][0]).toBe(`https://moneybird.com/api/v2/${ADMIN}/contacts/customer_id/${la.externalCustomerId}.json`);
    expect(fetchMock.mock.calls[1][0]).toBe(`https://moneybird.com/api/v2/${ADMIN}/contacts.json`);
    expect(fetchMock.mock.calls[1][1]?.headers).toMatchObject({ Authorization: `Bearer ${TOKEN}` });
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body)).contact).toMatchObject({ email: a.email, customer_id: la.externalCustomerId, direct_debit: false });
    const exported = await exportMyPrivacyData(db, a.id);
    expect(exported.moneybirdContacts).toHaveLength(1);
    expect(exported.moneybirdContacts[0]).toMatchObject({ externalCustomerId: la.externalCustomerId, providerContactId: "300000000000000001" });
    expect(JSON.stringify(exported.moneybirdContacts)).not.toContain(lb.externalCustomerId);
    expect(exported.moneybirdContacts[0]).not.toHaveProperty("leaseToken");
    expect(exported.moneybirdContacts[0]).not.toHaveProperty("identityHash");
  }, 6_000);

  it("duplicate queue has one immutable reference and one queued audit", async () => {
    const a = await user("duplicate"); const initial = await queue(a.id);
    await Promise.all([queue(a.id), queue(a.id)]);
    const rows = await db.select().from(moneybirdContactLinks).where(eq(moneybirdContactLinks.userId, a.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: initial.id, externalCustomerId: initial.externalCustomerId, identityHash: initial.identityHash });
    expect(await linkAudits(initial.id, "moneybird.contact.queued")).toHaveLength(1);
    expect(fetchMock).not.toHaveBeenCalled();
  }, 6_000);

  it("two simultaneous processors use one POST, one binding and one linked audit; HTTP holds no transaction lock", async () => {
    const a = await user("concurrent"); const link = await queue(a.id);
    let begin!: () => void; let release!: () => void;
    const started = new Promise<void>(resolve => { begin = resolve; });
    const released = new Promise<void>(resolve => { release = resolve; });
    fetchMock.mockImplementationOnce(async () => {
      begin(); await released; return missing();
    }).mockResolvedValueOnce(json(remote(link, a.email), 201));
    const first = processMoneybirdContact(a.id, { db, fetchImpl: fetchMock });
    await started;
    try {
      const second = await processMoneybirdContact(a.id, { db, fetchImpl: fetchMock });
      expect(second).toBe("busy");
      // This separate connection obtains FOR UPDATE while HTTP is paused.
      await db.transaction(async tx => { await tx.select().from(moneybirdContactLinks).where(eq(moneybirdContactLinks.id, link.id)).for("update"); });
    } finally { release(); }
    expect(await first).toBe("linked");
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
    expect((await ownLink(a.id)).providerContactId).toBe("300000000000000001");
    expect(await linkAudits(link.id, "moneybird.contact.linked")).toHaveLength(1);
  }, 6_000);

  it("GET provider failure leaves a queued retry and an active account, then recovers", async () => {
    const a = await user("get-failure"); const link = await queue(a.id);
    fetchMock.mockResolvedValueOnce(json({ error: "synthetic outage" }, 503));
    expect(await processMoneybirdContact(a.id, { db, fetchImpl: fetchMock })).toBe("pending");
    expect(await ownLink(a.id)).toMatchObject({ status: "retry_wait", providerContactId: null, createAttemptedAt: null });
    expect((await db.select().from(users).where(eq(users.id, a.id)))[0].isActive).toBe(true);
    expect(fetchMock.mock.calls.every(([, init]) => init?.method === "GET")).toBe(true);
    await due(a.id);
    fetchMock.mockResolvedValueOnce(json(remote(link, a.email)));
    expect(await processMoneybirdContact(a.id, { db, fetchImpl: fetchMock })).toBe("linked");
  }, 6_000);

  it("POST accepted remotely but network result lost recovers by GET, never a second POST", async () => {
    const a = await user("post-lost"); const link = await queue(a.id);
    let accepted: ReturnType<typeof remote> | undefined;
    fetchMock.mockImplementation(async (_url, init) => {
      if (init?.method === "POST") { accepted = remote(link, a.email); throw new TypeError("synthetic connection reset after remote commit"); }
      return accepted ? json(accepted) : missing();
    });
    await processMoneybirdContact(a.id, { db, fetchImpl: fetchMock });
    const uncertain = await ownLink(a.id);
    expect(uncertain.createAttemptedAt).toBeInstanceOf(Date);
    expect(uncertain.status).toBe("retry_wait");
    // Only move the scheduler's time gate; never repair status or marker in test.
    await db.update(moneybirdContactLinks).set({ nextAttemptAt: past() }).where(eq(moneybirdContactLinks.id, link.id));
    expect(await processMoneybirdContact(a.id, { db, fetchImpl: fetchMock })).toBe("linked");
    expect(await getLinkedMoneybirdContact(a.id, db)).toBe(accepted!.id);
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
  }, 6_000);

  it("ambiguous POST followed by GET 404 preserves its marker and never sends a second POST", async () => {
    const a = await user("post-ambiguous"); const link = await queue(a.id);
    fetchMock.mockResolvedValueOnce(missing()).mockRejectedValueOnce(new TypeError("synthetic unknown POST result"));
    await processMoneybirdContact(a.id, { db, fetchImpl: fetchMock });
    expect((await ownLink(a.id)).createAttemptedAt).toBeInstanceOf(Date);
    await db.update(moneybirdContactLinks).set({ nextAttemptAt: past() }).where(eq(moneybirdContactLinks.id, link.id));
    fetchMock.mockResolvedValue(missing());
    await processMoneybirdContact(a.id, { db, fetchImpl: fetchMock });
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "GET")).toHaveLength(2);
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
    expect(await ownLink(a.id)).toMatchObject({ providerContactId: null, createAttemptedAt: expect.any(Date) });
  }, 6_000);

  it("stale lease after restart retains the POST marker and recovers the original contact by reference", async () => {
    const a = await user("stale-lease"); const link = await queue(a.id);
    await db.update(moneybirdContactLinks).set({ status: "processing", leaseToken: "00000000-0000-4000-8000-000000000001", leaseExpiresAt: past(), createAttemptedAt: past(), attemptCount: 1 }).where(eq(moneybirdContactLinks.id, link.id));
    fetchMock.mockResolvedValueOnce(json(remote(link, a.email)));
    expect(await processMoneybirdContact(a.id, { db, fetchImpl: fetchMock })).toBe("linked");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1]?.method).toBe("GET");
    expect(await ownLink(a.id)).toMatchObject({ status: "linked", attemptCount: 2, leaseToken: null, leaseExpiresAt: null, createAttemptedAt: expect.any(Date) });
  }, 6_000);

  it.each([
    ["wrong-admin", { administration_id: "200000000000000002" }],
    ["wrong-email", { email: "another.synthetic@synthetic.invalid" }],
    ["wrong-reference", { customer_id: "comf_another-account-reference" }],
    ["archived", { archived: true }],
  ])("does not link a %s provider contact", async (label, overrides) => {
    const a = await user(label); const link = await queue(a.id);
    fetchMock.mockResolvedValueOnce(json(remote(link, a.email, undefined, overrides)));
    expect(await processMoneybirdContact(a.id, { db, fetchImpl: fetchMock })).toBe("review_required");
    expect((await ownLink(a.id)).providerContactId).toBeNull();
    expect(await getLinkedMoneybirdContact(a.id, db)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1]?.method).toBe("GET");
  }, 6_000);

  it("cannot attach a provider contact already bound to account B", async () => {
    const a = await user("bound-a"); const b = await user("bound-b");
    const la = await queue(a.id); const lb = await queue(b.id);
    const contactId = "300000000000000099";
    await db.update(moneybirdContactLinks).set({ status: "linked", providerContactId: contactId, linkedAt: new Date() }).where(eq(moneybirdContactLinks.id, lb.id));
    fetchMock.mockResolvedValueOnce(json(remote(la, a.email, contactId)));
    expect(await processMoneybirdContact(a.id, { db, fetchImpl: fetchMock })).toBe("review_required");
    expect(await getLinkedMoneybirdContact(a.id, db)).toBeNull();
    expect(await getLinkedMoneybirdContact(b.id, db)).toBe(contactId);
    // The database constraint independently enforces the same ownership rule.
    await expect(db.update(moneybirdContactLinks).set({ providerContactId: contactId }).where(eq(moneybirdContactLinks.id, la.id))).rejects.toThrow();
  }, 6_000);

  it("rechecks account identity after HTTP and before final commit", async () => {
    const a = await user("identity-changed"); const link = await queue(a.id);
    fetchMock.mockImplementationOnce(async () => {
      await db.update(users).set({ emailVerifiedAt: null }).where(eq(users.id, a.id));
      return json(remote(link, a.email));
    });
    expect(await processMoneybirdContact(a.id, { db, fetchImpl: fetchMock })).toBe("review_required");
    expect((await ownLink(a.id)).providerContactId).toBeNull();
    expect(await linkAudits(link.id, "moneybird.contact.linked")).toHaveLength(0);
    expect(await getLinkedMoneybirdContact(a.id, db)).toBeNull();
  }, 6_000);

  it("an expired lease cannot mark or POST after the reference lookup", async () => {
    const a = await user("expired-before-post"); const link = await queue(a.id);
    fetchMock.mockImplementationOnce(async () => {
      await db.update(moneybirdContactLinks).set({ leaseExpiresAt: past() }).where(eq(moneybirdContactLinks.id, link.id));
      return missing();
    });
    expect(await processMoneybirdContact(a.id, { db, fetchImpl: fetchMock })).toBe("busy");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((await ownLink(a.id)).createAttemptedAt).toBeNull();
  }, 6_000);

  it("an expired or replaced lease cannot finalize a found contact", async () => {
    const a = await user("expired-before-link"); const link = await queue(a.id);
    fetchMock.mockImplementationOnce(async () => {
      await db.update(moneybirdContactLinks).set({ leaseExpiresAt: past() }).where(eq(moneybirdContactLinks.id, link.id));
      return json(remote(link, a.email));
    });
    expect(await processMoneybirdContact(a.id, { db, fetchImpl: fetchMock })).toBe("busy");
    expect((await ownLink(a.id)).providerContactId).toBeNull();
    expect(await linkAudits(link.id, "moneybird.contact.linked")).toHaveLength(0);
    await due(a.id);
    fetchMock.mockImplementationOnce(async () => {
      await db.update(moneybirdContactLinks).set({ leaseToken: "00000000-0000-4000-8000-000000000099" }).where(eq(moneybirdContactLinks.id, link.id));
      return json(remote(link, a.email));
    });
    expect(await processMoneybirdContact(a.id, { db, fetchImpl: fetchMock })).toBe("busy");
    expect((await ownLink(a.id)).providerContactId).toBeNull();
  }, 6_000);

  it("a previously linked account stops resolving after an identity change", async () => {
    const a = await user("linked-identity-change"); const link = await queue(a.id);
    fetchMock.mockResolvedValueOnce(json(remote(link, a.email)));
    expect(await processMoneybirdContact(a.id, { db, fetchImpl: fetchMock })).toBe("linked");
    await db.update(users).set({ email: "changed-identity@synthetic.invalid" }).where(eq(users.id, a.id));
    try {
      expect(await getLinkedMoneybirdContact(a.id, db)).toBeNull();
      fetchMock.mockClear();
      expect(await processMoneybirdContact(a.id, { db, fetchImpl: fetchMock })).toBe("review_required");
      expect(fetchMock).not.toHaveBeenCalled();
      expect((await ownLink(a.id)).lastErrorCode).toBe("CONTACT_IDENTITY_CHANGED");
    } finally {
      await db.update(users).set({ email: a.email }).where(eq(users.id, a.id));
    }
  }, 6_000);

  it("contact provisioning does not mutate property, subscription, financial IDs or currentPeriod", async () => {
    const a = await user("billing-unchanged"); const link = await queue(a.id);
    const customerId = Number((await db.insert(customers).values({ email: a.email, userId: a.id, firstName: "Synthetische", lastName: "Testklant" }))[0].insertId);
    const propertyId = Number((await db.insert(properties).values({ customerId, street: "Synthetischelaan", houseNumber: "1", postalCode: "9999 ZZ", city: "Teststad", normalizedAddressKey: "MB-CONTACT-IT-BILLING", subscriptionType: "free", createdByUserId: a.id }))[0].insertId);
    const subscriptionId = Number((await db.insert(subscriptions).values({ customerId, propertyId, planCode: "free", status: "active", amountMinor: 0, vatRateBps: 2100, vatAmountMinor: 0, provider: "mock", providerCustomerId: "synthetic-untouched-customer", providerSubscriptionId: "synthetic-untouched-subscription", currentPeriodStart: new Date("2026-01-01T00:00:00Z"), currentPeriodEnd: new Date("2026-02-01T00:00:00Z") }))[0].insertId);
    const beforeCustomer = await db.select().from(customers).where(eq(customers.id, customerId));
    const beforeProperty = await db.select().from(properties).where(eq(properties.id, propertyId));
    const beforeSubscription = await db.select().from(subscriptions).where(eq(subscriptions.id, subscriptionId));
    fetchMock.mockResolvedValueOnce(missing()).mockResolvedValueOnce(json(remote(link, a.email), 201));
    expect(await processMoneybirdContact(a.id, { db, fetchImpl: fetchMock })).toBe("linked");
    expect(await db.select().from(customers).where(eq(customers.id, customerId))).toEqual(beforeCustomer);
    expect(await db.select().from(properties).where(eq(properties.id, propertyId))).toEqual(beforeProperty);
    expect(await db.select().from(subscriptions).where(eq(subscriptions.id, subscriptionId))).toEqual(beforeSubscription);
  }, 6_000);

  it("exhausted attempts require review without HTTP", async () => {
    const a = await user("retry-limit"); const link = await queue(a.id);
    await db.update(moneybirdContactLinks).set({ attemptCount: 8 }).where(eq(moneybirdContactLinks.id, link.id));
    expect(await processMoneybirdContact(a.id, { db, fetchImpl: fetchMock })).toBe("review_required");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await ownLink(a.id)).toMatchObject({ status: "review_required", lastErrorCode: "CONTACT_RETRY_LIMIT", providerContactId: null });
  }, 6_000);

  it("real approved invitation activation atomically queues the newly verified user, with no provider request", async () => {
    // A prior interrupted run may have left dependants referencing the admin.
    const email = emailFor("invitation-activate"); await cleanupEmail(email);
    const admin = await user("invitation-admin", { role: "admin" }); fixtureEmails.add(email);
    const customerId = Number((await db.insert(customers).values({ email, firstName: "Uitnodiging", lastName: "Testklant", createdBy: admin.id }))[0].insertId);
    await db.insert(founding100Leads).values({ name: "Uitnodiging Testklant", email, status: "accepted", customerId, decisionBy: admin.id, decidedAt: past(), privacyAcceptedAt: past(), contactConsentAt: past(), marketingOptIn: false });
    const token = createHash("sha256").update(email).digest("hex") + "a".repeat(32);
    await db.insert(invitations).values({ customerId, email, token, invitedBy: admin.id, expiresAt: new Date(Date.now() + 60_000) });
    const activated = await activateInvitation(db, { token, email, name: "Uitnodiging Testklant", passwordHash: "synthetic-not-a-login-hash", ipAddress: "127.0.0.1", termsAccepted: true, privacyVersion: REGISTRATION_PRIVACY_VERSION, termsVersion: REGISTRATION_TERMS_VERSION, marketingOptIn: false });
    const [stored] = await db.select().from(users).where(eq(users.id, activated.id));
    expect(stored).toMatchObject({ isActive: true, role: "user", emailVerifiedAt: expect.any(Date) });
    expect(await ownLink(activated.id)).toMatchObject({ userId: activated.id, status: "pending", providerContactId: null });
    expect(await linkAudits((await ownLink(activated.id)).id, "moneybird.contact.queued")).toHaveLength(1);
    expect(fetchMock).not.toHaveBeenCalled();
  }, 6_000);
});
