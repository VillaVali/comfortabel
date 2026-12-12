import { and, eq } from "drizzle-orm";
import { billingBindings } from "../drizzle/billingSchema";
import { properties, users } from "../drizzle/schema";
import { getLinkedMoneybirdContact } from "./moneybirdContacts";
import { getDb } from "./db";
import { billingProvider } from "./billingProvider";
import { billingV2Enabled, billingProviderWritesEnabled } from "./billingPolicy";
import { hasBillingEntitlement, pollBinding, type BillingOptions } from "./billingService";
export { requestBillingCancellation, approveBillingRecovery, runBillingBatch, resolveBillingScope, createBillingCheckout, verifyBillingCheckout } from "./billingService";

export async function billingAccountReady(userId: number, o: BillingOptions = {}) {
  if (!billingV2Enabled() || !billingProviderWritesEnabled()) return false;
  const db = o.db ?? await getDb(); if (!db) return false;
  try {
    const contact = await getLinkedMoneybirdContact(userId, db); if (!contact) return false;
    const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
    if (!user) return false;
    await (o.provider ?? billingProvider()).verifyContact(contact, user.email);
    return true;
  } catch { return false; }
}

/** Read projection, not a destructive legacy-field rewrite. OR only with already existing non-V2/manual projection. */
export async function billingPropertyProjection(propertyId: number, o: BillingOptions = {}) {
  const db = o.db ?? await getDb(); if (!db) throw new Error("Database unavailable");
  const [property] = await db.select({ subscriptionActive: properties.subscriptionActive, subscriptionType: properties.subscriptionType, subscriptionStartDate: properties.subscriptionStartDate, subscriptionEndDate: properties.subscriptionEndDate }).from(properties).where(eq(properties.id, propertyId)).limit(1);
  if (!property) throw new Error("BILLING_PROPERTY_NOT_FOUND");
  const billingPaid = await hasBillingEntitlement(propertyId, { ...o, db });
  return { ...property, subscriptionActive: property.subscriptionActive || billingPaid, subscriptionType: property.subscriptionActive && property.subscriptionType !== "free" && property.subscriptionType !== null ? property.subscriptionType : billingPaid ? "digital" as const : property.subscriptionType, billingPaid };
}

export async function executeBillingCancellation(input: { actorUserId: number; subscriptionId: number; endDate: string }, o: BillingOptions = {}) {
  if (!billingV2Enabled()) throw new Error("BILLING_V2_DISABLED");
  const db = o.db ?? await getDb(); if (!db) throw new Error("Database unavailable");
  const [admin] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, input.actorUserId), eq(users.role, "admin"), eq(users.isActive, true))).limit(1);
  if (!admin) throw new Error("BILLING_ADMIN_REQUIRED");
  const [b] = await db.select().from(billingBindings).where(eq(billingBindings.subscriptionId, input.subscriptionId)).limit(1);
  if (!b?.cancellationPaidEnd || b.cancellationPaidEnd.toISOString().slice(0, 10) !== input.endDate) throw new Error("BILLING_CANCELLATION_PAID_END_REQUIRED");
  if (b.providerStopped) return { success: true, alreadyCompleted: true, providerActionRequired: false };
  await db.update(billingBindings).set({ nextPollAt: o.now ?? new Date() }).where(eq(billingBindings.id, b.id));
  const result = await pollBinding(b.id, { ...o, db });
  const [updated] = await db.select({ stopped: billingBindings.providerStopped }).from(billingBindings).where(eq(billingBindings.id, b.id)).limit(1);
  if (!updated?.stopped) throw new Error(result === "busy" ? "BILLING_CANCELLATION_BUSY" : "BILLING_STOP_NOT_CONFIRMED");
  return { success: true, alreadyCompleted: false, providerActionRequired: false };
}

/** Membership-scoped callers supply their already authorized property rows. One
 * entitlement query per list, never one query per property. Legacy/manual rights
 * stay separate; V2 never persists derived booleans into the property record. */
export async function projectBillingProperties<T extends { id: number; subscriptionActive: boolean; subscriptionType: typeof properties.$inferSelect["subscriptionType"]; subscriptionStartDate?: Date | null; subscriptionEndDate?: Date | null }>(rows: T[], o: BillingOptions = {}): Promise<T[]> {
  if (!billingV2Enabled() || !rows.length) return rows;
  const db = o.db ?? await getDb(); if (!db) throw new Error("Database unavailable");
  const { billingEntitlements } = await import("../drizzle/billingSchema");
  const { inArray, lte, gt } = await import("drizzle-orm");
  const now = o.now ?? new Date();
  const rights = await db.select().from(billingEntitlements).where(and(inArray(billingEntitlements.propertyId, rows.map(r => r.id)), eq(billingEntitlements.active, true), lte(billingEntitlements.startsAt, now), gt(billingEntitlements.endsAt, now)));
  const paid = new Set(rights.map(r => r.propertyId));
  return rows.map(row => {
    const manual = row.subscriptionActive && (!row.subscriptionStartDate || row.subscriptionStartDate <= now) && (!row.subscriptionEndDate || now < row.subscriptionEndDate);
    return { ...row, subscriptionActive: manual || paid.has(row.id), subscriptionType: manual && row.subscriptionType !== "free" && row.subscriptionType !== null ? row.subscriptionType : paid.has(row.id) ? "digital" as const : "free" as const };
  });
}
export async function isBillingSubscription(subscriptionId: number, o: BillingOptions = {}) {
  if (!billingV2Enabled()) return false;
  const db = o.db ?? await getDb(); if (!db) throw new Error("Database unavailable");
  return !!(await db.select({ id: billingBindings.id }).from(billingBindings).where(eq(billingBindings.subscriptionId, subscriptionId)).limit(1)).length;
}
