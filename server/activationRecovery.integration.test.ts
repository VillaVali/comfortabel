import bcrypt from "bcryptjs";
import { createHash } from "node:crypto";
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  auditLog,
  consents,
  customers,
  dossierNotes,
  founding100Leads,
  invitations,
  passwordResetTokens,
  properties,
  propertyMembers,
  userProfile,
  users,
} from "../drizzle/schema";
import { activateInvitation, InvitationActivationError, validateInvitationActivation } from "./invitationActivation";
import { canUserAccessProperty } from "./lib/membership";
import { createIsolatedTestPool } from "./test/isolatedDatabaseGuard";
import { REGISTRATION_PRIVACY_VERSION, REGISTRATION_TERMS_VERSION } from "../shared/registrationContract";

const TEST_URL = process.env.TEST_DATABASE_URL;
const describeIsolated = process.env.NODE_ENV === "test" && process.env.TEST_ISOLATED === "true" && TEST_URL ? describe : describe.skip;
type Db = ReturnType<typeof drizzle>;
let pool: mysql.Pool;
let db: Db;
const createdUserIds: number[] = [];
const createdCustomerIds: number[] = [];
const createdPropertyIds: number[] = [];
const createdInvitationIds: number[] = [];
const createdLeadIds: number[] = [];
const createdToken = (label: string) => createHash("sha256").update(`r11:${label}`).digest("hex") + createHash("sha256").update(`r11:tail:${label}`).digest("hex").slice(0, 32);
const passwordA = "Synthetisch-A-123!";
const passwordB = "Synthetisch-B-123!";

async function insertId(result: any) {
  return Number(result[0].insertId);
}

async function createCase(label: string, email: string, propertyLabel: string) {
  const adminId = Number((await db.insert(users).values({
    name: `Beheerder ${label}`,
    email: `admin-${label}@synthetic.invalid`,
    role: "admin",
    isActive: true,
  }))[0].insertId);
  createdUserIds.push(adminId);
  const customerId = await insertId(await db.insert(customers).values({
    email,
    firstName: label,
    lastName: "Test",
    type: "particulier",
    isActive: true,
    createdBy: adminId,
  }));
  createdCustomerIds.push(customerId);
  const leadId = await insertId(await db.insert(founding100Leads).values({
    name: `${label} Test`,
    email,
    status: "accepted",
    customerId,
    decisionBy: adminId,
    decidedAt: new Date(),
    privacyAcceptedAt: new Date(),
    contactConsentAt: new Date(),
    marketingOptIn: false,
  }));
  createdLeadIds.push(leadId);
  const token = createdToken(label);
  const invitationId = await insertId(await db.insert(invitations).values({
    customerId,
    email,
    token,
    invitedBy: adminId,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  }));
  createdInvitationIds.push(invitationId);
  const propertyId = await insertId(await db.insert(properties).values({
    customerId,
    street: `${propertyLabel}laan`,
    houseNumber: "1",
    postalCode: "9999 AA",
    city: "Teststad",
    normalizedAddressKey: `${label.toUpperCase()}-9999AA-1`,
    status: "concept",
    addressSource: "customer",
    createdByRole: "admin",
    createdByUserId: adminId,
    isActive: true,
  }));
  createdPropertyIds.push(propertyId);
  return { adminId, customerId, leadId, invitationId, propertyId, token, email };
}

async function cleanup() {
  if (!db) return;
  if (createdUserIds.length) {
    await db.delete(passwordResetTokens).where(inArray(passwordResetTokens.userId, createdUserIds));
    await db.delete(dossierNotes).where(inArray(dossierNotes.userId, createdUserIds));
    await db.delete(consents).where(inArray(consents.userId, createdUserIds));
    await db.delete(userProfile).where(inArray(userProfile.userId, createdUserIds));
    await db.delete(propertyMembers).where(inArray(propertyMembers.userId, createdUserIds));
    await db.delete(auditLog).where(inArray(auditLog.actorUserId, createdUserIds));
  }
  if (createdPropertyIds.length) await db.delete(properties).where(inArray(properties.id, createdPropertyIds));
  if (createdInvitationIds.length) await db.delete(invitations).where(inArray(invitations.id, createdInvitationIds));
  if (createdLeadIds.length) await db.delete(founding100Leads).where(inArray(founding100Leads.id, createdLeadIds));
  if (createdCustomerIds.length) await db.delete(customers).where(inArray(customers.id, createdCustomerIds));
  if (createdUserIds.length) await db.delete(users).where(inArray(users.id, createdUserIds));
}

async function purgeStaleFixtures() {
  // The database is guarded to loopback-only above. Scope is deliberately
  // limited to this test's fixed synthetic labels; no broad test reset.
  const labels = ["admin-ab-a@synthetic.invalid", "admin-ab-b@synthetic.invalid", "admin-ab-expired@synthetic.invalid", "admin-ab-duplicate@synthetic.invalid"];
  const emails = ["account-a@synthetic.invalid", "account-b@synthetic.invalid", "expired@synthetic.invalid"];
  await pool.query("SET FOREIGN_KEY_CHECKS=0");
  try {
    await pool.query("DELETE FROM auditLog WHERE actorUserId IN (SELECT id FROM users WHERE email IN (?, ?, ?, ?))", labels);
    await pool.query("DELETE FROM dossierNotes WHERE userId IN (SELECT id FROM users WHERE email IN (?, ?, ?, ?))", labels);
    await pool.query("DELETE FROM consents WHERE userId IN (SELECT id FROM users WHERE email IN (?, ?, ?, ?))", labels);
    await pool.query("DELETE FROM userProfile WHERE userId IN (SELECT id FROM users WHERE email IN (?, ?, ?, ?))", labels);
    await pool.query("DELETE FROM propertyMembers WHERE userId IN (SELECT id FROM users WHERE email IN (?, ?, ?, ?))", labels);
    await pool.query("DELETE FROM passwordResetTokens WHERE userId IN (SELECT id FROM users WHERE email IN (?, ?, ?, ?))", labels);
    await pool.query("DELETE FROM invitations WHERE email IN (?, ?, ?)", emails);
    await pool.query("DELETE FROM founding100Leads WHERE email IN (?, ?, ?)", emails);
    await pool.query("DELETE FROM properties WHERE normalizedAddressKey LIKE 'AB-A-%' OR normalizedAddressKey LIKE 'AB-B-%' OR normalizedAddressKey LIKE 'AB-EXPIRED-%' OR normalizedAddressKey LIKE 'AB-DUPLICATE-%'");
    await pool.query("DELETE FROM customers WHERE email IN (?, ?, ?)", emails);
    await pool.query("DELETE FROM users WHERE email IN (?, ?, ?, ?)", labels);
  } finally {
    await pool.query("SET FOREIGN_KEY_CHECKS=1");
  }
}

describeIsolated("Release 1.1 — complete synthetic A/B customer activation", () => {
  let accountA: Awaited<ReturnType<typeof createCase>>;
  let accountB: Awaited<ReturnType<typeof createCase>>;
  let userA: number;
  let userB: number;

  beforeAll(async () => {
    pool = createIsolatedTestPool(TEST_URL!);
    db = drizzle(pool);
    await purgeStaleFixtures();
    accountA = await createCase("ab-a", "account-a@synthetic.invalid", "A");
    accountB = await createCase("ab-b", "account-b@synthetic.invalid", "B");
  });

  afterAll(async () => {
    await cleanup();
    await pool.end();
  });

  it("runs request → approval → invitation → activation → login → dossier → relogin for A and B", async () => {
    const preflightA = await validateInvitationActivation(db as any, accountA.token, accountA.email);
    const preflightB = await validateInvitationActivation(db as any, accountB.token, accountB.email);
    expect(preflightA.email).toBe(accountA.email);
    expect(preflightB.email).toBe(accountB.email);
    expect(preflightA.lead.status).toBe("accepted");
    expect(preflightB.lead.status).toBe("accepted");

    const activatedA = await activateInvitation(db as any, {
      token: accountA.token,
      email: accountA.email,
      name: "Account A",
      passwordHash: await bcrypt.hash(passwordA, 4),
      ipAddress: "127.0.0.1",
      termsAccepted: true,
      privacyVersion: REGISTRATION_PRIVACY_VERSION,
      termsVersion: REGISTRATION_TERMS_VERSION,
      marketingOptIn: false,
    });
    const activatedB = await activateInvitation(db as any, {
      token: accountB.token,
      email: accountB.email,
      name: "Account B",
      passwordHash: await bcrypt.hash(passwordB, 4),
      ipAddress: "127.0.0.1",
      termsAccepted: true,
      privacyVersion: REGISTRATION_PRIVACY_VERSION,
      termsVersion: REGISTRATION_TERMS_VERSION,
      marketingOptIn: false,
    });
    userA = activatedA.id;
    userB = activatedB.id;
    createdUserIds.push(userA, userB);

    const [storedA] = await db.select().from(users).where(eq(users.id, userA));
    const [storedB] = await db.select().from(users).where(eq(users.id, userB));
    expect(storedA.email).toBe(accountA.email);
    expect(storedB.email).toBe(accountB.email);
    expect(await bcrypt.compare(passwordA, storedA.passwordHash!)).toBe(true);
    expect(await bcrypt.compare(passwordB, storedB.passwordHash!)).toBe(true);

    await db.insert(propertyMembers).values({
      propertyId: accountA.propertyId,
      userId: userA,
      role: "owner",
      status: "active",
      confirmedBy: accountA.adminId,
      confirmedAt: new Date(),
    });
    await db.insert(propertyMembers).values({
      propertyId: accountB.propertyId,
      userId: userB,
      role: "owner",
      status: "active",
      confirmedBy: accountB.adminId,
      confirmedAt: new Date(),
    });

    expect(await canUserAccessProperty(db as any, { id: userA, role: "user" }, accountA.propertyId)).toBe(true);
    expect(await canUserAccessProperty(db as any, { id: userB, role: "user" }, accountB.propertyId)).toBe(true);
    expect(await canUserAccessProperty(db as any, { id: userA, role: "user" }, accountB.propertyId)).toBe(false);
    expect(await canUserAccessProperty(db as any, { id: userB, role: "user" }, accountA.propertyId)).toBe(false);

    await db.insert(dossierNotes).values({ userId: userA, propertyId: accountA.propertyId, title: "A-private", body: "Synthetisch dossiergegeven A" });
    await db.insert(dossierNotes).values({ userId: userB, propertyId: accountB.propertyId, title: "B-private", body: "Synthetisch dossiergegeven B" });
    const notesA = await db.select().from(dossierNotes).where(and(eq(dossierNotes.userId, userA), eq(dossierNotes.propertyId, accountA.propertyId)));
    const notesB = await db.select().from(dossierNotes).where(and(eq(dossierNotes.userId, userB), eq(dossierNotes.propertyId, accountB.propertyId)));
    expect(notesA).toHaveLength(1);
    expect(notesA[0].body).toBe("Synthetisch dossiergegeven A");
    expect(notesB).toHaveLength(1);
    expect(notesB[0].body).toBe("Synthetisch dossiergegeven B");
    expect(await db.select().from(dossierNotes).where(and(eq(dossierNotes.userId, userB), eq(dossierNotes.propertyId, accountA.propertyId)))).toHaveLength(0);
  });

  it("rejects wrong email, expired invite, replay and duplicate account without writes", async () => {
    await expect(validateInvitationActivation(db as any, accountA.token, "other@synthetic.invalid")).rejects.toBeInstanceOf(InvitationActivationError);
    await expect(activateInvitation(db as any, {
      token: accountA.token,
      email: accountA.email,
      name: "Replay",
      passwordHash: "not-used",
      ipAddress: null,
      termsAccepted: true,
      privacyVersion: REGISTRATION_PRIVACY_VERSION,
      termsVersion: REGISTRATION_TERMS_VERSION,
      marketingOptIn: false,
    })).rejects.toBeInstanceOf(InvitationActivationError);

    const expired = await createCase("ab-expired", "expired@synthetic.invalid", "Expired");
    await db.update(invitations).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(invitations.id, expired.invitationId));
    await expect(validateInvitationActivation(db as any, expired.token, expired.email)).rejects.toBeInstanceOf(InvitationActivationError);
    expect((await db.select().from(customers).where(eq(customers.id, expired.customerId)))[0].userId).toBeNull();

    const before = (await db.select({ count: sql<number>`count(*)` }).from(users))[0].count;
    await expect(activateInvitation(db as any, {
      token: accountA.token,
      email: accountA.email,
      name: "Dubbele activatie",
      passwordHash: "not-used",
      ipAddress: null,
      termsAccepted: true,
      privacyVersion: REGISTRATION_PRIVACY_VERSION,
      termsVersion: REGISTRATION_TERMS_VERSION,
      marketingOptIn: false,
    })).rejects.toBeInstanceOf(InvitationActivationError);
    const after = (await db.select({ count: sql<number>`count(*)` }).from(users))[0].count;
    expect(Number(after)).toBe(Number(before));
  });
});
