import { assertQuickActivatePilotRecipient, assertQuickActivatePilotRequest, reserveQuickActivatePilotActivation,
  readQuickActivatePilotPolicy, checkQuickActivatePilotLedger, QUICK_ACTIVATE_PILOT_ORIGIN, type QuickActivatePilotProof } from "./quickActivatePilot";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { z } from "zod";
import { consents, userProfile, users } from "../drizzle/schema";
import { quickActivateRequests, type QuickActivateRequest } from "../drizzle/quickActivateSchema";
import { isCampaignId } from "../shared/landingPages";
import { hasValidRegistrationConsent } from "../shared/registrationContract";
import { normalizeAddressKey, type AccountRole } from "./lib/passport";
import { writeCriticalAudit } from "./lib/audit";
import { createOrClaimPassport, type PassportAddress } from "./passportCreateOrClaim";

export const QUICK_ACTIVATE_TOKEN_MS = 24 * 60 * 60 * 1000;
const attributionId = z.string().trim().max(128).regex(/^[a-zA-Z0-9_-]+$/).optional();
export const quickActivateRequestSchema = z.object({
  addressToken: z.string().min(1).max(4096), firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100), email: z.string().trim().email().max(320).transform(v => v.toLowerCase()),
  termsAccepted: z.literal(true), privacyVersion: z.string().max(80), termsVersion: z.string().max(80),
  followupConsent: z.boolean().default(false), analyticsConsent: z.boolean().default(false),
  campaignId: attributionId, funnelId: attributionId, pageSlug: attributionId.default("free-passport"),
  requestKey: z.string().min(16).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  mode: z.enum(["self_service", "assisted"]), residentConsent: z.boolean().optional(),
  honeypot: z.string().max(200).optional(), startedAt: z.number().int().positive().optional(),
}).strict().superRefine((input, context) => {
  if (input.analyticsConsent && (!input.funnelId || !z.uuid().safeParse(input.funnelId).success))
    context.addIssue({ code: "custom", path: ["funnelId"], message: "Een geldig funnelnummer is vereist voor analytics." });
  if (input.analyticsConsent && input.campaignId !== undefined && !isCampaignId(input.campaignId))
    context.addIssue({ code: "custom", path: ["campaignId"], message: "Onbekende campagne." });
});
export type QuickActivateInput = z.infer<typeof quickActivateRequestSchema>;
export type QuickActivateActor = { id: number; role: AccountRole; isActive: boolean };
export type QuickActivateAcquisitionEvent = {
  eventType: "registration_submitted" | "verification_email_sent" | "activation_confirmed";
  requestKey: string; campaignId?: string; funnelId?: string; pageSlug: string; analyticsConsent: true; initiatedByUserId?: number;
};
export type SendQuickVerification = (input: { to: string; name: string; verifyUrl: string }) => Promise<{ success: boolean; error?: string }>;
export class QuickActivateError extends Error {
  constructor(readonly code: string, readonly status: number, message: string) { super(message); }
}
export const hashQuickActivateToken = (token: string) => createHash("sha256").update(token).digest("hex");

function sqlRace(error: any): boolean {
  const code = error?.code ?? error?.cause?.code;
  return ["ER_DUP_ENTRY", "ER_LOCK_DEADLOCK", "ER_LOCK_WAIT_TIMEOUT"].includes(code);
}
export async function retryQuickActivateTransaction<T>(operation: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await operation(); }
    catch (error) { if (attempt >= 3 || !sqlRace(error)) throw error; await new Promise(resolve => setTimeout(resolve, 15 * (attempt + 1))); }
  }
}
async function lockedFirst(query: any): Promise<any> {
  if (typeof query.for === "function") query = query.for("update");
  return (await query.limit(1))[0];
}
function assertActor(input: QuickActivateInput, actor: QuickActivateActor | null) {
  if (input.mode !== "assisted") return;
  if (!actor?.isActive || !Number.isSafeInteger(actor.id) || actor.id <= 0 || actor.id > 2147483647 || !["comfortabel_employee", "manager", "admin"].includes(actor.role))
    throw new QuickActivateError("STAFF_SESSION_REQUIRED", 403, "Een actieve medewerkerssessie is vereist.");
  if (input.residentConsent !== true)
    throw new QuickActivateError("RESIDENT_CONSENT_REQUIRED", 400, "Bevestig dat de bewoner om deze activatie heeft gevraagd.");
}
async function emit(event: QuickActivateAcquisitionEvent, callback?: (event: QuickActivateAcquisitionEvent) => Promise<unknown>) {
  if (callback) { try { await callback(event); } catch { /* Analytics failure must never retry a committed identity mutation. */ } }
}
function eventFor(row: QuickActivateRequest, eventType: QuickActivateAcquisitionEvent["eventType"]): QuickActivateAcquisitionEvent {
  return { eventType, requestKey: row.requestKey!, campaignId: row.campaignId ?? undefined,
    funnelId: row.funnelId ?? undefined, pageSlug: row.pageSlug, analyticsConsent: true, initiatedByUserId: row.initiatedByUserId ?? undefined };
}

/** Replay committed facts through the existing funnel+stage deduplication.
 * This is opportunistic repair, not guaranteed delivery or an identity retry. */
async function emitCommittedAcquisition(row: QuickActivateRequest, callback?: (event: QuickActivateAcquisitionEvent) => Promise<unknown>) {
  if (!row.analyticsConsent || !row.requestKey || !row.email) return;
  await emit(eventFor(row, "registration_submitted"), callback);
  if (row.deliveryStatus === "sent") await emit(eventFor(row, "verification_email_sent"), callback);
  if (row.status === "confirmed" && row.confirmedAt) await emit(eventFor(row, "activation_confirmed"), callback);
}

export async function requestQuickActivation(db: any, input: QuickActivateInput, address: PassportAddress, options: {
  actor: QuickActivateActor | null; appOrigin: string; sendVerification: SendQuickVerification;
  onAcquisitionEvent?: (event: QuickActivateAcquisitionEvent) => Promise<unknown>; ipAddress?: string | null; pilot?: QuickActivatePilotProof;
}) {
  if (process.env.NODE_ENV === "production" && !options.pilot) { readQuickActivatePilotPolicy(); throw new QuickActivateError("PILOT_ACCESS_REQUIRED", 403, "Deze besloten activatie is niet beschikbaar."); }
  if (options.pilot) {
    if (options.appOrigin !== QUICK_ACTIVATE_PILOT_ORIGIN) throw new QuickActivateError("PILOT_ACCESS_REQUIRED", 403, "Deze besloten activatie is niet beschikbaar.");
    assertQuickActivatePilotRecipient(options.pilot, input.email);
    if (input.requestKey.startsWith("pilot:") || (input.mode === "assisted" && options.actor?.id !== options.pilot.policy.operatorId))
      throw new QuickActivateError("PILOT_ACCESS_REQUIRED", 403, "Deze besloten activatie is niet beschikbaar.");
  }
  assertActor(input, options.actor);
  if (!hasValidRegistrationConsent(input)) throw new QuickActivateError("LEGAL_CONSENT_REQUIRED", 400, "Accepteer de actuele platformvoorwaarden.");
  const actorId = input.mode === "assisted" ? options.actor!.id : null;
  const payloadHash = hashQuickActivateToken(JSON.stringify({
    address, firstName: input.firstName, lastName: input.lastName, email: input.email,
    termsAccepted: input.termsAccepted, privacyVersion: input.privacyVersion, termsVersion: input.termsVersion,
    followupConsent: input.followupConsent, analyticsConsent: input.analyticsConsent,
    campaignId: input.campaignId ?? null, funnelId: input.funnelId ?? null, pageSlug: input.pageSlug,
    mode: input.mode, actorId, residentConsent: input.mode === "assisted" && input.residentConsent === true,
  }));
  const delivery = await retryQuickActivateTransaction<{ row: QuickActivateRequest; token: string | null }>(() => db.transaction(async (tx: any) => {
    const prior = await lockedFirst(tx.select().from(quickActivateRequests).where(eq(quickActivateRequests.requestKey, input.requestKey)));
    if (prior && prior.payloadHash !== payloadHash)
      throw new QuickActivateError("REQUEST_KEY_CONFLICT", 409, "Dit verzoeknummer is al gebruikt voor een ander verzoek.");
    if (options.pilot && prior) {
      await assertQuickActivatePilotRequest(tx, options.pilot, prior);
      if (prior.deliveryStatus === "failed" || prior.expiresAt.getTime() <= Date.now())
        throw new QuickActivateError("PILOT_ACTIVATION_BUDGET_EXHAUSTED", 429, "Deze besloten activatie is niet beschikbaar.");
      return { row: prior as QuickActivateRequest, token: null };
    }
    if (options.pilot) await reserveQuickActivatePilotActivation(tx, options.pilot, input.email, input.requestKey);
    const pendingLeaseExpired = prior?.deliveryStatus === "pending" && Date.now() - prior.updatedAt.getTime() > 2 * 60 * 1000;
    const emailExpired = prior && !prior.confirmedAt && prior.expiresAt.getTime() <= Date.now();
    if (prior && ((!emailExpired && !pendingLeaseExpired && prior.deliveryStatus !== "failed") || prior.confirmedAt)) return { row: prior as QuickActivateRequest, token: null };
    const now = new Date();
    if (!prior) {
      const recent = await tx.select({ id: quickActivateRequests.id }).from(quickActivateRequests).where(and(
        eq(quickActivateRequests.email, input.email), gt(quickActivateRequests.createdAt, new Date(now.getTime() - 24 * 60 * 60 * 1000)),
      )).limit(6);
      if (recent.length >= 5) throw new QuickActivateError("REQUEST_LIMIT", 429, "Te veel aanvragen. Probeer het later opnieuw.");
    }
    const token = randomBytes(48).toString("hex");
    const values = { tokenHash: hashQuickActivateToken(token), expiresAt: new Date(options.pilot ? options.pilot.policy.end : now.getTime() + QUICK_ACTIVATE_TOKEN_MS),
      deliveryStatus: "pending" as const, sentAt: null };
    if (prior) {
      await tx.update(quickActivateRequests).set(values).where(eq(quickActivateRequests.id, prior.id));
      return { row: { ...prior, ...values } as QuickActivateRequest, token };
    }
    if (actorId !== null) {
      const staff = await lockedFirst(tx.select().from(users).where(eq(users.id, actorId)));
      assertActor(input, staff ?? null);
    }
    const result = await tx.insert(quickActivateRequests).values({ ...values, ...(options.pilot ? { pilotWindowId: options.pilot.policy.windowId, pilotParticipantHash: options.pilot.participant.emailHash } : {}), requestKey: input.requestKey, payloadHash,
      email: input.email, firstName: input.firstName, lastName: input.lastName,
      addressJson: JSON.stringify(address), normalizedAddressKey: normalizeAddressKey(address),
      privacyVersion: input.privacyVersion, termsVersion: input.termsVersion, termsAcceptedAt: now,
      followupConsent: input.followupConsent, analyticsConsent: input.analyticsConsent,
      campaignId: input.campaignId ?? null, funnelId: input.funnelId ?? null, pageSlug: input.pageSlug,
      mode: input.mode, initiatedByUserId: actorId, residentConsentAt: input.mode === "assisted" ? now : null,
      status: "requested", confirmedAt: null, userId: null, propertyId: null, createdNewUser: false,
    });
    const row = await lockedFirst(tx.select().from(quickActivateRequests).where(eq(quickActivateRequests.id, Number(result[0].insertId))));
    await writeCriticalAudit(tx, { actorUserId: actorId, action: "quick_activate.requested", entityType: "quickActivateRequest",
      entityId: row.id, newValue: { mode: input.mode, privacyVersion: input.privacyVersion, termsVersion: input.termsVersion,
        followupConsent: input.followupConsent, residentConsent: input.mode === "assisted" }, ipAddress: options.ipAddress });
    return { row: row as QuickActivateRequest, token };
  }));
  if (delivery.token) {
    // Durable reservation has already committed. A closed/revoked policy now prevents dispatch without refund.
    if (options.pilot) await checkQuickActivatePilotLedger(db, options.pilot);
    if (delivery.row.analyticsConsent) await emit(eventFor(delivery.row, "registration_submitted"), options.onAcquisitionEvent);
    let sent = false;
    try {
      const result = await options.sendVerification({ to: delivery.row.email!, name: `${delivery.row.firstName} ${delivery.row.lastName}`,
        verifyUrl: `${options.appOrigin}/activeer/bevestigen#token=${delivery.token}` });
      sent = result.success;
    } catch { /* No provider response, recipient, or token is logged. */ }
    await db.update(quickActivateRequests).set({ deliveryStatus: sent ? "sent" : "failed", sentAt: sent ? new Date() : null })
      .where(and(eq(quickActivateRequests.id, delivery.row.id), eq(quickActivateRequests.tokenHash, delivery.row.tokenHash!)));
    if (!sent) throw new QuickActivateError("EMAIL_UNAVAILABLE", 503, "De activatiemail kan nu niet worden verzonden. Probeer opnieuw.");
    if (delivery.row.analyticsConsent) await emit(eventFor(delivery.row, "verification_email_sent"), options.onAcquisitionEvent);
  } else {
    // No mail, token rotation or identity writes on replay; recover missed stages.
    await emitCommittedAcquisition(delivery.row, options.onAcquisitionEvent);
  }
  return { status: "requested" as const, message: "Controleer je e-mail om je aanvraag te bevestigen. E-mailbevestiging geeft geen toegang tot een bestaand woningdossier." };
}

export async function confirmQuickActivation(db: any, token: string, options: {
  ipAddress?: string | null; onAcquisitionEvent?: (event: QuickActivateAcquisitionEvent) => Promise<unknown>; pilot?: QuickActivatePilotProof;
} = {}) {
  if (process.env.NODE_ENV === "production" && !options.pilot) { readQuickActivatePilotPolicy(); throw new QuickActivateError("PILOT_ACCESS_REQUIRED", 403, "Deze besloten activatie is niet beschikbaar."); }
  if (!/^[a-f0-9]{96}$/.test(token)) throw new QuickActivateError("TOKEN_INVALID", 400, "Deze activatielink is ongeldig of verlopen.");
  const result = await retryQuickActivateTransaction<{ row: QuickActivateRequest; replay: boolean; sessionUserId: number | null }>(() => db.transaction(async (tx: any) => {
    const row: QuickActivateRequest | undefined = await lockedFirst(tx.select().from(quickActivateRequests)
      .where(eq(quickActivateRequests.tokenHash, hashQuickActivateToken(token))));
    const now = new Date();
    if (!row || !row.email || !row.addressJson || !row.requestKey || !row.tokenHash || row.expiresAt.getTime() <= now.getTime() || row.deliveryStatus !== "sent")
      throw new QuickActivateError("TOKEN_INVALID", 400, "Deze activatielink is ongeldig of verlopen.");
    if (options.pilot) await assertQuickActivatePilotRequest(tx, options.pilot, row);
    if (row.confirmedAt) return { row, replay: true, sessionUserId: null };
    if (!hasValidRegistrationConsent({ termsAccepted: true, privacyVersion: row.privacyVersion, termsVersion: row.termsVersion }))
      throw new QuickActivateError("LEGAL_CONSENT_REQUIRED", 400, "Vraag een nieuwe activatielink aan voor de actuele voorwaarden.");
    let user = await lockedFirst(tx.select().from(users).where(eq(users.email, row.email)));
    if (options.pilot && (options.pilot.participant.account === "new" ? !!user : !user?.isActive || user.id !== options.pilot.participant.userId || user.role !== "user"))
      throw new QuickActivateError("PILOT_ACCOUNT_MISMATCH", 403, "Deze besloten activatie is niet beschikbaar.");
    const createdNewUser = !user;
    if (user && user.isActive !== true) throw new QuickActivateError("ACCOUNT_UNAVAILABLE", 403, "Deze aanvraag kan niet automatisch worden afgerond.");
    if (!user) {
      const inserted = await tx.insert(users).values({ name: `${row.firstName} ${row.lastName}`, email: row.email,
        passwordHash: null, role: "user", loginMethod: "email_link", isActive: true, emailVerifiedAt: now, lastSignedIn: now });
      user = { id: Number(inserted[0].insertId), role: "user" };
      await tx.insert(userProfile).values({ userId: user.id, preferredContact: "email", marketingOptIn: false });
    }
    // Existing account name, password, role, verification and activation state remain untouched.
    await tx.insert(consents).values([
      { userId: user.id, consentType: "privacy_notice", granted: true, grantedAt: now },
      { userId: user.id, consentType: "terms_acceptance", granted: true, grantedAt: now },
      { userId: user.id, consentType: "quick_activate_followup", granted: row.followupConsent, grantedAt: row.followupConsent ? now : null },
    ]);
    const actorUserId = row.initiatedByUserId ?? user.id;
    const actor = row.initiatedByUserId ? await lockedFirst(tx.select().from(users).where(eq(users.id, row.initiatedByUserId))) : { role: "user" };
    if (row.initiatedByUserId && (!actor?.isActive || !["comfortabel_employee", "manager", "admin"].includes(actor.role)))
      throw new QuickActivateError("STAFF_SESSION_REQUIRED", 403, "Deze aanvraag vereist beoordeling door Comfortabel.");
    const passport = await createOrClaimPassport(tx, { address: JSON.parse(row.addressJson), residentUserId: user.id,
      actorUserId, actorRole: actor.role, awaitingValidation: true, verifiedAddress: true, ipAddress: options.ipAddress });
    // Quick flow already completed person + address. This is only a UI marker:
    // create-or-claim/membership remains authoritative, including pending claims.
    if (createdNewUser) await tx.update(users).set({ onboardingCompletedAt: now }).where(eq(users.id, user.id));
    const status = passport.outcome === "claim_pending" ? "claim_pending" as const : "confirmed" as const;
    await tx.update(quickActivateRequests).set({ status, confirmedAt: now, userId: user.id,
      propertyId: passport.propertyId, createdNewUser }).where(eq(quickActivateRequests.id, row.id));
    await writeCriticalAudit(tx, { actorUserId, action: "quick_activate.confirmed", entityType: "quickActivateRequest", entityId: row.id,
      newValue: { userId: user.id, propertyId: passport.propertyId, status, createdNewUser,
        privacyVersion: row.privacyVersion, termsVersion: row.termsVersion, followupConsent: row.followupConsent }, ipAddress: options.ipAddress });
    return { row: { ...row, status, confirmedAt: now, userId: user.id, propertyId: passport.propertyId, createdNewUser } as QuickActivateRequest, replay: false,
      sessionUserId: createdNewUser ? user.id as number : null };
  }));
  await emitCommittedAcquisition(result.row, options.onAcquisitionEvent);
  return { status: result.row.status === "claim_pending" ? "claim_pending" as const : "confirmed" as const,
    nextPath: result.sessionUserId ? "/mijn" as const : "/login" as const,
    requiresLogin: result.sessionUserId === null, sessionUserId: result.sessionUserId };
}
