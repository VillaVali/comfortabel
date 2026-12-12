import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { adminFeatureStates, adminUserFeatureOverrides, auditLog, revocationRequests, users } from "../drizzle/schema";
import { ADMIN_FEATURES, isAdminFeatureKey } from "../shared/adminControl";
import { getDb } from "./db";
import { clientIp, writeCriticalAudit } from "./lib/audit";
import { TRPCError } from "@trpc/server";

export const adminFeatureInput = z.enum(ADMIN_FEATURES);
export const adminFeatureUpdateInput = z.object({ featureKey: adminFeatureInput, enabled: z.boolean() });
export const adminUserFeatureInput = z.object({ userId: z.number().int().positive(), featureKey: adminFeatureInput, enabled: z.boolean(), expiresAt: z.coerce.date().nullable().optional() });

type AdminContext = { user: { id: number }; req: Parameters<typeof clientIp>[0] };

export async function readFeatureDecision(userId: number, featureKey: string): Promise<boolean> {
  const db = await getDb();
  if (!db || !isAdminFeatureKey(featureKey)) return false;
  const now = new Date();
  const [global] = await db.select().from(adminFeatureStates).where(eq(adminFeatureStates.featureKey, featureKey)).limit(1);
  if (global && !global.enabled) return false;
  const [override] = await db.select().from(adminUserFeatureOverrides).where(and(eq(adminUserFeatureOverrides.userId, userId), eq(adminUserFeatureOverrides.featureKey, featureKey))).limit(1);
  if (override && (!override.expiresAt || override.expiresAt > now)) return override.enabled;
  return global?.enabled ?? false;
}

export async function getAdminOverview() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
  const [allUsers, features, recentAudit, erasureAuditRows, revocations, revocationAuditRows] = await Promise.all([
    db.select({ id: users.id, name: users.name, email: users.email, role: users.role, isActive: users.isActive, isFoundingMember: users.isFoundingMember, lastSignedIn: users.lastSignedIn, createdAt: users.createdAt }).from(users).orderBy(desc(users.createdAt)),
    db.select().from(adminFeatureStates),
    db.select({ id: auditLog.id, action: auditLog.action, createdAt: auditLog.createdAt }).from(auditLog).where(eq(auditLog.entityType, "admin_control")).orderBy(desc(auditLog.createdAt)).limit(50),
    db.select({ id: auditLog.id, actorUserId: auditLog.actorUserId, action: auditLog.action, entityId: auditLog.entityId, newValue: auditLog.newValue, createdAt: auditLog.createdAt }).from(auditLog).where(eq(auditLog.action, "privacy.customer_erasure")).orderBy(desc(auditLog.createdAt)).limit(50),
    db.select({ id: revocationRequests.id, reference: revocationRequests.reference, receivedAt: revocationRequests.receivedAt, status: revocationRequests.status, emailStatus: revocationRequests.emailStatus, emailSentAt: revocationRequests.emailSentAt, emailError: revocationRequests.emailError }).from(revocationRequests).orderBy(desc(revocationRequests.receivedAt)).limit(100),
    db.select({ id: auditLog.id, actorUserId: auditLog.actorUserId, action: auditLog.action, entityId: auditLog.entityId, newValue: auditLog.newValue, createdAt: auditLog.createdAt }).from(auditLog).where(eq(auditLog.entityType, "revocationRequest")).orderBy(desc(auditLog.createdAt)).limit(200),
  ]);
  const erasureAudit = erasureAuditRows.map((row) => {
    let details: Record<string, unknown> = {};
    try {
      const parsed = row.newValue ? JSON.parse(row.newValue) : {};
      if (parsed && typeof parsed === "object") details = parsed as Record<string, unknown>;
    } catch {
      details = { parseError: true };
    }
    const impact = details.impact && typeof details.impact === "object" ? details.impact as Record<string, unknown> : {};
    const verification = details.verification && typeof details.verification === "object" ? details.verification as Record<string, unknown> : null;
    return {
      id: row.id,
      actorUserId: row.actorUserId,
      customerId: row.entityId,
      createdAt: row.createdAt,
      status: details.erased === true ? "GESLAAGD" : "ONBEKEND",
      deleted: {
        customer: details.erased === true ? 1 : 0,
        properties: 0,
        invitations: 0,
        fileBytes: impact.fileBytesDeleted === true ? 1 : 0,
      },
      verification: verification ?? { status: "NIET_VASTGELEGD" },
      blockers: impact.backupStatus ? [String(impact.backupStatus)] : [],
    };
  });
  return { users: allUsers, features, recentAudit, erasureAudit, revocations, revocationAudits: revocationAuditRows };
}

export async function setGlobalFeature(input: z.infer<typeof adminFeatureUpdateInput>, ctx: AdminContext) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
  const [previous] = await db.select().from(adminFeatureStates).where(eq(adminFeatureStates.featureKey, input.featureKey)).limit(1);
  await db.insert(adminFeatureStates).values({ featureKey: input.featureKey, enabled: input.enabled, updatedBy: ctx.user.id }).onDuplicateKeyUpdate({ set: { enabled: input.enabled, updatedBy: ctx.user.id, updatedAt: new Date() } });
  await writeCriticalAudit(db, { actorUserId: ctx.user.id, action: "admin.feature.global", entityType: "admin_control", previousValue: previous ?? null, newValue: input, ipAddress: clientIp(ctx.req) });
  return { success: true } as const;
}

export async function setUserFeature(input: z.infer<typeof adminUserFeatureInput>, ctx: AdminContext) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
  if (input.userId === ctx.user.id && input.enabled === false) throw new TRPCError({ code: "BAD_REQUEST", message: "Deactiveer niet je eigen beheerstoegang via deze pilotfunctie." });
  const [target] = await db.select({ id: users.id, email: users.email }).from(users).where(eq(users.id, input.userId)).limit(1);
  if (!target) throw new TRPCError({ code: "NOT_FOUND", message: "Gebruiker niet gevonden." });
  const [previous] = await db.select().from(adminUserFeatureOverrides).where(and(eq(adminUserFeatureOverrides.userId, input.userId), eq(adminUserFeatureOverrides.featureKey, input.featureKey))).limit(1);
  await db.insert(adminUserFeatureOverrides).values({ userId: input.userId, featureKey: input.featureKey, enabled: input.enabled, expiresAt: input.expiresAt ?? null, updatedBy: ctx.user.id }).onDuplicateKeyUpdate({ set: { enabled: input.enabled, expiresAt: input.expiresAt ?? null, updatedBy: ctx.user.id, updatedAt: new Date() } });
  await writeCriticalAudit(db, { actorUserId: ctx.user.id, action: "admin.feature.user", entityType: "admin_control", entityId: input.userId, previousValue: previous ?? null, newValue: { ...input, targetEmail: target.email }, ipAddress: clientIp(ctx.req) });
  return { success: true } as const;
}
