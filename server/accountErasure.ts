import { and, desc, eq, inArray } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import {
  users, userProfile, consents, privacyRequests, privacyRequestEvents, customers, propertyMembers, properties,
  inspections, maintenanceIssues, maintenancePlanning, serviceRequests, documents, chatMessages, aiChatUsage,
  dossierNotes, zeroMeasurementRequests, changeRequests, creditAccounts, creditReservations, creditTransactions,
  invitations, emailLogs, referralCodes, notifications, propertyDataPoints, auditLog,
} from "../drizzle/schema";
import { getDb } from "./db";
import { clientIp, writeCriticalAudit } from "./lib/audit";

const PROVIDER_BLOCKERS = [
  "projectspecific provider-delete-attest ontbreekt",
  "backup/restore-reconciliatie is niet geattesteerd",
  "productie-erasure is niet vrijgegeven",
] as const;

type Actor = { id: number; role: string; openId?: string | null };
type RequestContext = { user: Actor; req: Parameters<typeof clientIp>[0] };

export function buildCustomerErasureVerification(input: {
  customerFound: boolean;
  propertyCount: number;
  invitationCount: number;
  auditPresent: boolean;
}) {
  return {
    status: !input.customerFound && input.propertyCount === 0 && input.invitationCount === 0 && input.auditPresent ? "PASSED" as const : "FAILED" as const,
    customerAbsent: !input.customerFound,
    unexpectedProperties: input.propertyCount,
    unexpectedInvitations: input.invitationCount,
    auditPresent: input.auditPresent,
  };
}

function configuredSuperadminIds() {
  return new Set((process.env.COMFORTABEL_SUPERADMIN_USER_IDS ?? "").split(",").map((value) => Number(value.trim())).filter((value) => Number.isInteger(value) && value > 0));
}

export function isConfiguredSuperadmin(user: Actor) {
  const ownerOpenId = process.env.OWNER_OPEN_ID;
  return user.role === "admin" && (configuredSuperadminIds().has(user.id) || Boolean(ownerOpenId && user.openId && user.openId === ownerOpenId));
}

export function assertConfiguredSuperadmin(user: Actor) {
  if (!isConfiguredSuperadmin(user)) throw new TRPCError({ code: "FORBIDDEN", message: "Superadmin-bevoegdheid is niet geconfigureerd." });
}

export async function accountErasureDryRun(email: string, ctx: RequestContext) {
  assertConfiguredSuperadmin(ctx.user);
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
  const normalized = email.trim().toLowerCase();
  const [user] = await db.select({ id: users.id, email: users.email, name: users.name, isActive: users.isActive }).from(users).where(eq(users.email, normalized)).limit(1);
  if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "Account niet gevonden." });

  const [customerRows, membershipRows, profileRows, consentRows, requestRows, notificationRows, noteRows, creditRows] = await Promise.all([
    db.select({ id: customers.id }).from(customers).where(eq(customers.userId, user.id)),
    db.select({ id: propertyMembers.id, propertyId: propertyMembers.propertyId, status: propertyMembers.status, userId: propertyMembers.userId }).from(propertyMembers).where(eq(propertyMembers.userId, user.id)),
    db.select({ id: userProfile.id }).from(userProfile).where(eq(userProfile.userId, user.id)),
    db.select({ id: consents.id }).from(consents).where(eq(consents.userId, user.id)),
    db.select({ id: privacyRequests.id, kind: privacyRequests.kind }).from(privacyRequests).where(eq(privacyRequests.requesterUserId, user.id)),
    db.select({ id: notifications.id }).from(notifications).where(eq(notifications.userId, user.id)),
    db.select({ id: dossierNotes.id, propertyId: dossierNotes.propertyId }).from(dossierNotes).where(eq(dossierNotes.userId, user.id)),
    db.select({ id: creditAccounts.id }).from(creditAccounts).where(eq(creditAccounts.userId, user.id)),
  ]);
  const customerIds = customerRows.map((row) => row.id);
  const customerProperties = customerIds.length ? await db.select({ id: properties.id }).from(properties).where(inArray(properties.customerId, customerIds)) : [];
  const propertyIds = Array.from(new Set([...membershipRows.map((row) => row.propertyId), ...customerProperties.map((row) => row.id)]));
  const [propertyRows, allMembers, inspectionRows, issueRows, planningRows, serviceRows, documentRows, chatRows, usageRows, changeRows, zeroRows, datapointRows, invitationRows, emailRows, referralRows, reservationRows, transactionRows, privacyEventRows] = await Promise.all([
    propertyIds.length ? db.select({ id: properties.id, customerId: properties.customerId }).from(properties).where(inArray(properties.id, propertyIds)) : [],
    propertyIds.length ? db.select({ id: propertyMembers.id, propertyId: propertyMembers.propertyId, userId: propertyMembers.userId, status: propertyMembers.status }).from(propertyMembers).where(inArray(propertyMembers.propertyId, propertyIds)) : [],
    propertyIds.length ? db.select({ id: inspections.id }).from(inspections).where(inArray(inspections.propertyId, propertyIds)) : [],
    propertyIds.length ? db.select({ id: maintenanceIssues.id }).from(maintenanceIssues).where(inArray(maintenanceIssues.propertyId, propertyIds)) : [],
    propertyIds.length ? db.select({ id: maintenancePlanning.id }).from(maintenancePlanning).where(inArray(maintenancePlanning.propertyId, propertyIds)) : [],
    propertyIds.length ? db.select({ id: serviceRequests.id }).from(serviceRequests).where(inArray(serviceRequests.propertyId, propertyIds)) : [],
    propertyIds.length ? db.select({ id: documents.id, fileKey: documents.fileKey }).from(documents).where(inArray(documents.propertyId, propertyIds)) : [],
    propertyIds.length ? db.select({ id: chatMessages.id }).from(chatMessages).where(and(inArray(chatMessages.propertyId, propertyIds), eq(chatMessages.userId, user.id))) : [],
    db.select({ id: aiChatUsage.id }).from(aiChatUsage).where(eq(aiChatUsage.userId, user.id)),
    propertyIds.length ? db.select({ id: changeRequests.id }).from(changeRequests).where(and(inArray(changeRequests.propertyId, propertyIds), eq(changeRequests.requestedBy, user.id))) : [],
    db.select({ id: zeroMeasurementRequests.id }).from(zeroMeasurementRequests).where(eq(zeroMeasurementRequests.userId, user.id)),
    propertyIds.length ? db.select({ id: propertyDataPoints.id }).from(propertyDataPoints).where(inArray(propertyDataPoints.propertyId, propertyIds)) : [],
    customerIds.length ? db.select({ id: invitations.id }).from(invitations).where(inArray(invitations.customerId, customerIds)) : [],
    db.select({ id: emailLogs.id }).from(emailLogs).where(eq(emailLogs.userId, user.id)),
    db.select({ id: referralCodes.id }).from(referralCodes).where(eq(referralCodes.userId, user.id)),
    db.select({ id: creditReservations.id }).from(creditReservations).where(eq(creditReservations.userId, user.id)),
    db.select({ id: creditTransactions.id }).from(creditTransactions).where(eq(creditTransactions.userId, user.id)),
    requestRows.length ? db.select({ id: privacyRequestEvents.id }).from(privacyRequestEvents).where(inArray(privacyRequestEvents.privacyRequestId, requestRows.map((row) => row.id))) : [],
  ]);
  const sharedPropertyIds = propertyIds.filter((propertyId) => allMembers.some((member) => member.propertyId === propertyId && member.userId !== user.id && member.status === "active"));
  const exclusivePropertyIds = propertyIds.filter((propertyId) => !sharedPropertyIds.includes(propertyId));
  const planId = `ERASURE-DRYRUN-${user.id}-${Date.now()}`;
  const result = {
    planId, user: { id: user.id, email: user.email, name: user.name, isActive: user.isActive }, scope: "account_plus_exclusive_property_and_dossier",
    counts: { users: 1, customers: customerRows.length, profiles: profileRows.length, consents: consentRows.length, privacyRequests: requestRows.length, privacyRequestEvents: privacyEventRows.length, memberships: membershipRows.length, properties: propertyRows.length, exclusiveProperties: exclusivePropertyIds.length, sharedProperties: sharedPropertyIds.length, inspections: inspectionRows.length, maintenanceIssues: issueRows.length, maintenancePlanning: planningRows.length, serviceRequests: serviceRows.length, documents: documentRows.length, fileBytesCandidates: documentRows.filter((row) => Boolean(row.fileKey)).length, chats: chatRows.length, aiUsage: usageRows.length, notes: noteRows.length, changeRequests: changeRows.length, zeroMeasurements: zeroRows.length, propertyDataPoints: datapointRows.length, invitations: invitationRows.length, notifications: notificationRows.length, emailLogs: emailRows.length, referralCodes: referralRows.length, creditAccounts: creditRows.length, creditReservations: reservationRows.length, creditTransactions: transactionRows.length },
    sharedPropertyIds, exclusivePropertyIds,
    retained: ["privacy/audit metadata voor wettelijke verantwoording", "provider- en backupmetadata"],
    blocked: PROVIDER_BLOCKERS,
    storage: { integration: "Manus Forge storage", fileDelete: "not implemented/attested" },
    payments: "Geen aparte betaal- of abonnementstabellen in het actuele schema; statusvelden staan op users/customers/properties.",
    executionReady: false, dryRunOnly: true,
  };
  const dbForAudit = db as any;
  await writeCriticalAudit(dbForAudit, { actorUserId: ctx.user.id, action: "privacy.erasure.dry_run", entityType: "user", entityId: user.id, newValue: { planId, scope: result.scope, counts: result.counts, sharedPropertyIds, executionReady: false }, ipAddress: clientIp(ctx.req) });
  return result;
}

export async function executeAccountErasure(_planId: string, _confirmation: string, ctx: RequestContext) {
  assertConfiguredSuperadmin(ctx.user);
  throw new TRPCError({ code: "PRECONDITION_FAILED", message: `Productie-erasure blijft geblokkeerd: ${PROVIDER_BLOCKERS.join("; ")}.` });
}

/**
 * Narrow exception for an orphan customer row with no user, property or invite
 * relation. This deliberately does not erase accounts, files, properties or
 * provider data and is re-checked inside the transaction before deletion.
 */
export async function executeStandaloneCustomerErasure(customerId: number, confirmation: string, ctx: RequestContext) {
  assertConfiguredSuperadmin(ctx.user);
  if (confirmation !== "CUSTOMER-ERASURE-CONFIRM") {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Customer-erasurebevestiging ontbreekt." });
  }

  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

  return db.transaction(async (tx) => {
    const [customer] = await tx
      .select({ id: customers.id, userId: customers.userId, type: customers.type, isActive: customers.isActive })
      .from(customers)
      .where(eq(customers.id, customerId))
      .limit(1);
    if (!customer) throw new TRPCError({ code: "NOT_FOUND", message: "Klantrecord niet gevonden." });
    if (customer.userId !== null) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Customer-record heeft een gekoppeld gebruikersaccount; standalone erasure geweigerd." });
    }

    const [propertyRows, invitationRows] = await Promise.all([
      tx.select({ id: properties.id }).from(properties).where(eq(properties.customerId, customerId)),
      tx.select({ id: invitations.id }).from(invitations).where(eq(invitations.customerId, customerId)),
    ]);
    if (propertyRows.length || invitationRows.length) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Customer-record heeft gekoppelde woningen of uitnodigingen; standalone erasure geweigerd." });
    }

    const impact = {
      customerId,
      userId: null,
      properties: propertyRows.length,
      invitations: invitationRows.length,
      fileBytesDeleted: false,
      providerData: "not_applicable_no_file_or_user_relation",
      backupStatus: "database-provider-backup-retention_not_independently_verified",
    } as const;
    await writeCriticalAudit(tx, {
      actorUserId: ctx.user.id,
      action: "privacy.customer_erasure",
      entityType: "customer",
      entityId: customerId,
      previousValue: { type: customer.type, isActive: customer.isActive, impact },
      newValue: { erased: true, scope: "standalone_customer_only", impact },
      ipAddress: clientIp(ctx.req),
    });
    await tx.delete(customers).where(eq(customers.id, customerId));

    const [remainingCustomer] = await tx
      .select({ id: customers.id })
      .from(customers)
      .where(eq(customers.id, customerId))
      .limit(1);
    const [remainingProperty] = await tx
      .select({ id: properties.id })
      .from(properties)
      .where(eq(properties.customerId, customerId))
      .limit(1);
    const [remainingInvitation] = await tx
      .select({ id: invitations.id })
      .from(invitations)
      .where(eq(invitations.customerId, customerId))
      .limit(1);
    const [erasureAudit] = await tx
      .select({ id: auditLog.id })
      .from(auditLog)
      .where(and(
        eq(auditLog.action, "privacy.customer_erasure"),
        eq(auditLog.entityType, "customer"),
        eq(auditLog.entityId, customerId),
        eq(auditLog.actorUserId, ctx.user.id),
      ))
      .orderBy(desc(auditLog.createdAt))
      .limit(1);
    const verification = buildCustomerErasureVerification({
      customerFound: Boolean(remainingCustomer),
      propertyCount: remainingProperty ? 1 : 0,
      invitationCount: remainingInvitation ? 1 : 0,
      auditPresent: Boolean(erasureAudit),
    });
    if (verification.status !== "PASSED" || !erasureAudit) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Eindverificatie van customer-erasure mislukt; transactie teruggedraaid." });
    }
    await tx
      .update(auditLog)
      .set({ newValue: JSON.stringify({ erased: true, scope: "standalone_customer_only", impact, verification }) })
      .where(eq(auditLog.id, erasureAudit.id));

    return {
      success: true as const,
      customerId,
      deleted: { customer: 1, properties: 0, invitations: 0, fileBytes: 0 },
      retained: ["kritiek auditrecord"],
      providerStatus: "not_applicable_no_file_or_user_relation",
      backupStatus: "database-provider-backup-retention_not_independently_verified",
      verification,
    };
  });
}
