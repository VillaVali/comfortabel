import { randomUUID } from "node:crypto";
import { and, desc, eq, gt, gte, lte } from "drizzle-orm";
import { getDb } from "./db";
import { recordAcquisitionEvent } from "./acquisition";
import { acquisitionEvents, type AcquisitionEventName } from "../drizzle/acquisitionSchema";
import { quickActivateRequests, type QuickActivateRequest } from "../drizzle/quickActivateSchema";
import { billingBindings, billingEntitlements, billingInvoices } from "../drizzle/billingSchema";
import { users } from "../drizzle/schema";
import { isCampaignId } from "../shared/landingPages";

/** Only committed server facts enter here. Neither browser payloads nor a
 * return URL can produce confirmation, usage, completion or payment evidence. */
export async function handleQuickActivateAcquisitionEvent(event: { eventType: string; requestKey: string }, injectedDb?: any) {
  const names: Record<string, AcquisitionEventName> = {
    registration_submitted: "registration_submitted", verification_email_sent: "verification_email_sent",
    activation_confirmed: "activation_confirmed",
  };
  const name = names[event.eventType];
  if (!name) return;
  try {
    const db = injectedDb ?? await getDb();
    if (!db) return;
    const [row] = await db.select().from(quickActivateRequests).where(eq(quickActivateRequests.requestKey, event.requestKey)).limit(1);
    if (!row || !row.analyticsConsent || !row.funnelId || !isCampaignId(row.campaignId)) return;
    if (name === "verification_email_sent" && row.deliveryStatus !== "sent") return;
    if (name === "activation_confirmed" && (row.status !== "confirmed" || !row.confirmedAt)) return;
    await projectRow(db, row, name);
  } catch { /* Non-essential analytics cannot retry or break identity mutation. */ }
}

async function projectRow(db: any, row: typeof quickActivateRequests.$inferSelect, event: AcquisitionEventName) {
  if (!row.analyticsConsent || !row.funnelId || !isCampaignId(row.campaignId)) return;
  const [first] = await db.select({ source: acquisitionEvents.utmSource, medium: acquisitionEvents.utmMedium, content: acquisitionEvents.utmContent }).from(acquisitionEvents)
    .where(and(eq(acquisitionEvents.funnelId, row.funnelId), eq(acquisitionEvents.campaignId, row.campaignId))).limit(1);
  const [staff] = row.initiatedByUserId ? await db.select({ id: users.id, role: users.role, isActive: users.isActive }).from(users).where(eq(users.id, row.initiatedByUserId)).limit(1) : [];
  await recordAcquisitionEvent(db, { eventId: randomUUID(), funnelId: row.funnelId,
    event, pageSlug: row.pageSlug, campaignId: row.campaignId, analyticsConsent: true,
    utm: first ? { source: first.source ?? undefined, medium: first.medium ?? undefined, content: first.content ?? undefined } as any : undefined,
    sessionUser: staff ?? null });
}

/** Caller has ALREADY enforced normal property access and an active session.
 * Staff browsing is not resident usage. Completion uses the existing weighted
 * completeness score (100), not a forged browser completion marker. */
export async function projectAcquisitionMilestones(db: any, input: { userId: number; userRole: string; propertyId: number; completenessScore?: number }) {
  if (input.userRole !== "user") return;
  try {
    const rows = await db.select().from(quickActivateRequests).where(and(
      eq(quickActivateRequests.userId, input.userId), eq(quickActivateRequests.propertyId, input.propertyId),
      eq(quickActivateRequests.status, "confirmed"), eq(quickActivateRequests.analyticsConsent, true),
    )).orderBy(desc(quickActivateRequests.confirmedAt), desc(quickActivateRequests.id)).limit(1);
    if (!rows.length) return;
    // One resident/property conversion is attributed to the latest confirmed
    // request only. This prevents an entitlement from being projected into
    // every historical funnel for the same dossier.
    const [row] = rows as QuickActivateRequest[];
    if (!row.confirmedAt) return;
    const now = new Date();
    const paid = await db.select({ id: billingEntitlements.id }).from(billingEntitlements)
      .innerJoin(billingBindings, and(eq(billingBindings.id, billingEntitlements.bindingId), eq(billingBindings.userId, input.userId), eq(billingBindings.propertyId, input.propertyId)))
      .innerJoin(billingInvoices, and(eq(billingInvoices.bindingId, billingBindings.id), eq(billingInvoices.invoiceId, billingEntitlements.invoiceId), eq(billingInvoices.state, "paid")))
      .where(and(eq(billingEntitlements.propertyId, input.propertyId), eq(billingEntitlements.active, true),
        // preparedAt is this schema's immutable binding creation timestamp.
        // A later renewal of a pre-existing contract is not a new conversion.
        gte(billingBindings.preparedAt, row.createdAt),
        gt(billingEntitlements.startsAt, row.confirmedAt), lte(billingEntitlements.startsAt, now), gt(billingEntitlements.endsAt, now))).limit(1);
    await projectRow(db, row, "passport_started");
    if (input.completenessScore === 100) await projectRow(db, row, "passport_completed");
    if (paid.length) {
      // Events stay PII-free: recover resident/property attribution through
      // their confirmed requests, including earlier funnels for this dossier.
      const attributed = await db.select({ id: acquisitionEvents.id }).from(acquisitionEvents)
        .innerJoin(quickActivateRequests, eq(quickActivateRequests.funnelId, acquisitionEvents.funnelId))
        .where(and(eq(acquisitionEvents.event, "subscription_started"),
          eq(quickActivateRequests.userId, input.userId), eq(quickActivateRequests.propertyId, input.propertyId))).limit(1);
      if (!attributed.length) await projectRow(db, row, "subscription_started");
    }
  } catch { /* Analytics projection is separate from rights and financial logic. */ }
}
