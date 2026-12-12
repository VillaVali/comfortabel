import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { drizzle, type MySql2Database } from "drizzle-orm/mysql2";
import { and, eq } from "drizzle-orm";
import type mysql from "mysql2/promise";
import { assertIsolatedTestDatabaseUrl, createIsolatedTestPool } from "./test/isolatedDatabaseGuard";
import { users, properties, propertyMembers, customers, consents, userProfile, auditLog } from "../drizzle/schema";
import { quickActivateRequests } from "../drizzle/quickActivateSchema";
import { acquisitionEvents } from "../drizzle/acquisitionSchema";
import { handleQuickActivateAcquisitionEvent } from "./acquisitionLifecycle";
import { confirmQuickActivation, quickActivateRequestSchema, requestQuickActivation } from "./quickActivateService";
import { canUserAccessProperty } from "./lib/membership";
import { REGISTRATION_PRIVACY_VERSION, REGISTRATION_TERMS_VERSION } from "../shared/registrationContract";

// Only a human-selected, migrated, isolated loopback TEST database is eligible.
// Never fall back to DATABASE_URL; never migrate, truncate or disable FK checks.
const enabled = process.env.QUICK_ACTIVATE_DB_TEST === "true";
const suite = enabled ? describe : describe.skip;
let pool: mysql.Pool;
let db: MySql2Database;
const prefix = `quick-${randomUUID().slice(0, 8)}`;
let counter = 0;
const funnelIds: string[] = [];
const requestIds: number[] = [], propertyIds: number[] = [], userIds: number[] = [], customerIds: number[] = [];
function address(houseNumber = String(++counter)) { return { street: "Synthetische Quick Teststraat", city: "Teststad", postalCode: "9999 ZZ", houseNumber,
  houseLetter: null, addition: null, bagObjectId: `${prefix}-obj-${houseNumber}`, bagNumberDesignationId: `${prefix}-nr-${houseNumber}`, source: "bag" as const }; }
async function request(email: string, addr: ReturnType<typeof address>, requestKey = `${prefix}-${randomUUID()}`) {
  let token = "";
  await requestQuickActivation(db, quickActivateRequestSchema.parse({ addressToken: "trusted-test", firstName: "Test", lastName: "Bewoner", email,
    termsAccepted: true, privacyVersion: REGISTRATION_PRIVACY_VERSION, termsVersion: REGISTRATION_TERMS_VERSION,
    mode: "self_service", requestKey, analyticsConsent: false, followupConsent: false }), addr,
  { actor: null, appOrigin: "https://comfortabel.example", sendVerification: async input => { token = input.verifyUrl.split("#token=")[1]; return { success: true }; } });
  const [row] = await db.select().from(quickActivateRequests).where(eq(quickActivateRequests.requestKey, requestKey)); requestIds.push(row.id);
  return token;
}
async function collect(token: string) {
  const result = await confirmQuickActivation(db, token);
  const rows = await db.select().from(quickActivateRequests).where(eq(quickActivateRequests.id, requestIds[requestIds.length - 1]));
  if (rows[0].userId && !userIds.includes(rows[0].userId)) userIds.push(rows[0].userId);
  if (rows[0].propertyId && !propertyIds.includes(rows[0].propertyId)) propertyIds.push(rows[0].propertyId);
  return result;
}
suite("Quick Activate real MySQL transactional boundaries (explicit opt-in)", () => {
  beforeAll(async () => {
    const config = assertIsolatedTestDatabaseUrl(process.env.TEST_DATABASE_URL);
    pool = createIsolatedTestPool(config.url); db = drizzle(pool);
  });
  afterAll(async () => {
    if (!db) return;
    for (const funnelId of funnelIds) await db.delete(acquisitionEvents).where(eq(acquisitionEvents.funnelId, funnelId));
    for (const id of requestIds) await db.delete(quickActivateRequests).where(eq(quickActivateRequests.id, id));
    for (const id of propertyIds) {
      await db.delete(propertyMembers).where(eq(propertyMembers.propertyId, id));
      await db.delete(auditLog).where(and(eq(auditLog.entityType, "property"), eq(auditLog.entityId, id)));
      await db.delete(properties).where(eq(properties.id, id));
    }
    for (const id of customerIds) await db.delete(customers).where(eq(customers.id, id));
    for (const id of userIds) {
      await db.delete(auditLog).where(eq(auditLog.actorUserId, id));
      await db.delete(consents).where(eq(consents.userId, id));
      await db.delete(userProfile).where(eq(userProfile.userId, id));
      await db.delete(users).where(eq(users.id, id));
    }
    for (const id of requestIds) await db.delete(auditLog).where(and(eq(auditLog.entityType, "quickActivateRequest"), eq(auditLog.entityId, id)));
    await pool.end();
  });
  it("concurrent confirmation consumes once and only one caller receives a new-account session", async () => {
    const addr = address(), email = `${prefix}-race@synthetisch.invalid`, token = await request(email, addr);
    const results = await Promise.all([collect(token), collect(token)]);
    expect(results.filter(result => result.sessionUserId !== null)).toHaveLength(1);
    expect(await db.select().from(users).where(eq(users.email, email))).toHaveLength(1);
    expect(await db.select().from(properties).where(eq(properties.normalizedAddressKey, `9999ZZ-${addr.houseNumber}`))).toHaveLength(1);
  });
  it("two accounts concurrently creating one physical address become owner plus pending claimant", async () => {
    const addr = address();
    const first = await request(`${prefix}-first@synthetisch.invalid`, addr), second = await request(`${prefix}-second@synthetisch.invalid`, addr);
    const results = await Promise.all([confirmQuickActivation(db, first), confirmQuickActivation(db, second)]);
    expect(results.map(result => result.status).sort()).toEqual(["claim_pending", "confirmed"]);
    const rows = await db.select().from(properties).where(eq(properties.normalizedAddressKey, `9999ZZ-${addr.houseNumber}`));
    expect(rows).toHaveLength(1); propertyIds.push(rows[0].id);
    const members = await db.select().from(propertyMembers).where(eq(propertyMembers.propertyId, rows[0].id));
    expect(members.map(member => member.status).sort()).toEqual(["active", "pending"]);
    for (const member of members) userIds.push(member.userId);
  });
  it("two separate requests for one email resolve to one existing account", async () => {
    const email = `${prefix}-account-race@synthetisch.invalid`, firstAddr = address(), secondAddr = address();
    const first = await request(email, firstAddr), second = await request(email, secondAddr);
    await Promise.all([confirmQuickActivation(db, first), confirmQuickActivation(db, second)]);
    const rows = await db.select().from(users).where(eq(users.email, email)); expect(rows).toHaveLength(1); userIds.push(rows[0].id);
    for (const addr of [firstAddr, secondAddr]) {
      const [row] = await db.select().from(properties).where(eq(properties.normalizedAddressKey, `9999ZZ-${addr.houseNumber}`)); propertyIds.push(row.id);
    }
  });
  it("same requestKey concurrent submission delivers once", async () => {
    const addr = address(), requestKey = `${prefix}-same-request`, email = `${prefix}-samekey@synthetisch.invalid`;
    let deliveries = 0;
    const input = quickActivateRequestSchema.parse({ addressToken: "trusted-test", firstName: "Test", lastName: "Bewoner", email, termsAccepted: true,
      privacyVersion: REGISTRATION_PRIVACY_VERSION, termsVersion: REGISTRATION_TERMS_VERSION, mode: "self_service", requestKey });
    const options = { actor: null, appOrigin: "https://comfortabel.example", sendVerification: async () => { deliveries++; return { success: true }; } };
    await Promise.all([requestQuickActivation(db, input, addr, options), requestQuickActivation(db, input, addr, options)]);
    expect(deliveries).toBe(1);
    const [row] = await db.select().from(quickActivateRequests).where(eq(quickActivateRequests.requestKey, requestKey)); requestIds.push(row.id);
  });
  it("preserves legacy customer-linked ownership without creating a pending membership", async () => {
    const email = `${prefix}-legacy@synthetisch.invalid`, addr = address();
    const insertedUser = await db.insert(users).values({ name: "Legacy unchanged", email, role: "user", isActive: true, passwordHash: "retained" });
    const userId = Number(insertedUser[0].insertId); userIds.push(userId);
    const insertedCustomer = await db.insert(customers).values({ userId, email, isActive: true });
    const customerId = Number(insertedCustomer[0].insertId); customerIds.push(customerId);
    const insertedProperty = await db.insert(properties).values({ customerId, street: addr.street, houseNumber: addr.houseNumber, postalCode: addr.postalCode,
      city: addr.city, normalizedAddressKey: `9999ZZ-${addr.houseNumber}`, isActive: true });
    const propertyId = Number(insertedProperty[0].insertId); propertyIds.push(propertyId);
    const token = await request(email, addr), result = await confirmQuickActivation(db, token);
    expect(result).toMatchObject({ status: "confirmed", sessionUserId: null, requiresLogin: true });
    expect(await db.select().from(propertyMembers).where(eq(propertyMembers.propertyId, propertyId))).toHaveLength(0);
    expect(await canUserAccessProperty(db, { id: userId, role: "user" }, propertyId)).toBe(true);
    expect((await db.select().from(users).where(eq(users.id, userId)))[0].passwordHash).toBe("retained");
  });
  it.each([null, new Date("2021-02-03T04:05:06Z")])("never mutates an existing account with onboardingCompletedAt=%s", async onboardingCompletedAt => {
    const email = `${prefix}-preserved-${randomUUID()}@synthetisch.invalid`, retainedAt = new Date("2020-01-02T03:04:05Z");
    const inserted = await db.insert(users).values({ name: "Existing unchanged", email, role: "user", isActive: true, onboardingCompletedAt,
      passwordHash: "synthetic-retained", emailVerifiedAt: retainedAt, lastSignedIn: retainedAt, loginMethod: "email", updatedAt: retainedAt });
    const userId = Number(inserted[0].insertId); userIds.push(userId);
    const [before] = await db.select().from(users).where(eq(users.id, userId));
    const token = await request(email, address()), result = await collect(token);
    expect(result).toMatchObject({ status: "confirmed", requiresLogin: true, sessionUserId: null });
    expect((await db.select().from(users).where(eq(users.id, userId)))[0]).toEqual(before);
    expect(await confirmQuickActivation(db, token)).toMatchObject({ requiresLogin: true, sessionUserId: null });
    expect((await db.select().from(users).where(eq(users.id, userId)))[0]).toEqual(before);
  });
  it("failed create-or-claim rolls back a new identity and cannot complete onboarding", async () => {
    const addr = address(), email = `${prefix}-rollback@synthetisch.invalid`;
    const inserted = await db.insert(properties).values({ street: addr.street, houseNumber: addr.houseNumber, city: addr.city,
      postalCode: addr.postalCode, normalizedAddressKey: `9999ZZ-${addr.houseNumber}`, isActive: false });
    const propertyId = Number(inserted[0].insertId); propertyIds.push(propertyId);
    const token = await request(email, addr);
    await expect(confirmQuickActivation(db, token)).rejects.toMatchObject({ code: "ADDRESS_UNAVAILABLE" });
    expect(await db.select().from(users).where(eq(users.email, email))).toHaveLength(0);
    const [row] = await db.select().from(quickActivateRequests).where(eq(quickActivateRequests.id, requestIds[requestIds.length - 1]));
    expect(row).toMatchObject({ status: "requested", confirmedAt: null, userId: null, propertyId: null, createdNewUser: false });
    expect(await db.select().from(propertyMembers).where(eq(propertyMembers.propertyId, propertyId))).toHaveLength(0);
  });
  it("request replay recovers missed submitted/sent analytics once from durable delivery state", async () => {
    const addr = address(), email = `${prefix}-delivery-repair@synthetisch.invalid`, requestKey = randomUUID(), funnelId = randomUUID();
    funnelIds.push(funnelId);
    const input = quickActivateRequestSchema.parse({ addressToken: "trusted-test", firstName: "Test", lastName: "Bewoner", email,
      termsAccepted: true, privacyVersion: REGISTRATION_PRIVACY_VERSION, termsVersion: REGISTRATION_TERMS_VERSION,
      mode: "self_service", requestKey, analyticsConsent: true, funnelId, campaignId: "instagram" });
    let deliveries = 0;
    const options = { actor: null, appOrigin: "https://comfortabel.example", sendVerification: async () => { deliveries++; return { success: true }; } };
    await requestQuickActivation(db, input, addr, { ...options, onAcquisitionEvent: async () => { throw Error("Synthetic analytics outage"); } });
    const [before] = await db.select().from(quickActivateRequests).where(eq(quickActivateRequests.requestKey, requestKey)); requestIds.push(before.id);
    expect(await db.select().from(acquisitionEvents).where(eq(acquisitionEvents.funnelId, funnelId))).toHaveLength(0);
    const reconnected = drizzle(pool), onAcquisitionEvent = (event: { eventType: string; requestKey: string }) => handleQuickActivateAcquisitionEvent(event, reconnected);
    await Promise.all(Array.from({ length: 3 }, () => requestQuickActivation(reconnected, input, addr, { ...options, onAcquisitionEvent })));
    expect(deliveries).toBe(1);
    expect((await db.select().from(quickActivateRequests).where(eq(quickActivateRequests.id, before.id)))[0]).toEqual(before);
    const stages = await db.select().from(acquisitionEvents).where(eq(acquisitionEvents.funnelId, funnelId));
    expect(stages.map(row => row.event).sort()).toEqual(["registration_submitted", "verification_email_sent"]);
    expect(await db.select().from(users).where(eq(users.email, email))).toHaveLength(0);
  });
  it.each(["request", "confirm"] as const)("%s replay repairs all missed committed stages without a second session, mail or mutation", async replayPath => {
    const addr = address(), email = `${prefix}-repair-${replayPath}@synthetisch.invalid`, requestKey = randomUUID(), funnelId = randomUUID();
    funnelIds.push(funnelId);
    const input = quickActivateRequestSchema.parse({ addressToken: "trusted-test", firstName: "Test", lastName: "Bewoner", email,
      termsAccepted: true, privacyVersion: REGISTRATION_PRIVACY_VERSION, termsVersion: REGISTRATION_TERMS_VERSION,
      mode: "self_service", requestKey, analyticsConsent: true, funnelId, campaignId: "instagram" });
    let token = "", deliveries = 0;
    const options = { actor: null, appOrigin: "https://comfortabel.example", sendVerification: async (mail: { verifyUrl: string }) => {
      deliveries++; token = mail.verifyUrl.split("#token=")[1]; return { success: true };
    }, onAcquisitionEvent: async () => { throw Error("Synthetic analytics outage"); } };
    await requestQuickActivation(db, input, addr, options);
    const [requested] = await db.select().from(quickActivateRequests).where(eq(quickActivateRequests.requestKey, requestKey)); requestIds.push(requested.id);
    const confirmation = await confirmQuickActivation(db, token, options);
    const [before] = await db.select().from(quickActivateRequests).where(eq(quickActivateRequests.id, requested.id));
    userIds.push(before.userId!); propertyIds.push(before.propertyId!);
    expect(confirmation.sessionUserId).toBe(before.userId);
    const [userBefore] = await db.select().from(users).where(eq(users.id, before.userId!));
    expect(userBefore.onboardingCompletedAt).toEqual(before.confirmedAt);
    const auditsBefore = await db.select().from(auditLog).where(eq(auditLog.actorUserId, before.userId!));
    expect(await db.select().from(acquisitionEvents).where(eq(acquisitionEvents.funnelId, funnelId))).toHaveLength(0);
    const reconnected = drizzle(pool), onAcquisitionEvent = (event: { eventType: string; requestKey: string }) => handleQuickActivateAcquisitionEvent(event, reconnected);
    const replay = async () => {
      if (replayPath === "request") await requestQuickActivation(reconnected, input, addr, { ...options, onAcquisitionEvent });
      else expect(await confirmQuickActivation(reconnected, token, { onAcquisitionEvent })).toMatchObject({ status: "confirmed", requiresLogin: true, sessionUserId: null });
    };
    await Promise.all([replay(), replay(), replay()]);
    expect(deliveries).toBe(1);
    expect((await db.select().from(quickActivateRequests).where(eq(quickActivateRequests.id, before.id)))[0]).toEqual(before);
    expect((await db.select().from(users).where(eq(users.id, before.userId!)))[0]).toEqual(userBefore);
    expect(await db.select().from(auditLog).where(eq(auditLog.actorUserId, before.userId!))).toEqual(auditsBefore);
    const stages = await db.select().from(acquisitionEvents).where(eq(acquisitionEvents.funnelId, funnelId));
    expect(stages.map(row => row.event).sort()).toEqual(["activation_confirmed", "registration_submitted", "verification_email_sent"]);
    expect(stages.some(row => row.event === "subscription_started")).toBe(false);
  });
});
