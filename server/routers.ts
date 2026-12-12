import { initTRPC, TRPCError } from "@trpc/server";
import bcrypt from "bcryptjs";
import superjson from "superjson";
import { z } from "zod";
import { TrpcContext, COOKIE_NAME } from "./context";
import { PLAN_FEATURES, SUBSCRIPTION_LABELS, SUBSCRIPTION_PRICES, SUBSCRIPTION_DESCRIPTIONS, type SubscriptionTier } from "../shared/const";
import { getDb } from "./db";
import {
  users,
  customers,
  properties,
  inspections,
  inspectionItems,
  maintenanceIssues,
  maintenancePlanning,
  documents,
  invitations,
  propertyMembers,
  changeRequests,
  userProfile,
  zeroMeasurementRequests,
  serviceRequests,
  privacyRequests,
  paymentCheckoutRequests,
  subscriptions,
  subscriptionAuditEvents,
  founding100Leads,
} from "../drizzle/schema";
import { sendInvitationEmail, sendPortalAccessEmail } from "./email";
import { toClientInspection } from "../shared/inspectionVisibility";
import { notifyOwner } from "./_core/notification";
import { eq, desc, and, asc, inArray } from "drizzle-orm";
import {
  normalizeAddressKey,
  canMutateField,
  requiresChangeRequest,
  fieldCategory,
  isValidDutchPostalCode,
  normalizeDutchPostalCode,
  calculateCompleteness,
  type AccountRole,
} from "./lib/passport";
import { canUserAccessProperty, getMembership, assertPropertyAccess } from "./lib/membership";
import { createOrClaimPassport } from "./passportCreateOrClaim";
import { retryQuickActivateTransaction } from "./quickActivateService";
import { projectAcquisitionMilestones } from "./acquisitionLifecycle";
import { writeAudit, writeCriticalAudit, clientIp } from "./lib/audit";
import { validateMaintenanceLifecycle, type MaintenanceStatus } from "../shared/maintenanceLifecycle";
import { syncNewProperty, syncPropertyDataPoints } from "./lib/datapoints";
import { ACTIVE_SERVICE_REQUEST_STATUSES, canRequestHelpForIssue, normalizeServiceRequestNote } from "../shared/serviceRequestRules";
import { invoercentrumRouter } from "./invoercentrum";
import { inspectionWorkflowRouter } from "./inspectionWorkflowRouter";
import { guardLegacyInspectionRoute, filterLegacyInspectionRows } from "./inspectionWorkflow";
import { scoreReportRouter } from "./scoreReportRouter";
import {
  assertFutureEntityTransitionDisabled,
  ensureLegalDraftRegistry,
  legalRegistryStatus,
} from "./legalRegistry";
import { assertCapabilityOpen, isLimitedReleaseActiveFor, ReleaseGateError } from "./featureGates";
import { getCreditSummary, listCreditHistory } from "./credits";
import { adminFeatureUpdateInput, adminUserFeatureInput, getAdminOverview, setGlobalFeature, setUserFeature } from "./adminControl";
import { accountErasureDryRun, executeAccountErasure, executeStandaloneCustomerErasure } from "./accountErasure";
import { cancelMoneybirdProviderSubscription, createMoneybirdCheckoutRequest, linkMoneybirdSubscription, moneybirdPilotReady, resolveMoneybirdCheckoutCustomer, verifyMoneybirdNativeCheckout } from "./moneybird";
import { getMoneybirdContactStatus, moneybirdContactProvisioningEnabled, processMoneybirdContact } from "./moneybirdContacts";
import { decideServiceArea, serviceAreaUserMessage } from "../shared/serviceArea";
import {
  availabilityTransition,
  capacityReviewTransition,
  paymentRequestTransition,
  schedulingTransition,
  ZeroMeasurementWorkflowError,
} from "./zeroMeasurementWorkflow";
import { canRequestSubscriptionCancellation, cancellationCorrelationKey, cancellationProviderActionRequired } from "./subscriptionCancellation";
import {
  bindWoningPaspoortAcceptanceIdentity,
  isWoningPaspoortAcceptanceActive,
  isWoningPaspoortAcceptanceRecipient,
  reserveWoningPaspoortAcceptanceAction,
  releaseWoningPaspoortAcceptanceReservation,
  WONINGPASPOORT_ACCEPTANCE_TOKEN_MS,
} from "./woningPaspoortAcceptance";

/**
 * Single activation boundary for every route that can give a customer login
 * access to a customer record or property. Without a customer e-mail scope the
 * closed gate can never be passed; with one, only the active limited synthetic
 * test release (VV7-LR-02) can match.
 */
function assertCustomerActivationOpen(customerEmail?: string | null): void {
  try {
    assertCapabilityOpen(
      "customer_activation",
      customerEmail ? { capability: "customer_activation", customerEmail } : undefined,
    );
  } catch (error) {
    const message = error instanceof ReleaseGateError ? error.message : "Klantactivatie is tijdelijk niet beschikbaar.";
    throw new TRPCError({ code: "PRECONDITION_FAILED", message });
  }
}
import {
  PRIVACY_REQUEST_KINDS,
  adminTransitionPrivacyRequest,
  createPrivacyRequest,
  exportMyPrivacyData,
  listMyPrivacyRequests,
  listRetentionCandidates,
} from "./privacy";
import { getProfileBDemoJourney } from "./profileBDemo";
import { revertHistoricalImportRun, runHistoricalImport } from "./historicalImport";

import { billingV2Enabled } from "./billingPolicy";
import { billingAccountReady, requestBillingCancellation, executeBillingCancellation, approveBillingRecovery, runBillingBatch, projectBillingProperties, isBillingSubscription } from "./billingIntegration";

const t = initTRPC.context<TrpcContext>().create({ transformer: superjson });

const publicProcedure = t.procedure;
const protectedProcedure = t.procedure.use(({ ctx, next }) => {
  if (!ctx.user) throw new TRPCError({ code: "UNAUTHORIZED" });
  return next({ ctx: { ...ctx, user: ctx.user } });
});
const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
  return next({ ctx });
});
// Staff = admin | manager | comfortabel_employee (support/administration access).
const staffProcedure = protectedProcedure.use(({ ctx, next }) => {
  const r = ctx.user.role;
  if (r !== "admin" && r !== "manager" && r !== "comfortabel_employee") {
    throw new TRPCError({ code: "FORBIDDEN" });
  }
  return next({ ctx });
});
// Manager = admin | manager. Only these may write Category A/B fields directly and manage users.
const managerProcedure = protectedProcedure.use(({ ctx, next }) => {
  const r = ctx.user.role;
  if (r !== "admin" && r !== "manager") {
    throw new TRPCError({ code: "FORBIDDEN" });
  }
  return next({ ctx });
});
// Field category classification lives in ./lib/passport (single source of truth,
// shared with unit tests). Use fieldCategory(field) below.

/**
 * Returns the passport IDs a customer account may see in list projections.
 *
 * propertyMembers is the authoritative access model. The legacy customer link
 * is retained only for properties with no membership row at all, so a pending
 * or revoked membership can never fall back to legacy access.
 */
async function visiblePropertyIdsForUser(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  userId: number,
): Promise<number[]> {
  const membershipRows = await db
    .select({
      propertyId: propertyMembers.propertyId,
      role: propertyMembers.role,
      status: propertyMembers.status,
    })
    .from(propertyMembers)
    .where(eq(propertyMembers.userId, userId));

  const propertyIdsWithMembership = new Set(membershipRows.map((row) => row.propertyId));
  const visible = new Set(
    membershipRows
      .filter((row) => row.status === "active" && row.role !== "pending_applicant")
      .map((row) => row.propertyId),
  );

  // Compatibility bridge: only a customer with no membership row for a
  // property can receive its legacy customerId-based visibility.
  const legacyCustomers = await db
    .select({ id: customers.id })
    .from(customers)
    .where(eq(customers.userId, userId));
  for (const customer of legacyCustomers) {
    const legacyProperties = await db
      .select({ id: properties.id })
      .from(properties)
      .where(eq(properties.customerId, customer.id));
    for (const property of legacyProperties) {
      if (!propertyIdsWithMembership.has(property.id)) visible.add(property.id);
    }
  }

  return Array.from(visible);
}

// ─── Auth router ──────────────────────────────────────────────────────────────

const authRouter = t.router({
  me: publicProcedure.query(({ ctx }) => ctx.user),
  logout: publicProcedure.mutation(({ ctx }) => {
    const isSecure = ctx.req.headers["x-forwarded-proto"] === "https" || ctx.req.protocol === "https";
    ctx.res.clearCookie(COOKIE_NAME, {
      httpOnly: true,
      secure: isSecure,
      sameSite: isSecure ? "none" : "lax",
      path: "/",
    });
    return { success: true };
  }),
});

// Account-scoped contact provisioning. No route accepts a provider contact ID,
// backfills an existing account, or clears an uncertain-POST marker.
const moneybirdContactsRouter = t.router({
  myStatus: protectedProcedure.input(z.void()).query(async ({ ctx }) => {
    const result = await getMoneybirdContactStatus(ctx.user.id);
    return { status: result.status };
  }),
  status: adminProcedure.input(z.object({ userId: z.number().int().positive().max(2147483647) }).strict())
    .query(({ input }) => getMoneybirdContactStatus(input.userId)),
  retry: adminProcedure.input(z.object({ userId: z.number().int().positive().max(2147483647) }).strict())
    .mutation(async ({ input, ctx }) => {
      if (!moneybirdContactProvisioningEnabled()) return { status: "disabled" as const };
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const previous = await getMoneybirdContactStatus(input.userId, db);
      if (previous.status === "not_queued" || previous.status === "unavailable") return previous;
      await writeCriticalAudit(db, { actorUserId: ctx.user.id, action: "moneybird.contact.retry_requested",
        entityType: "user", entityId: input.userId, newValue: { status: previous.status }, ipAddress: clientIp(ctx.req) });
      return { status: await processMoneybirdContact(input.userId, { db }) };
    }),
});
// ─── Legal identity registry ──────────────────────────────────────────────────
// Legal copy remains a concept. This router deliberately exposes no publication,
// document mutation or legal-entity-switch action.
const legalConfigRouter = t.router({
  status: adminProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    return legalRegistryStatus(db);
  }),
  initializeCurrentDraft: adminProcedure.mutation(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    const result = await ensureLegalDraftRegistry(db);
    await writeAudit(db, {
      actorUserId: ctx.user.id,
      action: "legalConfig.initializeCurrentDraft",
      entityType: "brandLegalRelease",
      entityId: result.releaseId,
      newValue: {
        status: result.status,
        publication: "not_published",
        legalEntity: "Villa Vali Projects B.V.",
        kvk: "99533162",
      },
      ipAddress: clientIp(ctx.req),
    });
    return result;
  }),
  assertFutureTransitionBlocked: adminProcedure.mutation(() => assertFutureEntityTransitionDisabled()),
});

// ─── Profile B internal demo ─────────────────────────────────────────────────
// This query intentionally has no DB, network, storage, audit or provider call.
// It must not reuse Invoercentrum, because that module correctly writes isolated
// test evidence and is therefore unsuitable for a no-write walkthrough.
const profileBDemoRouter = t.router({
  journey: adminProcedure.query(() => getProfileBDemoJourney()),
});

// ─── Historical import (VV-2026-007) ─────────────────────────────────────────
// Admin-only entry to the persistent CSV import. Only the "real" mode is
// reachable here, so every call passes the closed historical_import gate first.
// While the gate is closed the attempt is audited and nothing is parsed or written.
const historicalImportRouter = t.router({
  run: adminProcedure
    .input(z.object({ csv: z.string().min(1).max(256 * 1024) }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      try {
        return await runHistoricalImport(db as never, input.csv, { mode: "real", actorUserId: ctx.user.id });
      } catch (error) {
        if (error instanceof ReleaseGateError) {
          await writeAudit(db, {
            actorUserId: ctx.user.id,
            action: "historical_import.run_blocked_security_stop",
            entityType: "historicalImportRun",
            entityId: 0,
            newValue: { csvBytes: Buffer.byteLength(input.csv, "utf8") },
            ipAddress: clientIp(ctx.req),
          });
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: error.message });
        }
        throw error;
      }
    }),
  revert: adminProcedure
    .input(z.object({ runId: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      try {
        return await revertHistoricalImportRun(db as never, input.runId, { mode: "real", actorUserId: ctx.user.id });
      } catch (error) {
        if (error instanceof ReleaseGateError) {
          await writeAudit(db, {
            actorUserId: ctx.user.id,
            action: "historical_import.revert_blocked_security_stop",
            entityType: "historicalImportRun",
            entityId: input.runId,
            ipAddress: clientIp(ctx.req),
          });
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: error.message });
        }
        throw error;
      }
    }),
});

// ─── Customers router ─────────────────────────────────────────────────────────

const customersRouter = t.router({
  list: adminProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    return db.select().from(customers).orderBy(desc(customers.createdAt));
  }),

  get: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const result = await db
        .select()
        .from(customers)
        .where(eq(customers.id, input.id))
        .limit(1);
      if (!result[0]) throw new TRPCError({ code: "NOT_FOUND" });
      // Non-admin can only see their own customer record
      if (ctx.user.role !== "admin" && result[0].userId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      return result[0];
    }),

  create: adminProcedure
    .input(
      z.object({
        type: z.enum(["particulier", "bedrijf", "vastgoed"]),
        firstName: z.string().optional(),
        lastName: z.string().optional(),
        companyName: z.string().optional(),
        email: z.string().email(),
        phone: z.string().optional(),
        notes: z.string().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const result = await db.insert(customers).values({
        ...input,
        createdBy: ctx.user.id,
      });
      return { id: Number(result[0].insertId) };
    }),

  update: adminProcedure
    .input(
      z.object({
        id: z.number(),
        type: z.enum(["particulier", "bedrijf", "vastgoed"]).optional(),
        firstName: z.string().optional(),
        lastName: z.string().optional(),
        companyName: z.string().optional(),
        email: z.string().email().optional(),
        phone: z.string().optional(),
        notes: z.string().optional(),
        isActive: z.boolean().optional(),
        userId: z.number().nullable().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { id, ...data } = input;
      // Linking a login account to a customer grants legacy property access, so it
      // is an activation step. It stays behind the closed customer_activation gate.
      if (data.userId != null) assertCustomerActivationOpen();
      await db.update(customers).set(data).where(eq(customers.id, id));
      return { success: true };
    }),

  delete: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await db.update(customers).set({ isActive: false }).where(eq(customers.id, input.id));
      return { success: true };
  }),
});

// ─── WoningPaspoort-aanvragen router ─────────────────────────────────────────
// Separate from /admin/validatie: approval creates/reuses only a customer
// contact record. It never claims a property or grants portal access.
const founding100LeadsRouter = t.router({
  list: adminProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    return db.select().from(founding100Leads).orderBy(desc(founding100Leads.createdAt));
  }),

  approve: adminProcedure
    .input(z.object({ leadId: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return db.transaction(async (tx) => {
        const [lead] = await tx.select().from(founding100Leads).where(eq(founding100Leads.id, input.leadId)).limit(1);
        if (!lead) throw new TRPCError({ code: "NOT_FOUND", message: "Aanvraag niet gevonden." });
        if (lead.status === "rejected") {
          throw new TRPCError({ code: "CONFLICT", message: "Een afgewezen aanvraag moet eerst afzonderlijk worden beoordeeld." });
        }
        if (lead.status === "accepted" && lead.customerId) {
          return { success: true, status: lead.status, customerId: lead.customerId, alreadyApproved: true };
        }
        const email = lead.email.trim().toLowerCase();
        const existing = await tx.select({ id: customers.id }).from(customers).where(eq(customers.email, email)).limit(1);
        let customerId = existing[0]?.id;
        if (!customerId) {
          const nameParts = lead.name.trim().split(/\s+/);
          const firstName = nameParts.shift() || lead.name.trim();
          const lastName = nameParts.join(" ") || null;
          const result = await tx.insert(customers).values({
            type: "particulier",
            firstName,
            lastName,
            email,
            phone: lead.phone,
            notes: "Aangemaakt vanuit een goedgekeurde WoningPaspoort-aanvraag.",
            createdBy: ctx.user.id,
          });
          customerId = Number(result[0].insertId);
        }
        await tx.update(founding100Leads).set({
          status: "accepted",
          customerId,
          decisionBy: ctx.user.id,
          decidedAt: new Date(),
          rejectionReason: null,
        }).where(eq(founding100Leads.id, input.leadId));
        await writeCriticalAudit(tx, {
          actorUserId: ctx.user.id,
          action: "founding100.application_approved",
          entityType: "founding100Lead",
          entityId: input.leadId,
          previousValue: { status: lead.status, customerId: lead.customerId ?? null },
          newValue: { status: "accepted", customerId, invitationSent: false, marketingOptIn: lead.marketingOptIn },
          ipAddress: clientIp(ctx.req),
        });
        return { success: true, status: "accepted" as const, customerId, alreadyApproved: false };
      });
    }),

  reject: adminProcedure
    .input(z.object({ leadId: z.number().int().positive(), reason: z.string().trim().min(3).max(1000) }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [lead] = await db.select().from(founding100Leads).where(eq(founding100Leads.id, input.leadId)).limit(1);
      if (!lead) throw new TRPCError({ code: "NOT_FOUND", message: "Aanvraag niet gevonden." });
      if (lead.status === "accepted") {
        throw new TRPCError({ code: "CONFLICT", message: "Een goedgekeurde aanvraag kan niet worden afgewezen." });
      }
      await db.transaction(async (tx) => {
        await tx.update(founding100Leads).set({
          status: "rejected",
          decisionBy: ctx.user.id,
          decidedAt: new Date(),
          rejectionReason: input.reason,
        }).where(eq(founding100Leads.id, input.leadId));
        await writeCriticalAudit(tx, {
          actorUserId: ctx.user.id,
          action: "founding100.application_rejected",
          entityType: "founding100Lead",
          entityId: input.leadId,
          previousValue: { status: lead.status },
          newValue: { status: "rejected", reasonRecorded: true },
          ipAddress: clientIp(ctx.req),
        });
      });
      return { success: true, status: "rejected" as const };
    }),

  sendInvitation: adminProcedure
    .input(z.object({ leadId: z.number().int().positive(), origin: z.string().url().max(500) }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [lead] = await db.select().from(founding100Leads).where(eq(founding100Leads.id, input.leadId)).limit(1);
      if (!lead) throw new TRPCError({ code: "NOT_FOUND", message: "Aanvraag niet gevonden." });
      if (lead.status !== "accepted" || !lead.customerId) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Keur de aanvraag eerst goed." });
      }
      const [customer] = await db.select().from(customers).where(eq(customers.id, lead.customerId)).limit(1);
      if (!customer) throw new TRPCError({ code: "NOT_FOUND", message: "Gekoppeld klantrecord niet gevonden." });
      assertCustomerActivationOpen(customer.email);
      const [property] = await db.select({
        street: properties.street,
        houseNumber: properties.houseNumber,
        city: properties.city,
      }).from(properties).where(eq(properties.customerId, customer.id)).limit(1);
      const propertyAddress = property ? `${property.street} ${property.houseNumber}, ${property.city}` : undefined;
      const customerName = `${customer.firstName || ""} ${customer.lastName || ""}`.trim() || customer.email;
      let emailResult: { success: boolean; error?: string };
      if (customer.userId) {
        emailResult = await sendPortalAccessEmail({
          to: customer.email,
          name: customerName,
          loginUrl: `${input.origin}/login`,
          propertyAddress,
        });
      } else {
        // Reuse the still-valid token on retry; this cannot create a second account.
        const [existingInvite] = await db.select().from(invitations)
          .where(eq(invitations.customerId, customer.id))
          .orderBy(desc(invitations.createdAt)).limit(1);
        const reusable = existingInvite && !existingInvite.acceptedAt && existingInvite.expiresAt.getTime() > Date.now();
        const token = reusable ? existingInvite.token : (await import("crypto")).randomBytes(48).toString("hex");
        if (!reusable) {
          await db.insert(invitations).values({
            customerId: customer.id,
            email: customer.email,
            token,
            invitedBy: ctx.user.id,
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          });
        }
        emailResult = await sendInvitationEmail({
          to: customer.email,
          name: customerName,
          inviteUrl: `${input.origin}/registreren?invite=${token}&email=${encodeURIComponent(customer.email)}`,
          propertyAddress,
          invitedBy: ctx.user.name || "Comfortabel",
        });
      }
      await db.update(founding100Leads).set({
        invitationLastSentAt: emailResult.success ? new Date() : null,
        invitationError: emailResult.success ? null : (emailResult.error || "Uitnodigingsmail kon niet worden verzonden.").slice(0, 2000),
      }).where(eq(founding100Leads.id, lead.id));
      await writeAudit(db, {
        actorUserId: ctx.user.id,
        action: emailResult.success ? "founding100.invitation_sent" : "founding100.invitation_failed",
        entityType: "founding100Lead",
        entityId: lead.id,
        newValue: { emailSent: emailResult.success, customerId: customer.id, tokenReused: !customer.userId },
        ipAddress: clientIp(ctx.req),
      });
      return { success: true, emailSent: emailResult.success, error: emailResult.error ?? null, customerId: customer.id };
    }),
});

// ─── Properties router ────────────────────────────────────────────────────────

const propertiesRouter = t.router({
  list: adminProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    return db.select().from(properties).orderBy(desc(properties.createdAt));
  }),

  listByCustomer: protectedProcedure
    .input(z.object({ customerId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const isStaff = ctx.user.role === "admin" || ctx.user.role === "manager" || ctx.user.role === "comfortabel_employee";
      // A customer may query only their own customer record, and only the
      // passport IDs permitted by the authoritative membership policy.
      if (!isStaff) {
        const cust = await db
          .select()
          .from(customers)
          .where(and(eq(customers.id, input.customerId), eq(customers.userId, ctx.user.id)))
          .limit(1);
        if (!cust[0]) throw new TRPCError({ code: "FORBIDDEN" });
        const visibleIds = await visiblePropertyIdsForUser(db, ctx.user.id);
        if (visibleIds.length === 0) return [];
        return db
          .select()
          .from(properties)
          .where(inArray(properties.id, visibleIds))
          .orderBy(desc(properties.createdAt));
      }
      // Dual-model: collect property IDs from both models.
      const ids = new Set<number>();
      // Legacy model: properties.customerId
      const legacyProps = await db
        .select({ id: properties.id })
        .from(properties)
        .where(eq(properties.customerId, input.customerId));
      legacyProps.forEach((p) => ids.add(p.id));
      // New model: propertyMembers via customer.userId
      const custRow = await db
        .select({ userId: customers.userId })
        .from(customers)
        .where(eq(customers.id, input.customerId))
        .limit(1);
      if (custRow[0]?.userId) {
        const memberProps = await db
          .select({ propertyId: propertyMembers.propertyId })
          .from(propertyMembers)
          .where(and(
            eq(propertyMembers.userId, custRow[0].userId),
            eq(propertyMembers.status, "active"),
          ));
        memberProps.forEach((m) => ids.add(m.propertyId));
      }
      if (ids.size === 0) return [];
      return db
        .select()
        .from(properties)
        .where(inArray(properties.id, Array.from(ids)))
        .orderBy(desc(properties.createdAt));
    }),

  myProperties: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

    const visibleIds = await visiblePropertyIdsForUser(db, ctx.user.id);
    if (visibleIds.length === 0) return [];

    const rows = await db
      .select()
      .from(properties)
      .where(inArray(properties.id, visibleIds))
      .orderBy(desc(properties.createdAt));
    return projectBillingProperties(rows, { db });
  }),

  get: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const result = await db
        .select()
        .from(properties)
        .where(eq(properties.id, input.id))
        .limit(1);
      if (!result[0]) throw new TRPCError({ code: "NOT_FOUND" });
      await assertPropertyAccess(db, { id: ctx.user.id, role: ctx.user.role as AccountRole }, input.id);
      void projectAcquisitionMilestones(db, { userId: ctx.user.id, userRole: ctx.user.role, propertyId: input.id });
      return (await projectBillingProperties(result, { db }))[0];
    }),

  create: adminProcedure
    .input(
      z.object({
        customerId: z.number(),
        street: z.string(),
        houseNumber: z.string(),
        postalCode: z.string(),
        city: z.string(),
        buildYear: z.number().optional(),
        propertyType: z
          .enum(["tussenwoning", "hoekwoning", "vrijstaand", "appartement", "bedrijfspand", "overig"])
          .optional(),
        surfaceM2: z.number().optional(),
        residents: z.number().optional(),
        energyLabel: z
          .enum(["A+++", "A++", "A+", "A", "B", "C", "D", "E", "F", "G"])
          .optional(),
        subscriptionType: z
          .enum(["free", "digital", "basis", "plus", "premium"])
          .optional(),
        notes: z.string().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      // Unified duplicate prevention: admin create uses the SAME normalized key
      // and uniqueness rule as the client createOrClaim flow. One physical
      // address = at most one WoningPaspoort.
      const key = normalizeAddressKey({ postalCode: input.postalCode, houseNumber: input.houseNumber });
      const existing = await db
        .select({ id: properties.id })
        .from(properties)
        .where(eq(properties.normalizedAddressKey, key))
        .limit(1);
      if (existing[0]) {
        throw new TRPCError({
          code: "CONFLICT",
          message: `Voor dit adres bestaat al een WoningPaspoort (#${existing[0].id}). Koppel de klant aan dat paspoort in plaats van een nieuw aan te maken.`,
        });
      }
      const result = await db.insert(properties).values({
        ...input,
        normalizedAddressKey: key,
        createdByRole: ctx.user.role,
      } as any);
      const newId = Number(result[0].insertId);
      await writeAudit(db, {
        actorUserId: ctx.user.id,
        action: "property.create",
        entityType: "property",
        entityId: newId,
        previousValue: null,
        newValue: { normalizedAddressKey: key, customerId: input.customerId },
        ipAddress: clientIp(ctx.req),
      });
      return { id: newId };
    }),

  update: staffProcedure
    .input(
      z.object({
        id: z.number(),
        // Blok 1: Basisidentiteit
        street: z.string().optional(),
        houseNumber: z.string().optional(),
        postalCode: z.string().optional(),
        city: z.string().optional(),
        buildYear: z.number().optional(),
        propertyType: z
          .enum(["tussenwoning", "hoekwoning", "vrijstaand", "appartement", "bedrijfspand", "overig"])
          .optional(),
        surfaceM2: z.number().optional(),
        residents: z.number().optional(),
        energyLabel: z
          .enum(["A+++", "A++", "A+", "A", "B", "C", "D", "E", "F", "G"])
          .optional(),
        subscriptionType: z.enum(["free", "digital", "basis", "plus", "premium"]).optional(),
        subscriptionActive: z.boolean().optional(),
        subscriptionStartDate: z.date().optional(),
        subscriptionEndDate: z.date().optional(),
        notes: z.string().optional(),
        lastInspectionDate: z.date().optional(),
        nextInspectionDate: z.date().optional(),
        // Blok 2: Waarde & Financieel
        wozValue: z.number().optional(),
        wozYear: z.number().optional(),
        purchasePrice: z.number().optional(),
        purchaseYear: z.number().optional(),
        vveContribution: z.number().optional(),
        mortgageProvider: z.string().optional(),
        erfpachtCanon: z.number().optional(),
        insuranceExpiry: z.date().optional(),
        // Blok 3: Juridisch & Omgeving
        ownershipType: z.enum(["volle_eigendom", "erfpacht", "appartementsrecht", "opstalrecht", "onbekend"]).optional(),
        kadastraleAanduiding: z.string().optional(),
        isMonument: z.boolean().optional(),
        monumentType: z.enum(["rijksmonument", "gemeentelijk", "geen"]).optional(),
        hasErfpacht: z.boolean().optional(),
        hasBeslag: z.boolean().optional(),
        bestemmingUrl: z.string().optional(),
        bestemmingCategory: z.string().optional(),
        buurtCode: z.string().optional(),
        wijk: z.string().optional(),
        // Blok 4: Technische Kenmerken
        foundationType: z.enum(["paalfundering", "strookfundering", "plaatfundering", "onbekend"]).optional(),
        roofType: z.enum(["zadeldak", "plat_dak", "mansardedak", "schilddak", "lessenaarsdak", "onbekend"]).optional(),
        roofMaterial: z.enum(["dakpannen", "bitumen", "zink", "riet", "leisteen", "onbekend"]).optional(),
        wallType: z.enum(["spouwmuur", "massief", "houtskelet", "onbekend"]).optional(),
        heatingSystem: z.enum(["cv_ketel", "warmtepomp", "stadsverwarming", "elektrisch", "geen", "onbekend"]).optional(),
        heatingYear: z.number().optional(),
        hotWaterSystem: z.enum(["combiketel", "boiler", "zonneboiler", "warmtepomp", "onbekend"]).optional(),
        hasSolarPanels: z.boolean().optional(),
        solarPanelCount: z.number().optional(),
        solarPanelYear: z.number().optional(),
        hasEVCharger: z.boolean().optional(),
        hasGasConnection: z.boolean().optional(),
        glazingType: z.enum(["enkel", "dubbel", "hr_plus", "hr_plus_plus", "triple", "gemengd", "onbekend"]).optional(),
        wallInsulation: z.enum(["aanwezig", "deels", "afwezig", "onbekend"]).optional(),
        roofInsulation: z.enum(["aanwezig", "deels", "afwezig", "onbekend"]).optional(),
        floorInsulation: z.enum(["aanwezig", "deels", "afwezig", "onbekend"]).optional(),
        // Blok 5: Verduurzaming
        targetEnergyLabel: z.enum(["A+++", "A++", "A+", "A", "B", "C", "D", "E", "F", "G"]).optional(),
        gasVrijDoeljaar: z.number().optional(),
        sustainabilityMeasures: z.string().optional(),
        subsidiesApplied: z.string().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { id, ...data } = input;
      const role = ctx.user.role as AccountRole;
      // Server-side three-layer enforcement: only admin/manager may write
      // Category A/B (system/validated) fields directly. comfortabel_employee
      // and any other actor reaching this procedure must use changeRequests.
      const isManager = role === "admin" || role === "manager";
      if (!isManager) {
        for (const field of Object.keys(data)) {
          const cat = fieldCategory(field);
          if (cat === "A" || cat === "B") {
            throw new TRPCError({
              code: "FORBIDDEN",
              message: `Veld '${field}' is beschermd (categorie ${cat}) en kan alleen via een wijzigverzoek worden aangepast.`,
            });
          }
        }
      }
      // Audit each changed field (especially protected A/B fields).
      const before = await db.select().from(properties).where(eq(properties.id, id)).limit(1);
      if (!before[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Woning niet gevonden." });

      const addressFields = ["street", "houseNumber", "postalCode", "city"] as const;
      const isAddressChange = addressFields.some((field) => Object.prototype.hasOwnProperty.call(data, field));
      let updateData: Record<string, unknown> = { ...data };

      if (isAddressChange) {
        const nextPostalCode = normalizeDutchPostalCode(String(data.postalCode ?? before[0].postalCode));
        const nextHouseNumber = String(data.houseNumber ?? before[0].houseNumber).trim();
        if (!isValidDutchPostalCode(nextPostalCode) || !/^[1-9][0-9]{0,4}$/.test(nextHouseNumber)) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Een adreswijziging vereist een geldige postcode en een numeriek huisnummer.",
          });
        }

        const nextKey = normalizeAddressKey({
          postalCode: nextPostalCode,
          houseNumber: nextHouseNumber,
          addition: before[0].addition ?? undefined,
        });
        const collisions = await db
          .select({ id: properties.id })
          .from(properties)
          .where(and(eq(properties.normalizedAddressKey, nextKey), eq(properties.isActive, true)))
          .limit(2);
        if (collisions.some((property) => property.id !== id)) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "Voor dit adres bestaat al een actief WoningPaspoort. Koppel de klant aan dat paspoort in plaats van het adres te overschrijven.",
          });
        }

        // A BAG source proves one exact address. A manual address edit therefore
        // clears provenance until a fresh PDOK/BAG candidate is confirmed.
        updateData = {
          ...data,
          postalCode: nextPostalCode,
          houseNumber: nextHouseNumber,
          normalizedAddressKey: nextKey,
          addressSource: "admin",
          addressValidationStatus: "unvalidated",
          bagObjectId: null,
          bagNumberDesignationId: null,
        };
      }

      await db.update(properties).set(updateData as any).where(eq(properties.id, id));
      // Trojan Horse: sync changed fields as data points (fire-and-forget)
      const isStaff = role === "admin" || role === "manager" || role === "comfortabel_employee";
      syncPropertyDataPoints(
        id,
        updateData,
        ctx.user.id,
        isStaff ? "comfortabel" : "klant",
        isStaff ? 80 : 50,
      ).catch(() => {/* silent */});
      for (const field of Object.keys(updateData)) {
        await writeAudit(db, {
          actorUserId: ctx.user.id,
          action: "property.update",
          entityType: "property",
          entityId: id,
          previousValue: { field, value: (before[0] as any)?.[field] ?? null },
          newValue: { field, value: updateData[field], category: fieldCategory(field) },
          ipAddress: clientIp(ctx.req),
        });
      }
      return { success: true };
    }),

  // Client-owned Category C property data. Official/validated fields are
  // deliberately excluded from this contract and remain change-request-only.
  updateMine: protectedProcedure
    .input(z.object({
      id: z.number(),
      residents: z.number().int().min(0).max(50).optional(),
    }).refine((input) => input.residents !== undefined, {
      message: "Geef minstens één wijziging op.",
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      await assertPropertyAccess(db, { id: ctx.user.id, role: ctx.user.role as AccountRole }, input.id);
      const membership = await getMembership(db, ctx.user.id, input.id);
      const staff = ctx.user.role === "admin" || ctx.user.role === "manager" || ctx.user.role === "comfortabel_employee";
      const editableMembership = membership.memberStatus === "active" && ["owner", "partner", "business_manager"].includes(membership.memberRole ?? "");
      // A legacy customer-owner has access through the compatibility bridge and
      // remains allowed to edit this explicitly whitelisted Category C field.
      const legacyOwner = !membership.memberRole && await canUserAccessProperty(
        db,
        { id: ctx.user.id, role: ctx.user.role as AccountRole },
        input.id,
      );
      if (!staff && !editableMembership && !legacyOwner) {
        throw new TRPCError({ code: "FORBIDDEN", message: "U heeft geen bewerkrechten voor deze woning." });
      }

      const { id, ...data } = input;
      const before = await db.select().from(properties).where(eq(properties.id, id)).limit(1);
      if (!before[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Woning niet gevonden." });
      await db.update(properties).set(data).where(eq(properties.id, id));
      const isStaff = ctx.user.role === "admin" || ctx.user.role === "manager" || ctx.user.role === "comfortabel_employee";
      await syncPropertyDataPoints(id, data as Record<string, unknown>, ctx.user.id, isStaff ? "comfortabel" : "klant", isStaff ? 80 : 50);
      for (const field of Object.keys(data)) {
        await writeAudit(db, {
          actorUserId: ctx.user.id,
          action: "property.update.mine",
          entityType: "property",
          entityId: id,
          previousValue: { field, value: (before[0] as any)[field] ?? null },
          newValue: { field, value: (data as any)[field], category: fieldCategory(field) },
          ipAddress: clientIp(ctx.req),
        });
      }
      return { success: true };
    }),

  // Client can create their own property (linked to their customer record)
  createOwn: protectedProcedure
    .input(
      z.object({
        street: z.string(),
        houseNumber: z.string(),
        postalCode: z.string(),
        city: z.string(),
        propertyType: z.string().optional(),
        buildYear: z.number().optional(),
        area: z.number().optional(),
        residents: z.number().optional(),
        energyLabel: z.string().optional(),
      })
    )
    .mutation(async () => {
      // DEPRECATED in 1.0: this path bypassed address duplicate-prevention.
      // The client now uses passport.createOrClaim (unified create/claim flow).
      // Kept only so any stale client build fails loudly instead of silently
      // creating a duplicate passport.
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Deze functie is vervangen. Gebruik de nieuwe woning-/koppelflow (createOrClaim).",
      });
    }),
});

// ─── Inspections router ───────────────────────────────────────────────────────

const publicInspectionSelection = {
  id: inspections.id,
  propertyId: inspections.propertyId,
  performedBy: inspections.performedBy,
  type: inspections.type,
  status: inspections.status,
  inspectionDate: inspections.inspectionDate,
  summary: inspections.summary,
  scoreInstallaties: inspections.scoreInstallaties,
  scoreBouwkundig: inspections.scoreBouwkundig,
  scoreVeiligheid: inspections.scoreVeiligheid,
  scoreVochtVentilatie: inspections.scoreVochtVentilatie,
  scoreEnergie: inspections.scoreEnergie,
  totalScore: inspections.totalScore,
  woningGrade: inspections.woningGrade,
  pdfUrl: inspections.pdfUrl,
  createdAt: inspections.createdAt,
  updatedAt: inspections.updatedAt,
};

const inspectionsRouter = t.router({
  listByProperty: protectedProcedure
    .input(z.object({ propertyId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await assertPropertyAccess(db, { id: ctx.user.id, role: ctx.user.role as AccountRole }, input.propertyId);
      const rows = await db
        .select(publicInspectionSelection)
        .from(inspections)
        .where(eq(inspections.propertyId, input.propertyId))
        .orderBy(desc(inspections.inspectionDate));
      return ctx.user.role === "user" ? filterLegacyInspectionRows(db, "inspection", rows) : rows;
    }),

  get: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const meta = await db
        .select({ propertyId: inspections.propertyId })
        .from(inspections)
        .where(eq(inspections.id, input.id))
        .limit(1);
      if (!meta[0]) throw new TRPCError({ code: "NOT_FOUND" });
      if (ctx.user.role !== "admin") {
        await assertPropertyAccess(db, { id: ctx.user.id, role: ctx.user.role as AccountRole }, meta[0].propertyId);
      }
      if (ctx.user.role === "user") await guardLegacyInspectionRoute(db, "inspection", input.id);
      const result = await db.select().from(inspections).where(eq(inspections.id, input.id)).limit(1);
      return ctx.user.role === "admin" ? result[0] : toClientInspection(result[0]);
    }),

  getItems: protectedProcedure
    .input(z.object({ inspectionId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const inspection = await db
        .select({ propertyId: inspections.propertyId })
        .from(inspections)
        .where(eq(inspections.id, input.inspectionId))
        .limit(1);
      if (!inspection[0]) throw new TRPCError({ code: "NOT_FOUND" });
      if (ctx.user.role !== "admin") {
        await assertPropertyAccess(db, { id: ctx.user.id, role: ctx.user.role as AccountRole }, inspection[0].propertyId);
      }
      if (ctx.user.role === "user") await guardLegacyInspectionRoute(db, "inspection", input.inspectionId);
      return db
        .select()
        .from(inspectionItems)
        .where(eq(inspectionItems.inspectionId, input.inspectionId))
        .orderBy(asc(inspectionItems.category), asc(inspectionItems.sortOrder));
    }),

  create: adminProcedure
    .input(
      z.object({
        propertyId: z.number(),
        type: z.enum(["nulmeting", "jaarlijks", "tussentijds", "calamiteit"]).default("nulmeting"),
        inspectionDate: z.date().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      if (input.type === "nulmeting") {
        const existingZeroMeasurement = await db
          .select({ id: inspections.id })
          .from(inspections)
          .where(and(eq(inspections.propertyId, input.propertyId), eq(inspections.type, "nulmeting")))
          .limit(1);
        if (existingZeroMeasurement[0]) {
          throw new TRPCError({ code: "CONFLICT", message: "Deze woning heeft al een 0-meting. Gebruik een vervolginspectie." });
        }
      }

      const result = await db.insert(inspections).values({
        propertyId: input.propertyId,
        type: input.type,
        status: "concept",
        performedBy: ctx.user.id,
        inspectionDate: input.inspectionDate || new Date(),
      });

      const inspectionId = Number(result[0].insertId);

      // Create default checklist items based on type
      const defaultItems = getDefaultChecklistItems(input.type);
      if (defaultItems.length > 0) {
        await db.insert(inspectionItems).values(
          defaultItems.map((item, i) => ({
            ...item,
            inspectionId,
            sortOrder: i,
          }))
        );
      }

      return { id: inspectionId };
    }),

  updateItem: adminProcedure
    .input(
      z.object({
        id: z.number(),
        answer: z.enum(["goed", "aandacht", "urgent", "nvt", "onbekend"]).optional(),
        notes: z.string().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { id, ...data } = input;
      await guardLegacyInspectionRoute(db, "item", id);
      await db.update(inspectionItems).set(data).where(eq(inspectionItems.id, id));
      return { success: true };
    }),

  finalize: adminProcedure
    .input(
      z.object({
        id: z.number(),
        summary: z.string().optional(),
        internalNotes: z.string().optional(),
        scoreInstallaties: z.number().min(0).max(100).optional(),
        scoreBouwkundig: z.number().min(0).max(100).optional(),
        scoreVeiligheid: z.number().min(0).max(100).optional(),
        scoreVochtVentilatie: z.number().min(0).max(100).optional(),
        scoreEnergie: z.number().min(0).max(100).optional(),
      })
    )
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      await guardLegacyInspectionRoute(db, "inspection", input.id);
      const scores = [
        input.scoreInstallaties,
        input.scoreBouwkundig,
        input.scoreVeiligheid,
        input.scoreVochtVentilatie,
        input.scoreEnergie,
      ].filter((s): s is number => s !== undefined);

      const totalScore =
        scores.length > 0
          ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
          : undefined;

      const woningGrade = totalScore !== undefined ? scoreToGrade(totalScore) : undefined;

      await db
        .update(inspections)
        .set({
          status: "afgerond",
          summary: input.summary,
          internalNotes: input.internalNotes,
          scoreInstallaties: input.scoreInstallaties,
          scoreBouwkundig: input.scoreBouwkundig,
          scoreVeiligheid: input.scoreVeiligheid,
          scoreVochtVentilatie: input.scoreVochtVentilatie,
          scoreEnergie: input.scoreEnergie,
          totalScore,
          woningGrade,
        })
        .where(eq(inspections.id, input.id));

      // Update property's last inspection date
      const inspection = await db
        .select()
        .from(inspections)
        .where(eq(inspections.id, input.id))
        .limit(1);
      if (inspection[0]) {
        await db
          .update(properties)
          .set({ lastInspectionDate: new Date() })
          .where(eq(properties.id, inspection[0].propertyId));
      }

      return { success: true, totalScore, woningGrade };
    }),
});

// ─── Maintenance router ───────────────────────────────────────────────────────

const maintenanceRouter = t.router({
  listIssues: protectedProcedure
    .input(z.object({ propertyId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await assertPropertyAccess(db, { id: ctx.user.id, role: ctx.user.role as AccountRole }, input.propertyId);
      const rows = await db
        .select()
        .from(maintenanceIssues)
        .where(eq(maintenanceIssues.propertyId, input.propertyId))
        .orderBy(desc(maintenanceIssues.createdAt));
      return ctx.user.role === "user" ? filterLegacyInspectionRows(db, "issue", rows) : rows;
    }),

  createIssue: adminProcedure
    .input(
      z.object({
        propertyId: z.number(),
        inspectionId: z.number().optional(),
        title: z.string(),
        description: z.string().optional(),
        category: z.string().optional(),
        priority: z.enum(["laag", "normaal", "hoog", "urgent"]).default("normaal"),
        dueDate: z.date().optional(),
        estimatedCost: z.number().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const result = await db.insert(maintenanceIssues).values(input);
      return { id: Number(result[0].insertId) };
    }),

  updateIssue: adminProcedure
    .input(
      z.object({
        id: z.number(),
        status: z.enum(["open", "in_behandeling", "gepland", "uitgevoerd", "afgerond"]).optional(),
        priority: z.enum(["laag", "normaal", "hoog", "urgent"]).optional(),
        notes: z.string().max(5000).nullable().optional(),
        dueDate: z.date().nullable().optional(),
        executedAt: z.date().nullable().optional(),
        resolvedAt: z.date().nullable().optional(),
        completionEvidence: z.string().max(5000).nullable().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const current = await db.select().from(maintenanceIssues).where(eq(maintenanceIssues.id, input.id)).limit(1);
      if (!current[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Onderhoudspunt niet gevonden." });
      await guardLegacyInspectionRoute(db, "issue", input.id);

      const nextStatus = (input.status ?? current[0].status) as MaintenanceStatus;
      const resolvedAt = input.resolvedAt ?? (nextStatus === "afgerond" ? new Date() : current[0].resolvedAt);
      const lifecycleError = validateMaintenanceLifecycle({
        currentStatus: current[0].status as MaintenanceStatus,
        nextStatus,
        dueDate: input.dueDate ?? current[0].dueDate,
        executedAt: input.executedAt ?? current[0].executedAt,
        resolvedAt,
        completionEvidence: input.completionEvidence ?? current[0].completionEvidence,
      });
      if (lifecycleError) throw new TRPCError({ code: "BAD_REQUEST", message: lifecycleError });

      const data = {
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
        ...(input.executedAt !== undefined ? { executedAt: input.executedAt } : {}),
        ...(input.resolvedAt !== undefined || nextStatus === "afgerond" ? { resolvedAt } : {}),
        ...(input.completionEvidence !== undefined ? { completionEvidence: input.completionEvidence } : {}),
      };
      if (Object.keys(data).length === 0) return { success: true, changed: false };

      await db.update(maintenanceIssues).set(data).where(eq(maintenanceIssues.id, input.id));
      await writeAudit(db, {
        actorUserId: ctx.user.id,
        action: "maintenance.update",
        entityType: "maintenanceIssue",
        entityId: input.id,
        previousValue: {
          status: current[0].status,
          dueDate: current[0].dueDate,
          executedAt: current[0].executedAt,
          resolvedAt: current[0].resolvedAt,
          hasCompletionEvidence: Boolean(current[0].completionEvidence),
        },
        newValue: {
          status: nextStatus,
          dueDate: input.dueDate ?? current[0].dueDate,
          executedAt: input.executedAt ?? current[0].executedAt,
          resolvedAt,
          hasCompletionEvidence: Boolean(input.completionEvidence ?? current[0].completionEvidence),
        },
        ipAddress: clientIp(ctx.req),
      });
      return { success: true, changed: true };
    }),

  listPlanning: protectedProcedure
    .input(z.object({ propertyId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await assertPropertyAccess(db, { id: ctx.user.id, role: ctx.user.role as AccountRole }, input.propertyId);
      return db
        .select()
        .from(maintenancePlanning)
        .where(eq(maintenancePlanning.propertyId, input.propertyId))
        .orderBy(asc(maintenancePlanning.plannedYear));
    }),

  createPlanning: adminProcedure
    .input(
      z.object({
        propertyId: z.number(),
        title: z.string(),
        description: z.string().optional(),
        category: z.string().optional(),
        plannedYear: z.number().optional(),
        horizon: z.enum(["1jaar", "3jaar", "5jaar", "10jaar", "mjop"]).default("3jaar"),
        estimatedCost: z.number().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const result = await db.insert(maintenancePlanning).values(input);
      return { id: Number(result[0].insertId) };
    }),
});

// ─── Users router (admin) ─────────────────────────────────────────────────────

const usersRouter = t.router({
  list: managerProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    return db.select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      isActive: users.isActive,
      isFoundingMember: users.isFoundingMember,
      onboardingCompletedAt: users.onboardingCompletedAt,
      createdAt: users.createdAt,
      updatedAt: users.updatedAt,
      lastSignedIn: users.lastSignedIn,
    }).from(users).orderBy(desc(users.createdAt));
  }),

  create: adminProcedure
    .input(
      z.object({
        name: z.string().min(1),
        email: z.string().email(),
        password: z.string().min(8),
        role: z.enum(["user", "comfortabel_employee", "manager", "admin"]).default("user"),
      })
    )
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      // A directly created customer login is account activation outside the
      // invitation route; staff accounts remain an admin operation.
      if (input.role === "user") assertCustomerActivationOpen();
      // Check for duplicate email
      const existing = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, input.email.toLowerCase().trim()))
        .limit(1);
      if (existing[0]) {
        throw new TRPCError({ code: "CONFLICT", message: "Dit e-mailadres is al in gebruik" });
      }
      const passwordHash = await bcrypt.hash(input.password, 12);
      const result = await db.insert(users).values({
        name: input.name.trim(),
        email: input.email.toLowerCase().trim(),
        passwordHash,
        role: input.role,
        isActive: true,
      });
      return { id: Number(result[0].insertId) };
    }),

  setRole: adminProcedure
    .input(z.object({ id: z.number(), role: z.enum(["user", "comfortabel_employee", "manager", "admin"]) }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const before = await db.select({ role: users.role }).from(users).where(eq(users.id, input.id)).limit(1);
      if (!before[0]) throw new TRPCError({ code: "NOT_FOUND" });
      await db.transaction(async (tx) => {
        await tx.update(users).set({ role: input.role }).where(eq(users.id, input.id));
        await writeCriticalAudit(tx, {
          actorUserId: ctx.user.id,
          action: "user.setRole",
          entityType: "user",
          entityId: input.id,
          previousValue: { role: before[0].role },
          newValue: { role: input.role },
          ipAddress: clientIp(ctx.req),
        });
      });
      return { success: true };
    }),

  setActive: adminProcedure
    .input(z.object({ id: z.number(), isActive: z.boolean() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await db.transaction(async (tx) => {
        await tx.update(users).set({ isActive: input.isActive }).where(eq(users.id, input.id));
        // Deactivating an account also revokes its active property memberships
        // (access is removed) but the WoningPaspoort records themselves are kept.
        if (!input.isActive) {
          await tx
            .update(propertyMembers)
            .set({ status: "revoked" })
            .where(and(eq(propertyMembers.userId, input.id), eq(propertyMembers.status, "active")));
        }
        await writeCriticalAudit(tx, {
          actorUserId: ctx.user.id,
          action: input.isActive ? "user.activate" : "user.deactivate",
          entityType: "user",
          entityId: input.id,
          newValue: { isActive: input.isActive },
          ipAddress: clientIp(ctx.req),
        });
      });
      return { success: true };
    }),

  /**
   * Delete a user (GDPR-style). Safe by design: this ANONYMIZES the account and
   * revokes its memberships, but KEEPS the WoningPaspoort + property history
   * intact (those belong to the address, not the person). Personal data is
   * scrubbed so the account can no longer sign in or be identified.
   */
  delete: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      if (input.id === ctx.user.id) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "U kunt uw eigen account niet verwijderen." });
      }
      const anonEmail = `deleted-${input.id}-${Date.now()}@deleted.invalid`;
      await db.transaction(async (tx) => {
        // Revoke all memberships (passport history is preserved).
        await tx.update(propertyMembers).set({ status: "revoked" }).where(eq(propertyMembers.userId, input.id));
        // Anonymize personal data and disable sign-in.
        await tx
          .update(users)
          .set({ name: "Verwijderde gebruiker", email: anonEmail, passwordHash: null, isActive: false })
          .where(eq(users.id, input.id));
        await writeCriticalAudit(tx, {
          actorUserId: ctx.user.id,
          action: "user.delete",
          entityType: "user",
          entityId: input.id,
          newValue: { anonymized: true, passportHistoryPreserved: true },
          ipAddress: clientIp(ctx.req),
        });
      });
      return { success: true };
    }),

  linkToCustomer: adminProcedure
    .input(z.object({ userId: z.number(), customerId: z.number() }))
    .mutation(async ({ input }) => {
      // Same activation boundary as invitations.send: no account-to-customer link
      // while customer_activation is closed.
      assertCustomerActivationOpen();
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await db
        .update(customers)
        .set({ userId: input.userId })
        .where(eq(customers.id, input.customerId));
      return { success: true };
    }),
});

// ─── Documents router ────────────────────────────────────────────────────────

const documentsRouter = t.router({
  list: protectedProcedure
    .input(z.object({ propertyId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await assertPropertyAccess(db, { id: ctx.user.id, role: ctx.user.role as AccountRole }, input.propertyId);
      return db
        .select({
          id: documents.id,
          propertyId: documents.propertyId,
          inspectionId: documents.inspectionId,
          inspectionItemId: documents.inspectionItemId,
          uploadedBy: documents.uploadedBy,
          type: documents.type,
          contextSource: documents.contextSource,
          title: documents.title,
          mimeType: documents.mimeType,
          createdAt: documents.createdAt,
        })
        .from(documents)
        .where(eq(documents.propertyId, input.propertyId))
        .orderBy(desc(documents.createdAt));
    }),

  delete: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      try {
        assertCapabilityOpen("document_storage");
      } catch (error) {
        if (error instanceof ReleaseGateError) {
          await writeAudit(db, {
            actorUserId: ctx.user.id,
            action: "document.delete_blocked_security_stop",
            entityType: "document",
            entityId: input.id,
            ipAddress: clientIp(ctx.req),
          });
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: error.message });
        }
        throw error;
      }
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Documentverwijdering blijft geblokkeerd totdat byteverwijdering en retentie aantoonbaar zijn gevalideerd." });
    }),
});

// ─── Subscriptions router ────────────────────────────────────────────────────

const subscriptionsRouter = t.router({
  /** Customer-visible status, limited to subscriptions belonging to the current account. */
  listMine: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    return db
      .select({
        id: subscriptions.id,
        planCode: subscriptions.planCode,
        status: subscriptions.status,
        provider: subscriptions.provider,
        providerSubscriptionId: subscriptions.providerSubscriptionId,
        currentPeriodEnd: subscriptions.currentPeriodEnd,
        cancelAt: subscriptions.cancelAt,
        propertyId: subscriptions.propertyId,
        street: properties.street,
        houseNumber: properties.houseNumber,
        city: properties.city,
      })
      .from(subscriptions)
      .innerJoin(customers, eq(customers.id, subscriptions.customerId))
      .leftJoin(properties, eq(properties.id, subscriptions.propertyId))
      .where(eq(customers.userId, ctx.user.id))
      .orderBy(desc(subscriptions.createdAt));
  }),
  /**
   * Records a customer cancellation intent with audit evidence.
   * Provider cancellation is deliberately not claimed here: a live Moneybird
   * cancellation API/SEPA contract is still an external release prerequisite.
   */
  requestCancellation: protectedProcedure
    .input(z.object({
      subscriptionId: z.number().int().positive(),
      reason: z.string().trim().max(500).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (billingV2Enabled() && await isBillingSubscription(input.subscriptionId)) {
        try { return await requestBillingCancellation({ ...input, userId: ctx.user.id }); }
        catch { throw new TRPCError({ code: "PRECONDITION_FAILED", message: "De opzegging kon niet veilig worden vastgelegd. Uw bestaande rechten blijven behouden." }); }
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [subscription] = await db
        .select({
          id: subscriptions.id,
          customerId: subscriptions.customerId,
          status: subscriptions.status,
          provider: subscriptions.provider,
          providerSubscriptionId: subscriptions.providerSubscriptionId,
          currentPeriodEnd: subscriptions.currentPeriodEnd,
        })
        .from(subscriptions)
        .innerJoin(customers, eq(customers.id, subscriptions.customerId))
        .where(and(eq(subscriptions.id, input.subscriptionId), eq(customers.userId, ctx.user.id)))
        .limit(1);
      if (!subscription) throw new TRPCError({ code: "NOT_FOUND", message: "Abonnement niet gevonden." });
      if (!canRequestSubscriptionCancellation(subscription.status)) {
        throw new TRPCError({ code: "CONFLICT", message: "Dit abonnement kan niet meer worden opgezegd." });
      }
      const correlationKey = cancellationCorrelationKey(subscription.id);
      const [existing] = await db
        .select({ id: subscriptionAuditEvents.id })
        .from(subscriptionAuditEvents)
        .where(eq(subscriptionAuditEvents.correlationKey, correlationKey))
        .limit(1);
      if (existing) {
        return { success: true, requestStatus: "already_received" as const, providerActionRequired: true };
      }
      const providerActionRequired = cancellationProviderActionRequired(subscription.provider, subscription.providerSubscriptionId);
      // Cancellation is effective at the already paid period end; no immediate
      // entitlement revocation and no provider mutation is performed here.
      await db.update(subscriptions).set({
        cancelAt: subscription.currentPeriodEnd,
        cancellationReason: input.reason ?? "customer_request",
      }).where(eq(subscriptions.id, subscription.id));
      await writeAudit(db, {
        actorUserId: ctx.user.id,
        action: "subscription.cancellation_requested",
        entityType: "subscription",
        entityId: subscription.id,
        newValue: {
          status: "requested",
          reason: input.reason ?? null,
          providerActionRequired,
          cancelAt: subscription.currentPeriodEnd,
          providerCancellationPerformed: false,
        },
        ipAddress: clientIp(ctx.req),
      });
      // Durable provider-scoped audit record for idempotency. This does not
      // change entitlement or payment state and cannot stop an invoice.
      await db.insert(subscriptionAuditEvents).values({
        subscriptionId: subscription.id,
        customerId: subscription.customerId,
        action: "subscription.cancellation_requested",
        fromStatus: subscription.status,
        toStatus: subscription.status,
        reason: input.reason ?? "customer_request",
        correlationKey,
        metadata: JSON.stringify({ providerActionRequired, providerCancellationPerformed: false }),
      });
      return { success: true, requestStatus: "received" as const, providerActionRequired };
    }),
  /**
   * Explicit provider follow-up for an already recorded cancellation request.
   * This is intentionally admin-only and is never called by the customer
   * request route, so a local request cannot silently stop billing.
   */
  executeMoneybirdCancellation: adminProcedure
    .input(z.object({
      subscriptionId: z.number().int().positive(),
      endDate: z.string().date(),
    }))
    .mutation(async ({ input, ctx }) => {
      if (billingV2Enabled() && await isBillingSubscription(input.subscriptionId)) {
        try { return await executeBillingCancellation({ ...input, actorUserId: ctx.user.id }); }
        catch { throw new TRPCError({ code: "PRECONDITION_FAILED", message: "De beëindiging bij Moneybird is nog niet bevestigd." }); }
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [subscription] = await db.select().from(subscriptions)
        .where(and(eq(subscriptions.id, input.subscriptionId), eq(subscriptions.provider, "moneybird")))
        .limit(1);
      if (!subscription?.providerSubscriptionId) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Geen gekoppeld Moneybird-abonnement beschikbaar." });
      }
      const [request] = await db.select({ id: subscriptionAuditEvents.id }).from(subscriptionAuditEvents)
        .where(and(eq(subscriptionAuditEvents.subscriptionId, subscription.id), eq(subscriptionAuditEvents.action, "subscription.cancellation_requested")))
        .limit(1);
      if (!request) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Geen geregistreerd opzeggingsverzoek gevonden." });
      const providerCorrelationKey = `subscription-provider-cancelled-${subscription.id}`;
      const [alreadyDone] = await db.select({ id: subscriptionAuditEvents.id }).from(subscriptionAuditEvents)
        .where(eq(subscriptionAuditEvents.correlationKey, providerCorrelationKey)).limit(1);
      if (alreadyDone) return { success: true, alreadyCompleted: true as const, providerActionRequired: false };
      try {
        const result = await cancelMoneybirdProviderSubscription({
          providerSubscriptionId: subscription.providerSubscriptionId,
          endDate: new Date(`${input.endDate}T00:00:00.000Z`),
        });
        await db.transaction(async tx => {
          await tx.update(subscriptions).set({ cancelAt: new Date(`${input.endDate}T00:00:00.000Z`) })
            .where(eq(subscriptions.id, subscription.id));
          await tx.insert(subscriptionAuditEvents).values({
            subscriptionId: subscription.id,
            customerId: subscription.customerId,
            action: "subscription.provider_cancellation_confirmed",
            fromStatus: subscription.status,
            toStatus: subscription.status,
            reason: "moneybird_delete_subscription",
            correlationKey: providerCorrelationKey,
            metadata: JSON.stringify({ provider: "moneybird", httpStatus: result.status, endDate: input.endDate, actorUserId: ctx.user.id }),
          });
        });
        return { success: true, alreadyCompleted: false as const, providerActionRequired: false };
      } catch (error) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: error instanceof Error ? error.message : "Provideropzegging mislukt." });
      }
    }),
  // Binds a hosted Moneybird checkout to the authenticated user's active passport
  // and creates the local pending subscription before Moneybird creates its
  // provider subscription identifier.
  moneybirdPilotAvailable: protectedProcedure.query(({ ctx }) => billingV2Enabled() ? billingAccountReady(ctx.user.id) : moneybirdPilotReady(ctx.user.email)),

  // Controlled finite executor. No timer or production schedule is registered.
  reconcileBilling: adminProcedure
    .input(z.object({ limit: z.number().int().min(1).max(25).default(10) }))
    .mutation(async ({ input }) => runBillingBatch(input)),

  approveBillingRecovery: adminProcedure
    .input(z.object({ bindingId: z.number().int().positive(), invoiceId: z.string().regex(/^\d{1,30}$/), paymentId: z.string().regex(/^\d{1,30}$/) }))
    .mutation(async ({ input, ctx }) => {
      try { await approveBillingRecovery({ ...input, actorUserId: ctx.user.id }); return { success: true }; }
      catch { throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Herstel van de betaling is nog niet veilig bevestigd." }); }
    }),

  createMoneybirdCheckoutRequest: protectedProcedure
    .input(z.object({
      customerId: z.number().int().positive().optional(),
      propertyId: z.number().int().positive(),
    }))
    .mutation(async ({ ctx, input }) => {
      try {
        const customerId = input.customerId ?? await resolveMoneybirdCheckoutCustomer({
          userId: ctx.user.id, userEmail: ctx.user.email, propertyId: input.propertyId,
        });
        return await createMoneybirdCheckoutRequest({
          userId: ctx.user.id,
          userEmail: ctx.user.email,
          customerId,
          propertyId: input.propertyId,
        });
      } catch (error) {
        if (error instanceof Error && error.message === "ACTIVE_PROPERTY_MEMBERSHIP_REQUIRED") {
          throw new TRPCError({ code: "FORBIDDEN", message: "Een actief woninglidmaatschap is vereist voor deze betaalbinding." });
        }
        if (error instanceof Error && error.message === "MONEYBIRD_PILOT_UNAVAILABLE") {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "De beveiligde betaalpagina is momenteel niet beschikbaar." });
        }
        if (error instanceof Error && error.message === "MONEYBIRD_NATIVE_SUBSCRIPTION_ALREADY_EXISTS") {
          throw new TRPCError({ code: "CONFLICT", message: "Moneybird heeft al een Digitaal-abonnement voor u. Gebruik ‘Controleer betaling’ om de bestaande betaling te controleren; start geen tweede abonnement." });
        }
        if (error instanceof Error && error.message === "MONEYBIRD_NATIVE_OTHER_CHECKOUT_PENDING") {
          throw new TRPCError({ code: "CONFLICT", message: "Er staat al een betaalpoging voor een andere woning open. Rond die eerst af." });
        }
        if (error instanceof Error && error.message === "MONEYBIRD_NATIVE_CONTACT_IDENTITY_MISMATCH") {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Uw persoonlijke Moneybird-koppeling moet door Comfortabel worden gecontroleerd. Er is geen betaling gestart." });
        }
        if (error instanceof Error && error.message === "MONEYBIRD_BILLING_CUSTOMER_AMBIGUOUS") {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Uw factuurprofiel moet door Comfortabel worden gecontroleerd. Er is geen betaling gestart." });
        }
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "De abonnementsinstellingen konden niet veilig worden gecontroleerd. Er is geen betaling gestart. Probeer het later opnieuw." });
      }
    }),

  verifyMoneybirdNativeCheckout: protectedProcedure
    .input(z.object({ customerId: z.number().int().positive().optional(), propertyId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      try {
        const customerId = input.customerId ?? await resolveMoneybirdCheckoutCustomer({
          userId: ctx.user.id, userEmail: ctx.user.email, propertyId: input.propertyId,
        });
        return await verifyMoneybirdNativeCheckout({ ...input, customerId, userId: ctx.user.id, userEmail: ctx.user.email });
      } catch (error) {
        if (error instanceof Error && error.message === "ACTIVE_PROPERTY_MEMBERSHIP_REQUIRED") {
          throw new TRPCError({ code: "FORBIDDEN", message: "U heeft geen actief lidmaatschap voor deze woning." });
        }
        if (error instanceof Error && error.message === "MONEYBIRD_NATIVE_BASELINE_REQUIRED") {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Start eerst vanuit deze pagina een beveiligde betaalpoging voor uw woning." });
        }
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "De betaling kon nog niet veilig worden bevestigd. Start geen tweede abonnement; probeer de controle later opnieuw." });
      }
    }),

  /**
   * Staff-only bridge for the provider callback/manual reconciliation step.
   * The request ID is the immutable checkout binding; no contact-wide guessing
   * is permitted here. The Moneybird route still revalidates the invoice before
   * any Premium activation occurs.
   */
  linkMoneybirdSubscription: adminProcedure
    .input(z.object({
      requestId: z.string().min(1).max(160),
      providerSubscriptionId: z.string().regex(/^\d{1,30}$/),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [request] = await db.select({
        requestId: paymentCheckoutRequests.requestId,
        provider: paymentCheckoutRequests.provider,
        status: paymentCheckoutRequests.status,
      }).from(paymentCheckoutRequests).where(eq(paymentCheckoutRequests.requestId, input.requestId)).limit(1);
      if (!request || request.provider !== "moneybird") {
        throw new TRPCError({ code: "NOT_FOUND", message: "Checkoutaanvraag niet gevonden." });
      }
      if (request.status !== "pending_link" && request.status !== "linked") {
        throw new TRPCError({ code: "CONFLICT", message: "Deze checkoutaanvraag kan niet meer worden gekoppeld." });
      }
      try {
        return await linkMoneybirdSubscription(input);
      } catch (error) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: error instanceof Error ? error.message : "Moneybird-abonnement kon niet worden gekoppeld.",
        });
      }
    }),

  // Get feature flags for a given tier
  getFeatures: publicProcedure
    .input(z.object({ tier: z.enum(["free", "digital", "basis", "plus", "premium"]) }))
    .query(({ input }) => {
      return {
        tier: input.tier,
        features: PLAN_FEATURES[input.tier as SubscriptionTier],
        label: SUBSCRIPTION_LABELS[input.tier as SubscriptionTier],
        price: SUBSCRIPTION_PRICES[input.tier as SubscriptionTier],
        description: SUBSCRIPTION_DESCRIPTIONS[input.tier as SubscriptionTier],
      };
    }),

  // Get all tiers with their features (for pricing page)
  getAllTiers: publicProcedure.query(() => {
    const tiers: SubscriptionTier[] = ["free", "digital", "basis", "plus", "premium"];
    return tiers.map((tier) => ({
      tier,
      label: SUBSCRIPTION_LABELS[tier],
      price: SUBSCRIPTION_PRICES[tier],
      description: SUBSCRIPTION_DESCRIPTIONS[tier],
      features: PLAN_FEATURES[tier],
    }));
  }),

  // Admin: update subscription tier for a property
  setTier: adminProcedure
    .input(z.object({
      propertyId: z.number(),
      tier: z.enum(["free", "digital", "basis", "plus", "premium"]),
      startDate: z.date().optional(),
      endDate: z.date().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await db.update(properties).set({
        subscriptionType: input.tier,
        subscriptionActive: true,
        subscriptionStartDate: input.startDate,
        subscriptionEndDate: input.endDate,
      }).where(eq(properties.id, input.propertyId));
      return { success: true };
    }),

  // Admin: get subscription stats for dashboard
  getStats: adminProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    const allProperties = await db.select({
      subscriptionType: properties.subscriptionType,
      subscriptionActive: properties.subscriptionActive,
    }).from(properties);

    const tiers: SubscriptionTier[] = ["free", "digital", "basis", "plus", "premium"];
    const counts = tiers.reduce((acc, tier) => {
      acc[tier] = allProperties.filter(
        (p) => p.subscriptionType === tier && p.subscriptionActive
      ).length;
      return acc;
    }, {} as Record<SubscriptionTier, number>);

    return {
      total: allProperties.filter((p) => p.subscriptionActive).length,
      byTier: counts,
    };
  }),
});

// ─── Invitations router ─────────────────────────────────────────────────────

const invitationsRouter = t.router({
  // Send invitation email to a customer
  send: adminProcedure
    .input(z.object({
      customerId: z.number(),
      origin: z.string(),
    }))
    .mutation(async ({ ctx, input }) => {
      // Without an active limited test release the closed gate stops the call
      // before any database access, exactly as before.
      if (!isLimitedReleaseActiveFor("customer_activation") && !isWoningPaspoortAcceptanceActive()) assertCustomerActivationOpen();
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      // The scope is the customer's own address: only a synthetic test customer
      // can match the limited release; every other customer stays closed.
      const [scopeRow] = await db.select({ email: customers.email }).from(customers).where(eq(customers.id, input.customerId)).limit(1);
      if (!isWoningPaspoortAcceptanceActive() || !isWoningPaspoortAcceptanceRecipient(scopeRow?.email ?? "")) {
        assertCustomerActivationOpen(scopeRow?.email);
      }

      // Get customer
      const customerRows = await db.select().from(customers).where(eq(customers.id, input.customerId)).limit(1);
      const customer = customerRows[0];
      if (!customer) throw new TRPCError({ code: "NOT_FOUND", message: "Klant niet gevonden" });

      // Get first property for address
      const propertyRows = await db.select({
        id: properties.id,
        street: properties.street,
        houseNumber: properties.houseNumber,
        city: properties.city,
      }).from(properties).where(eq(properties.customerId, input.customerId)).limit(1);
      const property = propertyRows[0];
      const propertyAddress = property
        ? `${property.street} ${property.houseNumber}, ${property.city}`
        : undefined;

      const customerName = customer.type === "bedrijf" || customer.type === "vastgoed"
        ? (customer.companyName || customer.email)
        : `${customer.firstName || ""} ${customer.lastName || ""}`.trim() || customer.email;

      let acceptanceReservationId: string | null = null;
      if (isWoningPaspoortAcceptanceActive()) {
        if (customer.userId) {
          throw new TRPCError({ code: "CONFLICT", message: "Een bestaand account wordt niet gewijzigd door deze tijdelijke acceptatieproef." });
        }
        if (!property || !bindWoningPaspoortAcceptanceIdentity({ email: customer.email, customerId: customer.id, propertyId: property.id })) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Deze tijdelijke acceptatieproef is niet aan dit synthetische dossier gebonden." });
        }
        acceptanceReservationId = reserveWoningPaspoortAcceptanceAction({
          email: customer.email,
          action: "invitation",
          customerId: customer.id,
          propertyId: property.id,
        });
        if (!acceptanceReservationId) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "De tijdelijke uitnodigingslimiet is bereikt of verlopen." });
        }
      }

      // Existing linked accounts must not receive a registration link: /registreren
      // rejects an email that already exists. Send a neutral login link instead.
      if (customer.userId) {
        const loginUrl = `${input.origin}/login`;
        const emailResult = await sendPortalAccessEmail({
          to: customer.email,
          name: customerName,
          loginUrl,
          propertyAddress,
        });
        return {
          success: true,
          emailSent: emailResult.success,
          deliveryKind: "existing_account" as const,
        };
      }

      // Generate invite token; acceptance links are deliberately short-lived.
      const { randomBytes } = await import("crypto");
      const token = randomBytes(48).toString("hex");
      const expiresAt = new Date(Date.now() + (acceptanceReservationId ? WONINGPASPOORT_ACCEPTANCE_TOKEN_MS : 7 * 24 * 60 * 60 * 1000));

      try {
        await db.insert(invitations).values({
          customerId: input.customerId,
          email: customer.email,
          token,
          invitedBy: ctx.user.id,
          expiresAt,
        });

        const inviteUrl = `${input.origin}/registreren?invite=${token}&email=${encodeURIComponent(customer.email)}`;
        const emailResult = await sendInvitationEmail({
          to: customer.email,
          name: customerName,
          inviteUrl,
          propertyAddress,
          invitedBy: ctx.user.name || "Comfortabel",
          acceptanceReservationId: acceptanceReservationId ?? undefined,
        });
        if (!emailResult.success && acceptanceReservationId) {
          await db.delete(invitations).where(eq(invitations.token, token));
          releaseWoningPaspoortAcceptanceReservation(acceptanceReservationId);
        }

        return {
          success: true,
          emailSent: emailResult.success,
          inviteUrl,
        };
      } catch (error) {
        if (acceptanceReservationId) {
          await db.delete(invitations).where(eq(invitations.token, token));
          releaseWoningPaspoortAcceptanceReservation(acceptanceReservationId);
        }
        throw error;
      }
    }),

  // List invitations for a customer
  listByCustomer: adminProcedure
    .input(z.object({ customerId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return db.select().from(invitations)
        .where(eq(invitations.customerId, input.customerId))
        .orderBy(desc(invitations.createdAt));
    }),
});

// ─── Passport router (1.0 address-bound model) ────────────────────────────────

const passportRouter = t.router({
  /**
   * Unified create-or-claim flow used by BOTH client self-registration and
   * admin creation. Computes normalizedAddressKey, checks for an existing
   * active passport at that address, and either:
   *   - creates a new passport with the actor as active owner, OR
   *   - registers a pending_applicant claim (NO access) awaiting admin confirm.
   */
  createOrClaim: protectedProcedure
    .input(
      z.object({
        street: z.string().min(1),
        houseNumber: z.string().min(1),
        addition: z.string().optional(),
        houseLetter: z.string().optional(),
        postalCode: z.string().min(1),
        city: z.string().min(1),
        propertyType: z
          .enum(["tussenwoning", "hoekwoning", "vrijstaand", "appartement", "bedrijfspand", "overig"])
          .optional(),
        buildYear: z.number().optional(),
        surfaceM2: z.number().optional(),
        residents: z.number().optional(),
        addressSource: z.enum(["customer", "admin", "bag", "import", "migration"]).optional(),
        bagObjectId: z.string().max(32).optional(),
        bagNumberDesignationId: z.string().max(32).optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      // Validate Dutch postal code so a clear typo is caught before we create
      // or claim a passport. The normalized key is casing/spacing independent,
      // but we still reject obviously malformed postal codes early.
      if (!isValidDutchPostalCode(input.postalCode)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Ongeldige postcode. Gebruik het formaat 1234 AB.",
        });
      }
      input = { ...input, postalCode: normalizeDutchPostalCode(input.postalCode) };
      const role = ctx.user.role as AccountRole;
      const passport = await retryQuickActivateTransaction(() => db.transaction(async tx =>
        createOrClaimPassport(tx, {
          address: { ...input, source: input.addressSource ?? (role === "user" ? "customer" : "admin") },
          residentUserId: ctx.user.id, actorUserId: ctx.user.id, actorRole: role,
          awaitingValidation: role === "user", ipAddress: clientIp(ctx.req),
          initialFields: { propertyType: input.propertyType, buildYear: input.buildYear, surfaceM2: input.surfaceM2, residents: input.residents },
        })
      ));
      if (passport.outcome === "created") {
        // Preserve existing data point enrichment after the critical transaction.
        syncNewProperty(passport.propertyId, {
          street: input.street, houseNumber: input.houseNumber, postalCode: input.postalCode,
          city: input.city, propertyType: input.propertyType ?? "tussenwoning",
          buildYear: input.buildYear, surfaceM2: input.surfaceM2, residents: input.residents,
        }, ctx.user.id).catch(() => {});
        try {
          const existingProfile = await db.select({ id: userProfile.id }).from(userProfile).where(eq(userProfile.userId, ctx.user.id)).limit(1);
          if (!existingProfile[0]) await db.insert(userProfile).values({ userId: ctx.user.id, preferredContact: "email", marketingOptIn: false });
        } catch { console.warn("[passport.createOrClaim] Profile projection deferred"); }
      }
      return passport;
    }),

  /** Personal "Eigen Huis Dossier" profile of the current user (Category C data). */
  myProfile: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    const rows = await db.select().from(userProfile).where(eq(userProfile.userId, ctx.user.id)).limit(1);
    if (rows[0]) return rows[0];
    // Lazily create the dossier shell if it does not exist yet.
    await db.insert(userProfile).values({ userId: ctx.user.id, preferredContact: "email", marketingOptIn: false });
    const created = await db.select().from(userProfile).where(eq(userProfile.userId, ctx.user.id)).limit(1);
    return created[0];
  }),

  /** Update own personal dossier — only Category C personal fields. */
  updateMyProfile: protectedProcedure
    .input(
      z.object({
        phone: z.string().max(30).optional(),
        preferredContact: z.enum(["email", "phone", "none"]).optional(),
        marketingOptIn: z.boolean().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const existing = await db.select({ id: userProfile.id }).from(userProfile).where(eq(userProfile.userId, ctx.user.id)).limit(1);
      if (!existing[0]) {
        await db.insert(userProfile).values({ userId: ctx.user.id, preferredContact: "email", marketingOptIn: false });
      }
      await db.update(userProfile).set({
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.preferredContact !== undefined ? { preferredContact: input.preferredContact } : {}),
        ...(input.marketingOptIn !== undefined ? { marketingOptIn: input.marketingOptIn } : {}),
      }).where(eq(userProfile.userId, ctx.user.id));
      return { success: true };
    }),

  /** Passports the current user can actually see (active membership or legacy link). */
  myPassports: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    const visibleIds = await visiblePropertyIdsForUser(db, ctx.user.id);
    if (visibleIds.length === 0) return [];
    const all = await db.select().from(properties).orderBy(desc(properties.createdAt));
    return all.filter((p) => visibleIds.includes(p.id) && p.isActive);
  }),

  /** Pending claims the current user has submitted (shown as "Aanvraag ontvangen"). */
  myPendingClaims: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    // A claimant needs a receipt/status only. Do not reveal passport address,
    // financial, technical or other property data before claim confirmation.
    const rows = await db
      .select({
        memberId: propertyMembers.id,
        status: propertyMembers.status,
        role: propertyMembers.role,
        createdAt: propertyMembers.createdAt,
      })
      .from(propertyMembers)
      .where(and(eq(propertyMembers.userId, ctx.user.id), eq(propertyMembers.status, "pending")));
    return rows;
  }),

  // ── Admin/staff claim management ──────────────────────────────────────────

  /** List all pending claims awaiting confirmation. */
  listClaims: staffProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    const rows = await db
      .select({
        memberId: propertyMembers.id,
        propertyId: propertyMembers.propertyId,
        userId: propertyMembers.userId,
        role: propertyMembers.role,
        status: propertyMembers.status,
        createdAt: propertyMembers.createdAt,
        userName: users.name,
        userEmail: users.email,
        street: properties.street,
        houseNumber: properties.houseNumber,
        postalCode: properties.postalCode,
        city: properties.city,
      })
      .from(propertyMembers)
      .innerJoin(users, eq(users.id, propertyMembers.userId))
      .innerJoin(properties, eq(properties.id, propertyMembers.propertyId))
      .where(eq(propertyMembers.status, "pending"))
      .orderBy(desc(propertyMembers.createdAt));
    return rows;
  }),

  /**
   * Optie A — properties awaiting Comfortabel validation (self-created by a
   * client). Distinct from claims: here the actor IS the owner, the property
   * just needs a 0-meting/validation before value features unlock.
   */
  listPendingValidation: staffProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    return db
      .select({
        propertyId: properties.id,
        street: properties.street,
        houseNumber: properties.houseNumber,
        postalCode: properties.postalCode,
        city: properties.city,
        propertyType: properties.propertyType,
        createdAt: properties.createdAt,
        ownerName: users.name,
        ownerEmail: users.email,
      })
      .from(properties)
      .leftJoin(users, eq(users.id, properties.createdByUserId))
      .where(and(eq(properties.status, "wacht_op_validatie"), eq(properties.isActive, true)))
      .orderBy(desc(properties.createdAt));
  }),

  /**
   * Validate (release) a property that was awaiting validation. Moves it out of
   * "wacht_op_validatie" so Woning Score, reports and Mati unlock for the owner.
   */
  validateProperty: staffProcedure
    .input(z.object({ propertyId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const before = await db
        .select({ id: properties.id, status: properties.status })
        .from(properties)
        .where(eq(properties.id, input.propertyId))
        .limit(1);
      if (!before[0]) throw new TRPCError({ code: "NOT_FOUND" });
      await db
        .update(properties)
        .set({ status: "gevalideerd" })
        .where(eq(properties.id, input.propertyId));
      await writeAudit(db, {
        actorUserId: ctx.user.id,
        action: "property.validate",
        entityType: "property",
        entityId: input.propertyId,
        previousValue: { status: before[0].status },
        newValue: { status: "gevalideerd" },
        ipAddress: clientIp(ctx.req),
      });
      return { success: true };
    }),

  /** Members of one property (admin role-management view). */
  listMembers: staffProcedure
    .input(z.object({ propertyId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return db
        .select({
          memberId: propertyMembers.id,
          userId: propertyMembers.userId,
          role: propertyMembers.role,
          status: propertyMembers.status,
          confirmedAt: propertyMembers.confirmedAt,
          userName: users.name,
          userEmail: users.email,
        })
        .from(propertyMembers)
        .innerJoin(users, eq(users.id, propertyMembers.userId))
        .where(eq(propertyMembers.propertyId, input.propertyId));
    }),

  /** Confirm a pending claim: assign a real role and activate it. */
  confirmClaim: adminProcedure
    .input(
      z.object({
        memberId: z.number(),
        role: z.enum(["owner", "tenant", "partner", "business_manager"]).default("owner"),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const before = await db
        .select()
        .from(propertyMembers)
        .where(eq(propertyMembers.id, input.memberId))
        .limit(1);
      if (!before[0]) throw new TRPCError({ code: "NOT_FOUND" });
      await db
        .update(propertyMembers)
        .set({ role: input.role, status: "active", confirmedBy: ctx.user.id, confirmedAt: new Date() })
        .where(eq(propertyMembers.id, input.memberId));
      await writeAudit(db, {
        actorUserId: ctx.user.id,
        action: "member.confirm",
        entityType: "propertyMember",
        entityId: input.memberId,
        previousValue: { role: before[0].role, status: before[0].status },
        newValue: { role: input.role, status: "active" },
        ipAddress: clientIp(ctx.req),
      });
      return { success: true };
    }),

  /** Mark onboarding as completed for the current user and auto-set Founding Member if ≤100 users. */
  completeOnboarding: protectedProcedure.mutation(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    // Count total users to determine founding member eligibility.
    const countResult = await db.select({ id: users.id }).from(users);
    const isFoundingMember = countResult.length <= 100;
    await db.update(users).set({
      onboardingCompletedAt: new Date(),
      isFoundingMember,
    }).where(eq(users.id, ctx.user.id));
    return { success: true, isFoundingMember };
  }),

  /** Get completeness score for a property (includes document/photo counts). */
  completeness: protectedProcedure
    .input(z.object({ propertyId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await assertPropertyAccess(db, { id: ctx.user.id, role: ctx.user.role as AccountRole }, input.propertyId);
      const [prop] = await db.select().from(properties).where(eq(properties.id, input.propertyId)).limit(1);
      if (!prop) throw new TRPCError({ code: "NOT_FOUND" });
      // Count documents and photos for this property.
      const docs = await db.select({ id: documents.id, type: documents.type }).from(documents).where(eq(documents.propertyId, input.propertyId));
      const documentCount = docs.filter(d => d.type !== "foto").length;
      const photoCount = docs.filter(d => d.type === "foto").length;
      // Get user profile for phone/contact.
      const [profile] = await db.select().from(userProfile).where(eq(userProfile.userId, ctx.user.id)).limit(1);
      const completion = calculateCompleteness({
        buildYear: prop.buildYear,
        surfaceM2: prop.surfaceM2,
        propertyType: prop.propertyType,
        energyLabel: prop.energyLabel,
        ownershipType: prop.ownershipType,
        foundationType: prop.foundationType,
        roofType: prop.roofType,
        heatingSystem: prop.heatingSystem,
        glazingType: prop.glazingType,
        wallInsulation: prop.wallInsulation,
        wozValue: prop.wozValue,
        purchasePrice: prop.purchasePrice,
        documentCount,
        photoCount,
        profilePhone: profile?.phone,
        preferredContact: profile?.preferredContact,
      });
      void projectAcquisitionMilestones(db, { userId: ctx.user.id, userRole: ctx.user.role, propertyId: input.propertyId, completenessScore: completion.score });
      return completion;
    }),

  /** Request a 0-meting (physical inspection) for a property. */
  requestZeroMeasurement: protectedProcedure
    .input(z.object({
      propertyId: z.number(),
      phone: z.string().min(6).max(30),
      preferredDate: z.string().min(1),
      notes: z.string().max(500).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await assertPropertyAccess(db, { id: ctx.user.id, role: ctx.user.role as AccountRole }, input.propertyId);
      const [prop] = await db.select().from(properties).where(eq(properties.id, input.propertyId)).limit(1);
      if (!prop) throw new TRPCError({ code: "NOT_FOUND" });
      const serviceArea = decideServiceArea({ postalCode: prop.postalCode, countryCode: "NL" });
      if (!serviceArea.inStandardArea) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: serviceAreaUserMessage(serviceArea) });
      }
      const res = await db.insert(zeroMeasurementRequests).values({
        userId: ctx.user.id,
        propertyId: input.propertyId,
        phone: input.phone,
        preferredDate: input.preferredDate,
        notes: input.notes,
        status: "aangevraagd",
        capacityDecision: "pending",
        paymentStatus: "not_requested",
      });
      const reqId = Number((res[0] as any).insertId);
      // Notify Comfortabel owner.
      await notifyOwner({
        title: `Nieuwe 0-meting aanvraag — ${prop.street} ${prop.houseNumber}, ${prop.city}`,
        content: `Gebruiker ${ctx.user.name} (${ctx.user.email}) heeft een 0-meting aangevraagd.\n\nAdres: ${prop.street} ${prop.houseNumber}, ${prop.postalCode} ${prop.city}\nTelefoon: ${input.phone}\nVoorkeursdatum: ${input.preferredDate}\n${input.notes ? `Opmerkingen: ${input.notes}` : ""}`,
      });
      return { success: true, requestId: reqId };
    }),

  /** Staff reviews capacity; no payment provider is called. */
  reviewZeroMeasurementCapacity: staffProcedure
    .input(z.object({ id: z.number(), decision: z.enum(["approved", "rejected"]), note: z.string().max(500).optional() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [request] = await db.select().from(zeroMeasurementRequests).where(eq(zeroMeasurementRequests.id, input.id)).limit(1);
      if (!request) throw new TRPCError({ code: "NOT_FOUND" });
      try {
        const transition = capacityReviewTransition(request, input.decision);
        await db.update(zeroMeasurementRequests).set({
          status: transition.status,
          capacityDecision: transition.capacityDecision,
          capacityReviewedAt: new Date(),
          capacityReviewedBy: ctx.user.id,
          notes: input.note ?? request.notes,
        }).where(eq(zeroMeasurementRequests.id, input.id));
        await writeAudit(db, {
          actorUserId: ctx.user.id,
          action: "zeroMeasurement.capacityReview",
          entityType: "zeroMeasurementRequest",
          entityId: input.id,
          previousValue: { status: request.status, capacityDecision: request.capacityDecision },
          newValue: transition,
          ipAddress: clientIp(ctx.req),
        });
        return { success: true, ...transition };
      } catch (error) {
        if (error instanceof ZeroMeasurementWorkflowError)
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: error.message });
        throw error;
      }
    }),
  /** Confirm an available slot after capacity approval. */
  confirmZeroMeasurementAvailability: staffProcedure
    .input(z.object({ id: z.number(), available: z.boolean() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [request] = await db.select().from(zeroMeasurementRequests).where(eq(zeroMeasurementRequests.id, input.id)).limit(1);
      if (!request) throw new TRPCError({ code: "NOT_FOUND" });
      try {
        const transition = availabilityTransition(request, input.available);
        await db.update(zeroMeasurementRequests).set({
          status: transition.status,
          availabilityConfirmedAt: new Date(),
          availabilityConfirmedBy: ctx.user.id,
        }).where(eq(zeroMeasurementRequests.id, input.id));
        await writeAudit(db, {
          actorUserId: ctx.user.id,
          action: "zeroMeasurement.availabilityConfirmed",
          entityType: "zeroMeasurementRequest",
          entityId: input.id,
          newValue: transition,
          ipAddress: clientIp(ctx.req),
        });
        return { success: true, ...transition };
      } catch (error) {
        if (error instanceof ZeroMeasurementWorkflowError)
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: error.message });
        throw error;
      }
    }),
  /** Create an idempotent local payment request only after both pre-checks. */
  issueZeroMeasurementPaymentRequest: staffProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [request] = await db.select().from(zeroMeasurementRequests).where(eq(zeroMeasurementRequests.id, input.id)).limit(1);
      if (!request) throw new TRPCError({ code: "NOT_FOUND" });
      try {
        const transition = paymentRequestTransition(request, input.id);
        if (!transition.reused) {
          await db.update(zeroMeasurementRequests).set({
            status: transition.status,
            orderId: transition.orderId,
            paymentStatus: "requested",
            paymentRequestedAt: new Date(),
          }).where(eq(zeroMeasurementRequests.id, input.id));
          await writeAudit(db, {
            actorUserId: ctx.user.id,
            action: "zeroMeasurement.paymentRequestCreated",
            entityType: "zeroMeasurementRequest",
            entityId: input.id,
            newValue: { ...transition, providerCall: false },
            ipAddress: clientIp(ctx.req),
          });
        }
        return { success: true, ...transition, providerCall: false };
      } catch (error) {
        if (error instanceof ZeroMeasurementWorkflowError)
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: error.message });
        throw error;
      }
    }),
  /** List all 0-meting requests (admin). */
  listZeroMeasurements: staffProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    return db
      .select({
        id: zeroMeasurementRequests.id,
        status: zeroMeasurementRequests.status,
        capacityDecision: zeroMeasurementRequests.capacityDecision,
        availabilityConfirmedAt: zeroMeasurementRequests.availabilityConfirmedAt,
        orderId: zeroMeasurementRequests.orderId,
        paymentStatus: zeroMeasurementRequests.paymentStatus,
        phone: zeroMeasurementRequests.phone,
        preferredDate: zeroMeasurementRequests.preferredDate,
        notes: zeroMeasurementRequests.notes,
        createdAt: zeroMeasurementRequests.createdAt,
        propertyId: zeroMeasurementRequests.propertyId,
        street: properties.street,
        houseNumber: properties.houseNumber,
        postalCode: properties.postalCode,
        city: properties.city,
        userName: users.name,
        userEmail: users.email,
      })
      .from(zeroMeasurementRequests)
      .innerJoin(properties, eq(properties.id, zeroMeasurementRequests.propertyId))
      .innerJoin(users, eq(users.id, zeroMeasurementRequests.userId))
      .orderBy(desc(zeroMeasurementRequests.createdAt));
  }),

  /** Update the status of a 0-meting request (staff only). */
  updateZeroMeasurementStatus: staffProcedure
    .input(z.object({
      id: z.number(),
      status: z.enum(["aangevraagd", "capaciteit_in_review", "capaciteit_goedgekeurd", "capaciteit_afgewezen", "beschikbaar_bevestigd", "betaalverzoek_verzonden", "betaald", "ingepland", "uitgevoerd", "geannuleerd"]),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [request] = await db.select().from(zeroMeasurementRequests).where(eq(zeroMeasurementRequests.id, input.id)).limit(1);
      if (!request) throw new TRPCError({ code: "NOT_FOUND" });
      if (input.status === "ingepland") {
        try {
          schedulingTransition(request);
        } catch (error) {
          if (error instanceof ZeroMeasurementWorkflowError)
            throw new TRPCError({ code: "PRECONDITION_FAILED", message: error.message });
          throw error;
        }
      }
      if (["betaald", "betaalverzoek_verzonden", "beschikbaar_bevestigd", "capaciteit_goedgekeurd"].includes(input.status) && request.status !== input.status) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Gebruik de specifieke Nulmeting-workflowactie voor deze status.",
        });
      }
      await db
        .update(zeroMeasurementRequests)
        .set({ status: input.status })
        .where(eq(zeroMeasurementRequests.id, input.id));
      await writeAudit(db, {
        actorUserId: ctx.user.id,
        action: "zeroMeasurement.statusUpdate",
        entityType: "zeroMeasurementRequest",
        entityId: input.id,
        newValue: { status: input.status },
        ipAddress: clientIp(ctx.req),
      });
      return { success: true };
    }),

  /** Reject or revoke a claim/membership. */
  revokeMember: adminProcedure
    .input(z.object({ memberId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const before = await db
        .select()
        .from(propertyMembers)
        .where(eq(propertyMembers.id, input.memberId))
        .limit(1);
      if (!before[0]) throw new TRPCError({ code: "NOT_FOUND" });
      await db
        .update(propertyMembers)
        .set({ status: "revoked" })
        .where(eq(propertyMembers.id, input.memberId));
      await writeAudit(db, {
        actorUserId: ctx.user.id,
        action: "member.revoke",
        entityType: "propertyMember",
        entityId: input.memberId,
        previousValue: { status: before[0].status },
        newValue: { status: "revoked" },
        ipAddress: clientIp(ctx.req),
      });
      return { success: true };
    }),
});

// ─── Change requests router (A/B field workflow) ──────────────────────────────

const changeRequestsRouter = t.router({
  /** Submit a change request for a locked (A/B) field, or apply C directly. */
  create: protectedProcedure
    .input(
      z.object({
        propertyId: z.number(),
        fieldName: z.string().min(1),
        proposedValue: z.string(),
        note: z.string().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      // Must at least be able to access the property.
      const role = ctx.user.role as AccountRole;
      const allowed = await canUserAccessProperty(db, { id: ctx.user.id, role }, input.propertyId);
      if (!allowed) throw new TRPCError({ code: "FORBIDDEN" });
      const category = fieldCategory(input.fieldName);
      const membership = await getMembership(db, ctx.user.id, input.propertyId);
      // Category C fields don't use change requests.
      if (
        !requiresChangeRequest({
          category,
          accountRole: role,
          memberRole: membership.memberRole,
          memberStatus: membership.memberStatus,
        })
      ) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Dit veld kan direct gewijzigd worden en vereist geen wijzigverzoek.",
        });
      }
      const prop = await db.select().from(properties).where(eq(properties.id, input.propertyId)).limit(1);
      const currentValue = prop[0] ? String((prop[0] as any)[input.fieldName] ?? "") : "";
      const res = await db.insert(changeRequests).values({
        propertyId: input.propertyId,
        requestedBy: ctx.user.id,
        fieldCategory: category === "C" ? "A" : (category as "A" | "B"),
        fieldName: input.fieldName,
        currentValue,
        proposedValue: input.proposedValue,
        note: input.note,
        status: "open",
      });
      const id = Number((res[0] as any).insertId);
      await writeAudit(db, {
        actorUserId: ctx.user.id,
        action: "changeRequest.create",
        entityType: "changeRequest",
        entityId: id,
        newValue: { fieldName: input.fieldName, proposedValue: input.proposedValue },
        ipAddress: clientIp(ctx.req),
      });
      return { id };
    }),

  /** List the current user's own change requests (any status), newest first. */
  listMine: protectedProcedure
    .input(z.object({ propertyId: z.number().optional() }).optional())
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const conds = [eq(changeRequests.requestedBy, ctx.user.id)];
      if (input?.propertyId) conds.push(eq(changeRequests.propertyId, input.propertyId));
      return db
        .select()
        .from(changeRequests)
        .where(and(...conds))
        .orderBy(desc(changeRequests.createdAt));
    }),

  /** List all open change requests (staff review queue). */
  listOpen: staffProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    return db
      .select({
        id: changeRequests.id,
        propertyId: changeRequests.propertyId,
        requestedBy: changeRequests.requestedBy,
        fieldCategory: changeRequests.fieldCategory,
        fieldName: changeRequests.fieldName,
        currentValue: changeRequests.currentValue,
        proposedValue: changeRequests.proposedValue,
        note: changeRequests.note,
        status: changeRequests.status,
        createdAt: changeRequests.createdAt,
        requesterName: users.name,
        requesterEmail: users.email,
      })
      .from(changeRequests)
      .innerJoin(users, eq(users.id, changeRequests.requestedBy))
      .where(eq(changeRequests.status, "open"))
      .orderBy(desc(changeRequests.createdAt));
  }),

  /** Approve a change request: apply the proposed value to the property field. */
  approve: managerProcedure
    .input(z.object({ id: z.number(), reviewNote: z.string().optional() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const cr = await db.select().from(changeRequests).where(eq(changeRequests.id, input.id)).limit(1);
      if (!cr[0]) throw new TRPCError({ code: "NOT_FOUND" });
      if (cr[0].status !== "open") throw new TRPCError({ code: "BAD_REQUEST", message: "Verzoek is al afgehandeld." });
      // Apply to property (only known columns).
      const field = cr[0].fieldName;
      await db
        .update(properties)
        .set({ [field]: cr[0].proposedValue } as any)
        .where(eq(properties.id, cr[0].propertyId));
      await db
        .update(changeRequests)
        .set({ status: "approved", reviewedBy: ctx.user.id, reviewedAt: new Date(), reviewNote: input.reviewNote })
        .where(eq(changeRequests.id, input.id));
      await writeAudit(db, {
        actorUserId: ctx.user.id,
        action: "changeRequest.approve",
        entityType: "property",
        entityId: cr[0].propertyId,
        previousValue: { [field]: cr[0].currentValue },
        newValue: { [field]: cr[0].proposedValue },
        ipAddress: clientIp(ctx.req),
      });
      return { success: true };
    }),

  /** Reject a change request without applying it. */
  reject: managerProcedure
    .input(z.object({ id: z.number(), reviewNote: z.string().optional() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const cr = await db.select().from(changeRequests).where(eq(changeRequests.id, input.id)).limit(1);
      if (!cr[0]) throw new TRPCError({ code: "NOT_FOUND" });
      await db
        .update(changeRequests)
        .set({ status: "rejected", reviewedBy: ctx.user.id, reviewedAt: new Date(), reviewNote: input.reviewNote })
        .where(eq(changeRequests.id, input.id));
      await writeAudit(db, {
        actorUserId: ctx.user.id,
        action: "changeRequest.reject",
        entityType: "changeRequest",
        entityId: input.id,
        ipAddress: clientIp(ctx.req),
      });
      return { success: true };
    }),
});

// ─── Service requests router (handmatige ontzorgingsproef) ─────────────────────

const serviceRequestsRouter = t.router({
  listMine: protectedProcedure
    .input(z.object({ propertyId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await assertPropertyAccess(db, { id: ctx.user.id, role: ctx.user.role as AccountRole }, input.propertyId);
      return db
        .select()
        .from(serviceRequests)
        .where(and(eq(serviceRequests.propertyId, input.propertyId), eq(serviceRequests.requestedBy, ctx.user.id)))
        .orderBy(desc(serviceRequests.createdAt));
    }),

  requestHelp: protectedProcedure
    .input(z.object({
      propertyId: z.number(),
      maintenanceIssueId: z.number(),
      contactPreference: z.enum(["email", "phone", "none"]).default("email"),
      note: z.string().max(500).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await assertPropertyAccess(db, { id: ctx.user.id, role: ctx.user.role as AccountRole }, input.propertyId);

      const [issue] = await db
        .select()
        .from(maintenanceIssues)
        .where(and(eq(maintenanceIssues.id, input.maintenanceIssueId), eq(maintenanceIssues.propertyId, input.propertyId)))
        .limit(1);
      if (!issue) throw new TRPCError({ code: "NOT_FOUND", message: "Onderhoudspunt niet gevonden." });
      if (!canRequestHelpForIssue(issue.status)) throw new TRPCError({ code: "BAD_REQUEST", message: "Voor een afgerond onderhoudspunt is geen hulpverzoek nodig." });

      const [existing] = await db
        .select({ id: serviceRequests.id, status: serviceRequests.status })
        .from(serviceRequests)
        .where(and(
          eq(serviceRequests.propertyId, input.propertyId),
          eq(serviceRequests.maintenanceIssueId, input.maintenanceIssueId),
          eq(serviceRequests.requestedBy, ctx.user.id),
          inArray(serviceRequests.status, ACTIVE_SERVICE_REQUEST_STATUSES),
        ))
        .limit(1);
      if (existing) return { success: true, requestId: existing.id, alreadyRequested: true };

      const result = await db.insert(serviceRequests).values({
        propertyId: input.propertyId,
        maintenanceIssueId: input.maintenanceIssueId,
        requestedBy: ctx.user.id,
        contactPreference: input.contactPreference,
        note: normalizeServiceRequestNote(input.note),
        status: "aangevraagd",
      });
      const requestId = Number(result[0].insertId);

      await writeAudit(db, {
        actorUserId: ctx.user.id,
        action: "serviceRequest.create",
        entityType: "serviceRequest",
        entityId: requestId,
        newValue: {
          propertyId: input.propertyId,
          maintenanceIssueId: input.maintenanceIssueId,
          contactPreference: input.contactPreference,
          hasNote: Boolean(input.note),
          status: "aangevraagd",
        },
        ipAddress: clientIp(ctx.req),
      });

      await notifyOwner({
        title: `Hulpverzoek bij onderhoudspunt: ${issue.title}`,
        content: `Er is een handmatig hulpverzoek ingediend voor onderhoudspunt #${input.maintenanceIssueId}. Verzoek-ID: ${requestId}. Contactvoorkeur: ${input.contactPreference}.`,
      });

      return { success: true, requestId, alreadyRequested: false };
    }),
});

// ─── Privacy / AVG router ─────────────────────────────────────────────────────
// This records a minimal case, not customer payloads or document bytes. Erasure
// remains explicitly blocked until storage-byte deletion is independently proven.
const privacyRouter = t.router({
  submit: protectedProcedure
    .input(z.object({ kind: z.enum(PRIVACY_REQUEST_KINDS), note: z.string().max(500).optional() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return createPrivacyRequest(db, {
        requesterUserId: ctx.user.id,
        kind: input.kind,
        note: input.note,
        actorIp: clientIp(ctx.req),
      });
    }),
  listMine: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    return listMyPrivacyRequests(db, ctx.user.id);
  }),
  exportMine: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    return exportMyPrivacyData(db, ctx.user.id);
  }),
  listOpen: adminProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    return db.select({
      id: privacyRequests.id,
      requesterUserId: privacyRequests.requesterUserId,
      kind: privacyRequests.kind,
      status: privacyRequests.status,
      resolutionCode: privacyRequests.resolutionCode,
      createdAt: privacyRequests.createdAt,
      updatedAt: privacyRequests.updatedAt,
    }).from(privacyRequests).orderBy(desc(privacyRequests.createdAt));
  }),
  retentionCandidates: adminProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    return listRetentionCandidates(db);
  }),
  transition: adminProcedure
    .input(z.object({
      requestId: z.number(),
      nextStatus: z.enum(["identity_verified", "in_review", "rejected", "cancelled"]),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return adminTransitionPrivacyRequest(db, {
        ...input,
        actorUserId: ctx.user.id,
        actorIp: clientIp(ctx.req),
      });
    }),
});

// ─── MATI Credits router ──────────────────────────────────────────────────────
// The account summary uses the same property visibility policy as the portal.
// No payment provider is involved in V1; credits are a ledger-only entitlement.
async function getPortalCreditTier(db: any, userId: number): Promise<SubscriptionTier> {
  const visibleIds = await visiblePropertyIdsForUser(db, userId);
  if (visibleIds.length === 0) return "free";
  if (billingV2Enabled()) {
    const rows = await db.select().from(properties).where(inArray(properties.id, visibleIds));
    const projected = await projectBillingProperties(rows, { db });
    const tiers: SubscriptionTier[] = ["free", "digital", "basis", "plus", "premium"];
    return projected.reduce<SubscriptionTier>((best, property) => {
      const candidate = property.subscriptionActive ? property.subscriptionType : "free";
      const tier = candidate === "digital" || candidate === "basis" || candidate === "plus" || candidate === "premium" ? candidate : "free";
      return tiers.indexOf(tier) > tiers.indexOf(best) ? tier : best;
    }, "free");
  }
  const [property] = await db
    .select({ subscriptionType: properties.subscriptionType })
    .from(properties)
    .where(inArray(properties.id, visibleIds))
    .limit(1);
  const tier = property?.subscriptionType;
  return tier === "digital" || tier === "basis" || tier === "plus" || tier === "premium" ? tier : "free";
}

const creditsRouter = t.router({
  summary: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    const tier = await getPortalCreditTier(db, ctx.user.id);
    return getCreditSummary(ctx.user.id, tier);
  }),
  history: protectedProcedure
    .input(z.object({ limit: z.number().int().min(1).max(100).default(50) }).optional())
    .query(async ({ input, ctx }) => {
      try {
        return await listCreditHistory(ctx.user.id, input?.limit ?? 50);
      } catch (error) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: error instanceof Error ? error.message : "Creditgeschiedenis niet beschikbaar" });
      }
    }),
});
const adminControl = t.router({
  overview: adminProcedure.query(() => getAdminOverview()),
  setGlobalFeature: adminProcedure.input(adminFeatureUpdateInput).mutation(({ input, ctx }) => setGlobalFeature(input, ctx)),
  setUserFeature: adminProcedure.input(adminUserFeatureInput).mutation(({ input, ctx }) => setUserFeature(input, ctx)),
  accountErasureDryRun: adminProcedure.input(z.object({ email: z.string().email() })).query(({ input, ctx }) => accountErasureDryRun(input.email, ctx)),
  executeAccountErasure: adminProcedure.input(z.object({ planId: z.string().min(1), confirmation: z.literal("ERASURE-CONFIRM") })).mutation(({ input, ctx }) => executeAccountErasure(input.planId, input.confirmation, ctx)),
  executeStandaloneCustomerErasure: adminProcedure.input(z.object({ customerId: z.number().int().positive(), confirmation: z.literal("CUSTOMER-ERASURE-CONFIRM") })).mutation(({ input, ctx }) => executeStandaloneCustomerErasure(input.customerId, input.confirmation, ctx)),
});
// ─── App router ───────────────────────────────────────────────────────────────
export const appRouter = t.router({
  scoreReports: scoreReportRouter,
  auth: authRouter,
  moneybirdContacts: moneybirdContactsRouter,
  legalConfig: legalConfigRouter,
  profileBDemo: profileBDemoRouter,
  historicalImport: historicalImportRouter,
  invoercentrum: invoercentrumRouter,
  inspectionWorkflow: inspectionWorkflowRouter,
  customers: customersRouter,
  founding100Leads: founding100LeadsRouter,
  properties: propertiesRouter,
  inspections: inspectionsRouter,
  maintenance: maintenanceRouter,
  users: usersRouter,
  documents: documentsRouter,
  subscriptions: subscriptionsRouter,
  invitations: invitationsRouter,
  passport: passportRouter,
  changeRequests: changeRequestsRouter,
  serviceRequests: serviceRequestsRouter,
  privacy: privacyRouter,
  credits: creditsRouter,
  adminControl,
});

export type AppRouter = typeof appRouter;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function scoreToGrade(score: number): "A" | "B" | "C" | "D" | "E" {
  if (score >= 85) return "A";
  if (score >= 70) return "B";
  if (score >= 55) return "C";
  if (score >= 40) return "D";
  return "E";
}

function getDefaultChecklistItems(type: string) {
  const base = [
    // Installaties
    { category: "Installaties", subcategory: "CV", question: "CV-ketel: staat en ouderdom" },
    { category: "Installaties", subcategory: "CV", question: "CV-ketel: laatste onderhoud" },
    { category: "Installaties", subcategory: "Ventilatie", question: "Ventilatiesysteem: werking en reiniging" },
    { category: "Installaties", subcategory: "Elektra", question: "Meterkast: staat en veiligheid" },
    { category: "Installaties", subcategory: "Elektra", question: "Rookmelders: aanwezig en werkend" },
    { category: "Installaties", subcategory: "Water", question: "Waterleidingen: zichtbare staat" },
    // Bouwkundig
    { category: "Bouwkundig", subcategory: "Dak", question: "Dakbedekking: staat en leeftijd" },
    { category: "Bouwkundig", subcategory: "Dak", question: "Dakgoten: vrij en functioneel" },
    { category: "Bouwkundig", subcategory: "Gevel", question: "Gevel: schilderwerk en kitwerk" },
    { category: "Bouwkundig", subcategory: "Kozijnen", question: "Kozijnen: staat en afdichting" },
    { category: "Bouwkundig", subcategory: "Fundering", question: "Fundering: zichtbare scheuren of verzakking" },
    // Veiligheid
    { category: "Veiligheid", subcategory: "Brand", question: "Rookmelders: aanwezig op elke verdieping" },
    { category: "Veiligheid", subcategory: "Brand", question: "Koolmonoxidemelder: aanwezig bij CV" },
    { category: "Veiligheid", subcategory: "Inbraak", question: "Sloten: kwaliteit en staat" },
    // Vocht & Ventilatie
    { category: "Vocht & Ventilatie", subcategory: "Vocht", question: "Vochtplekken: aanwezig in muren/plafond" },
    { category: "Vocht & Ventilatie", subcategory: "Vocht", question: "Schimmel: aanwezig in badkamer/keuken" },
    { category: "Vocht & Ventilatie", subcategory: "Ventilatie", question: "Ventilatie badkamer: functioneel" },
    { category: "Vocht & Ventilatie", subcategory: "Ventilatie", question: "Ventilatie keuken: functioneel" },
    // Energie
    { category: "Energie", subcategory: "Isolatie", question: "Dakisolatie: aanwezig en staat" },
    { category: "Energie", subcategory: "Isolatie", question: "Gevelisolatie: aanwezig" },
    { category: "Energie", subcategory: "Glas", question: "Beglazing: dubbel glas aanwezig" },
    { category: "Energie", subcategory: "Label", question: "Energielabel: bekend en actueel" },
  ];

  return base;
}
