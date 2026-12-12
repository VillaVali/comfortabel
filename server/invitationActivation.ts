import type { MySql2Database } from "drizzle-orm/mysql2";
import { and, eq, gt, isNull } from "drizzle-orm";
import { consents, customers, founding100Leads, invitations, userProfile, users } from "../drizzle/schema";
import { INVITATION_ACTIVATION_GATE } from "../shared/legalConfig";
import { hasValidRegistrationConsent, type RegistrationConsentInput } from "../shared/registrationContract";
import { writeCriticalAudit } from "./lib/audit";
import { queueMoneybirdContact } from "./moneybirdContacts";

type ActivationReader = Pick<MySql2Database, "select">;

export class InvitationActivationError extends Error {
  constructor() {
    // One public error for unknown, expired, consumed and out-of-scope invitations.
    super("Deze uitnodiging is niet geldig of niet meer beschikbaar.");
    this.name = "InvitationActivationError";
  }
}

/** Matches the existing randomBytes(48).toString("hex") invitation contract. */
export function isInvitationToken(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{96}$/.test(value);
}

const normalizedEmail = (value: string) => value.trim().toLowerCase();
const validId = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) > 0;
const validDate = (value: unknown): value is Date => value instanceof Date && Number.isFinite(value.getTime());

async function first<Row>(query: any, lock: boolean): Promise<Row | undefined> {
  // Real Drizzle emits SELECT ... FOR UPDATE; the read-only FakeDb API does
  // not implement .for(). Apply it BEFORE .limit(), which returns a Promise
  // in that fake. The mock fallback is not the production race guarantee.
  if (lock && typeof query.for === "function") query = query.for("update");
  const rows = await query.limit(1);
  return rows[0] as Row | undefined;
}

/** Read-only preflight, or authoritative revalidation inside a transaction. */
export async function validateInvitationActivation(
  db: ActivationReader,
  token: unknown,
  expectedEmail?: string,
  lock = false,
) {
  if (INVITATION_ACTIVATION_GATE.enabled !== true || !isInvitationToken(token)) {
    throw new InvitationActivationError();
  }
  const invitation = await first<typeof invitations.$inferSelect>(
    db.select().from(invitations).where(eq(invitations.token, token)), lock,
  );
  const now = Date.now();
  if (!invitation || invitation.acceptedAt != null || !validDate(invitation.expiresAt)
    || invitation.expiresAt.getTime() <= now || !validId(invitation.customerId)
    || !validId(invitation.invitedBy)) throw new InvitationActivationError();

  const email = normalizedEmail(invitation.email);
  if (!email || (expectedEmail !== undefined && email !== normalizedEmail(expectedEmail))) {
    throw new InvitationActivationError();
  }
  // Lock the shared customer as well: different invitations for one customer
  // must serialize, not merely repeated uses of the same token.
  const customer = await first<typeof customers.$inferSelect>(
    db.select().from(customers).where(eq(customers.id, invitation.customerId)), lock,
  );
  if (!customer || customer.isActive !== true || customer.userId !== null
    || normalizedEmail(customer.email) !== email) throw new InvitationActivationError();

  const lead = await first<typeof founding100Leads.$inferSelect>(
    db.select().from(founding100Leads).where(and(
      eq(founding100Leads.customerId, customer.id),
      eq(founding100Leads.email, email),
      eq(founding100Leads.status, "accepted"),
    )), lock,
  );
  if (!lead || lead.status !== "accepted" || lead.customerId !== customer.id
    || normalizedEmail(lead.email) !== email || !validId(lead.decisionBy)
    || !validDate(lead.decidedAt) || lead.decidedAt.getTime() <= 0
    || lead.decidedAt.getTime() > now) throw new InvitationActivationError();

  const inviter = await first<typeof users.$inferSelect>(
    db.select().from(users).where(eq(users.id, invitation.invitedBy)), lock,
  );
  if (!inviter || inviter.role !== "admin" || inviter.isActive !== true) {
    throw new InvitationActivationError();
  }
  // A different authorized admin may invite an already approved applicant.
  // The recorded approval must still reference an actual administrator.
  const decisionMaker = lead.decisionBy === inviter.id ? inviter : await first<typeof users.$inferSelect>(
    db.select().from(users).where(eq(users.id, lead.decisionBy)), lock,
  );
  if (!decisionMaker || decisionMaker.role !== "admin") throw new InvitationActivationError();

  const existingUser = await first<typeof users.$inferSelect>(
    db.select().from(users).where(eq(users.email, email)), lock,
  );
  if (existingUser) throw new InvitationActivationError();
  return { invitation, customer, lead, email };
}

export async function activateInvitation(
  db: MySql2Database,
  input: RegistrationConsentInput & { token: string; email: string; name: string; passwordHash: string; ipAddress: string | null },
) {
  if (!hasValidRegistrationConsent(input)) throw new InvitationActivationError();
  return db.transaction(async (tx) => {
    // All scope and consent checks precede the FIRST write. Locking reads see
    // the current committed row after a competing activation finishes.
    const { invitation, customer, lead, email } = await validateInvitationActivation(tx, input.token, input.email, true);
    if (!hasValidRegistrationConsent(input)) throw new InvitationActivationError();
    const now = new Date();
    const marketingOptIn = lead.marketingOptIn === true; // Never upgraded by registration input.
    const result = await tx.insert(users).values({
      name: input.name.trim(), email, passwordHash: input.passwordHash, role: "user", isActive: true, emailVerifiedAt: now, loginMethod: "invitation",
    });
    const userId = Number(result[0].insertId);
    if (!validId(userId)) throw new Error("Activation account insert failed");
    await tx.insert(consents).values([
      { userId, consentType: "privacy_notice", granted: true, grantedAt: now },
      { userId, consentType: "terms_acceptance", granted: true, grantedAt: now },
      { userId, consentType: "marketing", granted: marketingOptIn, grantedAt: marketingOptIn ? now : null },
    ]);
    await writeCriticalAudit(tx, {
      actorUserId: userId,
      action: "registration.legal_consent_recorded",
      entityType: "user",
      entityId: userId,
      newValue: {
        privacyVersion: input.privacyVersion, termsVersion: input.termsVersion,
        marketingOptIn, marketingChoiceSource: "founding100_application", leadId: lead.id,
      },
      ipAddress: input.ipAddress,
    });
    await tx.insert(userProfile).values({ userId, preferredContact: "email", marketingOptIn });
    const linked = await tx.update(customers).set({ userId }).where(and(
      eq(customers.id, customer.id), isNull(customers.userId), eq(customers.isActive, true),
    ));
    if (linked[0].affectedRows !== 1) throw new InvitationActivationError();
    const consumed = await tx.update(invitations).set({ acceptedAt: now }).where(and(
      eq(invitations.id, invitation.id), isNull(invitations.acceptedAt), gt(invitations.expiresAt, now),
    ));
    if (consumed[0].affectedRows !== 1) throw new InvitationActivationError();
    await writeCriticalAudit(tx, {
      actorUserId: userId,
      action: "customer.activation_by_invitation",
      entityType: "customer",
      entityId: customer.id,
      newValue: { userId, leadId: lead.id, invitationId: invitation.id, invitedBy: invitation.invitedBy, decisionBy: lead.decisionBy },
      ipAddress: input.ipAddress,
    });
    await queueMoneybirdContact(tx, userId);
    // No customer/property/propertyMember creation: activation only links the
    // existing approved customer. Any failure rolls back the complete bundle.
    return { id: userId, email, name: input.name.trim(), role: "user" as const };
  });
}
