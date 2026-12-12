import { and, eq, inArray } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import {
  aiChatUsage,
  chatMessages,
  changeRequests,
  consents,
  customers,
  documents,
  dossierNotes,
  emailLogs,
  invitations,
  moneybirdContactLinks,
  notifications,
  passwordResetTokens,
  privacyRequestEvents,
  privacyRequests,
  properties,
  propertyMembers,
  referralCodes,
  userProfile,
  users,
  zeroMeasurementRequests,
} from "../drizzle/schema";
import { writeCriticalAudit } from "./lib/audit";
import { recordPrivacyErasureIntent } from "./privacyRestore";
import { quickActivateRequests } from "../drizzle/quickActivateSchema";
import { canUserAccessProperty } from "./lib/membership";

export const PRIVACY_REQUEST_KINDS = [
  "access",
  "rectification",
  "restriction",
  "portability",
  "account_stop",
  "erasure",
] as const;

export type PrivacyRequestKind = (typeof PRIVACY_REQUEST_KINDS)[number];
export const ACCOUNT_RETENTION_DAYS = 90;

export function retentionDeadline(createdAt: Date, retentionDays = ACCOUNT_RETENTION_DAYS): Date {
  const deadline = new Date(createdAt);
  deadline.setUTCDate(deadline.getUTCDate() + retentionDays);
  return deadline;
}

export function isRetentionDue(createdAt: Date, now = new Date(), retentionDays = ACCOUNT_RETENTION_DAYS): boolean {
  return retentionDeadline(createdAt, retentionDays).getTime() <= now.getTime();
}

const OPEN_STATUSES = ["submitted", "identity_verified", "in_review", "blocked_storage"] as const;

function requestStateFor(kind: PrivacyRequestKind) {
  // Actual erasure remains deliberately blocked until byte deletion from object
  // storage is provider-attested and operationally validated.
  return kind === "erasure" ? "blocked_storage" as const : "submitted" as const;
}

function redactedCaseMetadata(kind: PrivacyRequestKind) {
  return JSON.stringify({ kind, source: "authenticated_self_service" });
}

export async function createPrivacyRequest(
  db: any,
  input: { requesterUserId: number; kind: PrivacyRequestKind; note?: string | null; actorIp?: string | null },
) {
  // Authenticated self-service parent supplies ctx.user.id. The external intent
  // is fsync'd and independently anchored BEFORE any destructive appDB change.
  // Missing/corrupt/unanchored journal must never turn blocked_storage into PASS.
  if (input.kind === "erasure") {
    try { await recordPrivacyErasureIntent(input.requesterUserId); }
    catch {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Een geverifieerd extern wisjournal is vereist; wissen blijft geblokkeerd." });
    }
  }
  return db.transaction(async (tx: any) => {
    const existing = await tx
      .select({ id: privacyRequests.id, status: privacyRequests.status })
      .from(privacyRequests)
      .where(and(
        eq(privacyRequests.requesterUserId, input.requesterUserId),
        eq(privacyRequests.kind, input.kind),
        inArray(privacyRequests.status, [...OPEN_STATUSES]),
      ))
      .limit(1);

    if (existing[0]) return { id: existing[0].id, status: existing[0].status, replayed: true };

    const status = requestStateFor(input.kind);
    const inserted = await tx.insert(privacyRequests).values({
      requesterUserId: input.requesterUserId,
      kind: input.kind,
      status,
      requestNote: input.note?.trim().slice(0, 500) || null,
      resolutionCode: input.kind === "erasure" ? "STORAGE_ERASURE_UNVERIFIED" : null,
    });
    const requestId = Number(inserted[0].insertId);

    await tx.insert(privacyRequestEvents).values({
      privacyRequestId: requestId,
      actorUserId: input.requesterUserId,
      eventCode: input.kind === "erasure" ? "storage_erasure_blocked" : "request_submitted",
      redactedMetadata: redactedCaseMetadata(input.kind),
    });

    if (input.kind === "account_stop") {
      await tx.update(users).set({ isActive: false }).where(eq(users.id, input.requesterUserId));
      await tx
        .update(propertyMembers)
        .set({ status: "revoked" })
        .where(and(eq(propertyMembers.userId, input.requesterUserId), eq(propertyMembers.status, "active")));
      await tx
        .update(privacyRequests)
        .set({ status: "completed", completedAt: new Date(), resolutionCode: "ACCOUNT_ACCESS_STOPPED" })
        .where(eq(privacyRequests.id, requestId));
      await tx.insert(privacyRequestEvents).values({
        privacyRequestId: requestId,
        actorUserId: input.requesterUserId,
        eventCode: "account_access_stopped",
        redactedMetadata: JSON.stringify({ memberships: "revoked", signIn: "disabled" }),
      });
    }

    await writeCriticalAudit(tx, {
      actorUserId: input.requesterUserId,
      action: input.kind === "account_stop" ? "privacy.account_stop" : "privacy.request.create",
      entityType: "privacyRequest",
      entityId: requestId,
      newValue: { kind: input.kind, status },
      ipAddress: input.actorIp ?? null,
    });

    return { id: requestId, status: input.kind === "account_stop" ? "completed" : status, replayed: false };
  });
}

export async function listMyPrivacyRequests(db: any, requesterUserId: number) {
  return db
    .select({
      id: privacyRequests.id,
      kind: privacyRequests.kind,
      status: privacyRequests.status,
      resolutionCode: privacyRequests.resolutionCode,
      createdAt: privacyRequests.createdAt,
      updatedAt: privacyRequests.updatedAt,
      completedAt: privacyRequests.completedAt,
    })
    .from(privacyRequests)
    .where(eq(privacyRequests.requesterUserId, requesterUserId))
    .orderBy(privacyRequests.createdAt);
}

/** Structured export of all application-database data linked to the requester. */
export async function exportMyPrivacyData(db: any, requesterUserId: number) {
  const [user] = await db.select().from(users).where(eq(users.id, requesterUserId)).limit(1);
  if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "Gebruiker niet gevonden." });

  const activationRequests = await db.select({
    id: quickActivateRequests.id, firstName: quickActivateRequests.firstName, lastName: quickActivateRequests.lastName,
    email: quickActivateRequests.email, address: quickActivateRequests.addressJson,
    privacyVersion: quickActivateRequests.privacyVersion, termsVersion: quickActivateRequests.termsVersion,
    termsAcceptedAt: quickActivateRequests.termsAcceptedAt, followupConsent: quickActivateRequests.followupConsent,
    analyticsConsent: quickActivateRequests.analyticsConsent, mode: quickActivateRequests.mode,
    status: quickActivateRequests.status, deliveryStatus: quickActivateRequests.deliveryStatus,
    confirmedAt: quickActivateRequests.confirmedAt, expiresAt: quickActivateRequests.expiresAt, createdAt: quickActivateRequests.createdAt,
  }).from(quickActivateRequests).where(and(
    eq(quickActivateRequests.userId, requesterUserId), eq(quickActivateRequests.pilotLedger, false),
  ));

  const [profile, consentRows, requestRows, customerRows, membershipRows, chatRows, usageRows, contactLinks] = await Promise.all([
    db.select().from(userProfile).where(eq(userProfile.userId, requesterUserId)),
    db.select().from(consents).where(eq(consents.userId, requesterUserId)),
    db.select().from(privacyRequests).where(eq(privacyRequests.requesterUserId, requesterUserId)),
    db.select().from(customers).where(eq(customers.userId, requesterUserId)),
    db.select().from(propertyMembers).where(eq(propertyMembers.userId, requesterUserId)),
    db.select().from(chatMessages).where(eq(chatMessages.userId, requesterUserId)),
    db.select().from(aiChatUsage).where(eq(aiChatUsage.userId, requesterUserId)),
    db.select({ administrationId: moneybirdContactLinks.administrationId,
      externalCustomerId: moneybirdContactLinks.externalCustomerId, providerContactId: moneybirdContactLinks.providerContactId,
      status: moneybirdContactLinks.status, linkedAt: moneybirdContactLinks.linkedAt, createdAt: moneybirdContactLinks.createdAt,
    }).from(moneybirdContactLinks).where(eq(moneybirdContactLinks.userId, requesterUserId)),
  ]);

  const customerIds = customerRows.map((row: { id: number }) => row.id);
  const memberPropertyIds = membershipRows.map((row: { propertyId: number }) => row.propertyId);
  const membershipProperties = memberPropertyIds.length
    ? await db.select().from(properties).where(inArray(properties.id, memberPropertyIds))
    : [];
  const customerProperties = customerIds.length
    ? await db.select().from(properties).where(inArray(properties.customerId, customerIds))
    : [];
  const propertyRows = Array.from(new Map(
    [...membershipProperties, ...customerProperties].map((property: typeof properties.$inferSelect) => [property.id, property]),
  ).values());
  // A pending/revoked claim must not become an alternate dossier-download path.
  const access = await Promise.all(propertyRows.map(property => canUserAccessProperty(db, { id: requesterUserId, role: user.role }, property.id)));
  const accessibleProperties = propertyRows.filter((_property, index) => access[index]);
  const propertyIds = accessibleProperties.map((property: typeof properties.$inferSelect) => property.id);
  const documentRows = propertyIds.length
    ? await db.select().from(documents).where(inArray(documents.propertyId, propertyIds))
    : [];

  return {
    exportedAt: new Date().toISOString(),
    format: "comfortabel-privacy-export-v1",
    user: Object.fromEntries(Object.entries(user).filter(([key]) => key !== "passwordHash")),
    profile,
    consents: consentRows,
    privacyRequests: requestRows,
    quickActivateRequests: activationRequests,
    customers: customerRows,
    memberships: membershipRows,
    properties: accessibleProperties,
    chatMessages: chatRows,
    aiChatUsage: usageRows,
    moneybirdContacts: contactLinks,
    files: documentRows.map((document: typeof documents.$inferSelect) => ({
      id: document.id,
      propertyId: document.propertyId,
      inspectionId: document.inspectionId,
      inspectionItemId: document.inspectionItemId,
      title: document.title,
      mimeType: document.mimeType,
      createdAt: document.createdAt,
      fileKey: document.fileKey,
      fileUrl: document.fileUrl,
      bytesIncluded: false,
      status: "FILE_BYTES_NOT_EXPORTED_PROVIDER_CONTRACT_REQUIRED",
    })),
    fileExport: {
      complete: documentRows.length === 0,
      bytesIncluded: false,
      blockedReason: documentRows.length === 0
        ? null
        : "De opslagprovider biedt geen geauthenticeerde export/download-API voor bestandbytes.",
    },
  };
}

/** Lists due account-stop cases; execution remains blocked until storage/back-up deletion is attested. */
export async function listRetentionCandidates(db: any, now = new Date()) {
  const stopped = await db.select({
    id: privacyRequests.id,
    requesterUserId: privacyRequests.requesterUserId,
    createdAt: privacyRequests.createdAt,
    status: privacyRequests.status,
  }).from(privacyRequests).where(and(
    eq(privacyRequests.kind, "account_stop"),
    eq(privacyRequests.status, "completed"),
  ));

  return stopped
    .filter((request: { createdAt: Date }) => isRetentionDue(new Date(request.createdAt), now))
    .map((request: { id: number; requesterUserId: number; createdAt: Date }) => ({
      ...request,
      retentionUntil: retentionDeadline(new Date(request.createdAt)),
      action: "BLOCKED_UNTIL_STORAGE_AND_BACKUP_DELETION_ATTESTED",
    }));
}

export async function adminTransitionPrivacyRequest(
  db: any,
  input: { requestId: number; actorUserId: number; nextStatus: "identity_verified" | "in_review" | "rejected" | "cancelled"; actorIp?: string | null },
) {
  return db.transaction(async (tx: any) => {
    const [request] = await tx.select().from(privacyRequests).where(eq(privacyRequests.id, input.requestId)).limit(1);
    if (!request) throw new TRPCError({ code: "NOT_FOUND" });
    if (!["submitted", "identity_verified", "in_review"].includes(request.status)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Dit privacyverzoek heeft geen geldige overgang." });
    }
    await tx.update(privacyRequests).set({
      status: input.nextStatus,
      handledByUserId: input.actorUserId,
      verifiedAt: input.nextStatus === "identity_verified" ? new Date() : request.verifiedAt,
      resolutionCode: input.nextStatus === "rejected" ? "REQUEST_REJECTED" : request.resolutionCode,
    }).where(eq(privacyRequests.id, request.id));
    await tx.insert(privacyRequestEvents).values({
      privacyRequestId: request.id,
      actorUserId: input.actorUserId,
      eventCode: `status_${input.nextStatus}`,
      redactedMetadata: JSON.stringify({ previousStatus: request.status }),
    });
    await writeCriticalAudit(tx, {
      actorUserId: input.actorUserId,
      action: "privacy.request.transition",
      entityType: "privacyRequest",
      entityId: request.id,
      previousValue: { status: request.status },
      newValue: { status: input.nextStatus },
      ipAddress: input.actorIp ?? null,
    });
    return { success: true };
  });
}

/** Erasure stays blocked until provider byte deletion and back-up retention are proven. */
export const PRIVACY_ERASURE_BLOCKED_TABLES = [
  customers,
  userProfile,
  consents,
  passwordResetTokens,
] as const;

/**
 * Removes only direct, non-address-bound data for a fictitious account in the
 * isolated loopback test database. This is deliberately not wired to a router:
 * provider-backed file deletion, backups and legal retention still prevent a
 * production erasure release.
 */
export async function eraseSyntheticAccountData(db: any, userId: number) {
  if (process.env.NODE_ENV !== "test" || process.env.TEST_ISOLATED !== "true") {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Synthetische erasure is niet beschikbaar in productie." });
  }
  const databaseUrl = process.env.DATABASE_URL ?? "";
  let host = "";
  try { host = new URL(databaseUrl).hostname; } catch { /* handled below */ }
  if (!new Set(["127.0.0.1", "localhost", "::1"]).has(host)) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Synthetische erasure vereist een loopback-testdatabase." });
  }
  if (process.env.COMFORTABEL_SYNTHETIC_ERASURE !== "enabled") {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Synthetische erasure is niet expliciet geactiveerd." });
  }

  return db.transaction(async (tx: any) => {
    const [user] = await tx.select({ id: users.id, email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
    if (!user || !/@synthetisch\.invalid$/i.test(String(user.email))) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Alleen een fictief synthetisch account mag worden verwerkt." });
    }

    const anonEmail = `deleted-${userId}-${Date.now()}@deleted.invalid`;
    const [customerRows, memberRows, documentRows] = await Promise.all([
      tx.select({ id: customers.id }).from(customers).where(eq(customers.userId, userId)),
      tx.select({ id: propertyMembers.id }).from(propertyMembers).where(eq(propertyMembers.userId, userId)),
      tx.select({ id: documents.id }).from(documents).where(eq(documents.uploadedBy, userId)),
    ]);

    await tx.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, userId));
    await tx.delete(chatMessages).where(eq(chatMessages.userId, userId));
    await tx.delete(aiChatUsage).where(eq(aiChatUsage.userId, userId));
    await tx.delete(emailLogs).where(eq(emailLogs.userId, userId));
    await tx.delete(referralCodes).where(eq(referralCodes.userId, userId));
    await tx.delete(notifications).where(eq(notifications.userId, userId));
    await tx.delete(dossierNotes).where(eq(dossierNotes.userId, userId));
    await tx.delete(userProfile).where(eq(userProfile.userId, userId));
    await tx.delete(zeroMeasurementRequests).where(eq(zeroMeasurementRequests.userId, userId));
    await tx.delete(changeRequests).where(eq(changeRequests.requestedBy, userId));
    await tx.delete(invitations).where(eq(invitations.invitedBy, userId));
    await tx.delete(propertyMembers).where(eq(propertyMembers.userId, userId));
    await tx.update(customers).set({
      userId: null,
      firstName: null,
      lastName: null,
      companyName: null,
      email: anonEmail,
      phone: null,
      notes: null,
      isActive: false,
    }).where(eq(customers.userId, userId));
    await tx.update(users).set({
      openId: null,
      name: "Verwijderde synthetische gebruiker",
      email: anonEmail,
      loginMethod: null,
      passwordHash: null,
      isActive: false,
      isFoundingMember: false,
      onboardingCompletedAt: null,
      lastSignedIn: null,
    }).where(eq(users.id, userId));

    await writeCriticalAudit(tx, {
      actorUserId: userId,
      action: "privacy.synthetic_erasure",
      entityType: "user",
      entityId: userId,
      newValue: {
        directUserDataDeleted: true,
        customerRecordsAnonymized: customerRows.length,
        membershipsDeleted: memberRows.length,
        fileMetadataRetained: documentRows.length,
        fileBytesDeleted: false,
        legalAuditAndPrivacyCaseRetained: true,
      },
    });

    return {
      userId,
      directUserDataDeleted: true,
      customerRecordsAnonymized: customerRows.length,
      membershipsDeleted: memberRows.length,
      fileMetadataRetained: documentRows.length,
      fileBytesDeleted: false,
      legalAuditAndPrivacyCaseRetained: true,
      releaseStatus: "SYNTHETIC_ONLY_PROVIDER_ERASURE_STILL_REQUIRED" as const,
    };
  });
}
