import { createHash, randomUUID } from "node:crypto";
import { and, eq, gt, isNotNull, isNull, lte, or } from "drizzle-orm";
import { moneybirdContactLinks, users } from "../drizzle/schema";
import { getDb } from "./db";
import { writeCriticalAudit } from "./lib/audit";
import { assertContactIdentity, createMoneybirdContact, findMoneybirdContact, MoneybirdContactApiError } from "./moneybirdContactsApi";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type Link = typeof moneybirdContactLinks.$inferSelect;
type QueueWriter = Pick<Db, "select" | "insert">;
const normalizedEmail = (email: string) => email.trim().toLowerCase();
const identityHash = (email: string) => createHash("sha256").update(normalizedEmail(email)).digest("hex");
const validUserId = (id: number) => Number.isSafeInteger(id) && id > 0;
const maxAttempts = 8;

export function moneybirdContactProvisioningEnabled(): boolean {
  return process.env.MONEYBIRD_CONTACT_PROVISIONING_ENABLED === "true"
    && /^\d{1,30}$/.test(process.env.MONEYBIRD_ADMINISTRATION_ID ?? "");
}
function settings() {
  if (!moneybirdContactProvisioningEnabled()) return null;
  // A dedicated, explicitly authorized contact-writing credential. Never fall
  // back to the existing invoice/read key or temporary link-setup credential.
  const token = process.env.MONEYBIRD_CONTACTS_API_TOKEN;
  return token ? { administrationId: process.env.MONEYBIRD_ADMINISTRATION_ID!, token } : null;
}

/** Called INSIDE the successful verified-registration transaction. No HTTP. */
export async function queueMoneybirdContact(tx: QueueWriter, userId: number): Promise<void> {
  if (!moneybirdContactProvisioningEnabled()) return;
  if (!validUserId(userId)) throw new Error("CONTACT_ACCOUNT_INVALID");
  const [user] = await tx.select({ id: users.id, email: users.email }).from(users).where(and(
    eq(users.id, userId), eq(users.isActive, true), eq(users.role, "user"), isNotNull(users.emailVerifiedAt),
  )).for("update").limit(1);
  if (!user) throw new Error("CONTACT_ACCOUNT_NOT_VERIFIED");
  const [existing] = await tx.select().from(moneybirdContactLinks).where(eq(moneybirdContactLinks.userId, userId)).for("update").limit(1);
  if (existing) return;
  // No e-mail based adoption of arbitrary existing Moneybird contacts. The
  // random reference is durable, non-PII and owned only by this account.
  await tx.insert(moneybirdContactLinks).values({
    userId, administrationId: process.env.MONEYBIRD_ADMINISTRATION_ID!,
    externalCustomerId: `comf_${randomUUID()}`, identityHash: identityHash(user.email), status: "pending",
  });
  const [own] = await tx.select().from(moneybirdContactLinks).where(eq(moneybirdContactLinks.userId, userId)).limit(1);
  if (!own) throw new Error("CONTACT_REFERENCE_CONFLICT");
  await audit(tx, own, "queued", { source: "verified_registration" });
}

function eligible(user: typeof users.$inferSelect | undefined, link: Link, administrationId: string): boolean {
  return !!user && user.isActive === true && user.role === "user"
    && user.emailVerifiedAt instanceof Date && Number.isFinite(user.emailVerifiedAt.getTime())
    && link.administrationId === administrationId && link.identityHash === identityHash(user.email);
}
async function audit(tx: any, link: Link, action: string, data: Record<string, unknown>) {
  await writeCriticalAudit(tx, { actorUserId: null, action: `moneybird.contact.${action}`,
    entityType: "moneybirdContactLink", entityId: link.id,
    newValue: { userId: link.userId, ...data } });
}
const readyToClaim = (now: Date) => or(
  eq(moneybirdContactLinks.status, "pending"),
  and(eq(moneybirdContactLinks.status, "retry_wait"), or(isNull(moneybirdContactLinks.nextAttemptAt), lte(moneybirdContactLinks.nextAttemptAt, now))),
  and(eq(moneybirdContactLinks.status, "processing"), lte(moneybirdContactLinks.leaseExpiresAt, now)),
);

/** Bounded app-owned work; provider HTTP is NEVER performed under a DB lock. */
export async function processMoneybirdContact(userId: number, options: { db?: Db; fetchImpl?: typeof fetch } = {}): Promise<"disabled" | "pending" | "busy" | "linked" | "review_required"> {
  const config = settings();
  if (!config) return moneybirdContactProvisioningEnabled() ? "pending" : "disabled";
  if (!validUserId(userId)) throw new Error("CONTACT_ACCOUNT_INVALID");
  const db = options.db ?? await getDb();
  if (!db) return "pending";
  const now = new Date();
  const claim = await db.transaction(async tx => {
    const [link] = await tx.select().from(moneybirdContactLinks).where(eq(moneybirdContactLinks.userId, userId)).for("update").limit(1);
    if (!link) return null;
    if (link.status === "review_required") return { done: link.status } as const;
    const [user] = await tx.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!eligible(user, link, config.administrationId)) {
      await tx.update(moneybirdContactLinks).set({ status: "review_required", lastErrorCode: "CONTACT_IDENTITY_CHANGED", leaseToken: null, leaseExpiresAt: null })
        .where(eq(moneybirdContactLinks.id, link.id));
      await audit(tx, link, "review_required", { code: "CONTACT_IDENTITY_CHANGED" });
      return { done: "review_required" } as const;
    }
    if (link.status === "linked") return { done: "linked" } as const;
    if (link.attemptCount >= maxAttempts) {
      await tx.update(moneybirdContactLinks).set({ status: "review_required", lastErrorCode: "CONTACT_RETRY_LIMIT", leaseToken: null, leaseExpiresAt: null }).where(eq(moneybirdContactLinks.id, link.id));
      await audit(tx, link, "review_required", { code: "CONTACT_RETRY_LIMIT" });
      return { done: "review_required" } as const;
    }
    const leaseToken = randomUUID();
    const updated = await tx.update(moneybirdContactLinks).set({ status: "processing", leaseToken,
      leaseExpiresAt: new Date(now.getTime() + 60_000), nextAttemptAt: null, attemptCount: link.attemptCount + 1 })
      .where(and(eq(moneybirdContactLinks.id, link.id), readyToClaim(now)));
    if (updated[0].affectedRows !== 1) return null;
    return { link: { ...link, attemptCount: link.attemptCount + 1 }, user: user!, leaseToken };
  });
  if (!claim) return "busy";
  if ("done" in claim) return claim.done!;
  const { link, user, leaseToken } = claim;
  const ownsLease = () => and(eq(moneybirdContactLinks.id, link.id), eq(moneybirdContactLinks.status, "processing"),
    eq(moneybirdContactLinks.leaseToken, leaseToken), gt(moneybirdContactLinks.leaseExpiresAt, new Date()));
  let creatingThisAttempt = false;
  try {
    // Even after a timeout/restart, look up by the same durable customer_id first.
    let contact = await findMoneybirdContact(config, link.externalCustomerId, options.fetchImpl);
    if (!contact) {
      if (link.createAttemptedAt) {
        // The prior POST may have succeeded. Never send another POST blindly.
        throw new MoneybirdContactApiError("CONTACT_CREATE_UNCONFIRMED", true, true);
      }
      const marked = await db.update(moneybirdContactLinks).set({ createAttemptedAt: new Date() }).where(ownsLease());
      if (marked[0].affectedRows !== 1) return "busy";
      creatingThisAttempt = true;
      contact = await createMoneybirdContact(config, { externalCustomerId: link.externalCustomerId, name: user.name, email: normalizedEmail(user.email) }, options.fetchImpl);
    }
    assertContactIdentity(contact, { administrationId: config.administrationId, externalCustomerId: link.externalCustomerId, email: normalizedEmail(user.email) });
    return await db.transaction(async tx => {
      // Account identity can change during HTTP. Recheck under lock before linking.
      // Queue and final binding take account -> link locks in the same order.
      const [currentUser] = await tx.select().from(users).where(eq(users.id, userId)).for("update").limit(1);
      const [current] = await tx.select().from(moneybirdContactLinks).where(eq(moneybirdContactLinks.id, link.id)).for("update").limit(1);
      if (!current || current.leaseToken !== leaseToken || current.status !== "processing"
        || !current.leaseExpiresAt || current.leaseExpiresAt.getTime() <= Date.now()) return "busy" as const;
      if (!eligible(currentUser, current, config.administrationId)) throw new MoneybirdContactApiError("CONTACT_IDENTITY_CHANGED", false, true);
      const [other] = await tx.select({ userId: moneybirdContactLinks.userId }).from(moneybirdContactLinks).where(and(
        eq(moneybirdContactLinks.administrationId, config.administrationId), eq(moneybirdContactLinks.providerContactId, contact!.id),
      )).limit(1);
      if (other && other.userId !== userId) throw new MoneybirdContactApiError("CONTACT_ALREADY_LINKED", false, true);
      await tx.update(moneybirdContactLinks).set({ status: "linked", providerContactId: contact!.id,
        linkedAt: new Date(), leaseToken: null, leaseExpiresAt: null, nextAttemptAt: null, lastErrorCode: null })
        .where(and(eq(moneybirdContactLinks.id, link.id), eq(moneybirdContactLinks.leaseToken, leaseToken)));
      await audit(tx, link, "linked", { administrationId: config.administrationId, providerContactId: contact!.id,
        source: creatingThisAttempt ? "moneybird_contact_create" : "moneybird_customer_reference_lookup" });
      return "linked" as const;
    });
  } catch (error) {
    const known = error instanceof MoneybirdContactApiError;
    const code = known ? error.code : "CONTACT_PROCESSING_FAILED";
    // The adapter deliberately forbids replaying an uncertain POST. Our worker
    // can safely retry ONLY the GET reconciliation, preserving the POST marker.
    const reconcileOnly = known && creatingThisAttempt && error.mayHaveCreated && [
      "CONTACT_NETWORK_ERROR", "CONTACT_TIMEOUT", "CONTACT_REMOTE_UNAVAILABLE", "CONTACT_RATE_LIMITED",
      "CONTACT_INVALID_RESPONSE", "CONTACT_UNEXPECTED_STATUS", "CONTACT_CONFLICT",
    ].includes(error.code);
    const retryable = known ? error.retryable || reconcileOnly : true;
    const review = !retryable || link.attemptCount >= maxAttempts;
    await db.transaction(async tx => {
      const updated = await tx.update(moneybirdContactLinks).set({
        status: review ? "review_required" : "retry_wait", lastErrorCode: code,
        nextAttemptAt: review ? null : new Date(Date.now() + Math.min(3_600_000, 30_000 * 2 ** (link.attemptCount - 1))),
        leaseToken: null, leaseExpiresAt: null,
        // Only a definitive rejection can clear this marker; unknown errors,
        // transport failures and malformed success responses keep it forever.
        ...(creatingThisAttempt && known && !error.mayHaveCreated ? { createAttemptedAt: null } : {}),
      }).where(and(eq(moneybirdContactLinks.id, link.id), eq(moneybirdContactLinks.status, "processing"), eq(moneybirdContactLinks.leaseToken, leaseToken)));
      if (updated[0].affectedRows === 1) await audit(tx, link, review ? "review_required" : "retry_wait", { code, attempt: link.attemptCount });
    });
    return review ? "review_required" : "pending";
  }
}

/** Auth waits for bounded work, but external failure NEVER undoes activation. */
export async function tryProcessMoneybirdContact(userId: number): Promise<void> {
  if (!moneybirdContactProvisioningEnabled()) return;
  try { await processMoneybirdContact(userId); }
  catch { console.warn("[Moneybird contacts] Processing deferred; no provider payload logged"); }
}

/** Future billing modules can consume only this server-owned verified link. */
export async function getLinkedMoneybirdContact(userId: number, database?: Db): Promise<string | null> {
  if (!validUserId(userId)) return null;
  const db = database ?? await getDb();
  if (!db) return null;
  const [row] = await db.select({ link: moneybirdContactLinks, user: users }).from(moneybirdContactLinks)
    .innerJoin(users, eq(users.id, moneybirdContactLinks.userId)).where(and(
      eq(moneybirdContactLinks.userId, userId), eq(moneybirdContactLinks.status, "linked"),
    )).limit(1);
  if (!row || !eligible(row.user, row.link, process.env.MONEYBIRD_ADMINISTRATION_ID ?? "")) return null;
  return row.link.providerContactId;
}

/** Redacted operational view. Caller authorization belongs to the tRPC boundary. */
export async function getMoneybirdContactStatus(userId: number, database?: Db): Promise<{
  status: Link["status"] | "disabled" | "unavailable" | "not_queued";
  attemptCount?: number; nextAttemptAt?: Date | null; lastErrorCode?: string | null; linkedAt?: Date | null;
}> {
  if (!moneybirdContactProvisioningEnabled()) return { status: "disabled" as const };
  if (!validUserId(userId)) throw new Error("CONTACT_ACCOUNT_INVALID");
  const db = database ?? await getDb();
  if (!db) return { status: "unavailable" as const };
  const [link] = await db.select({ status: moneybirdContactLinks.status, attemptCount: moneybirdContactLinks.attemptCount,
    nextAttemptAt: moneybirdContactLinks.nextAttemptAt, lastErrorCode: moneybirdContactLinks.lastErrorCode,
    linkedAt: moneybirdContactLinks.linkedAt }).from(moneybirdContactLinks).where(eq(moneybirdContactLinks.userId, userId)).limit(1);
  return link ?? { status: "not_queued" as const };
}
