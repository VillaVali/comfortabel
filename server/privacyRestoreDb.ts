import { and, eq } from "drizzle-orm";
import {
  aiChatUsage, chatMessages, changeRequests, consents, customers, documents, dossierNotes,
  emailLogs, emailVerificationTokens, invitations, notifications, passwordResetTokens,
  privacyRequestEvents, privacyRequests, referralCodes, userProfile, users, zeroMeasurementRequests,
} from "../drizzle/schema";
import { privacyRestoreEpochs, privacyRestoreJobs } from "../drizzle/privacyRestoreSchema";
import { eraseQuickActivatePrivateForSubject, verifyQuickActivatePrivateAbsentForSubject,
  type QuickActivateRetentionExecution } from "./quickActivateRetention";
import { fail, PrivacyKeyCodec, RESTORE_POLICY } from "./privacyRestoreJournal";

export type RestoreSubject = { id: number; createdAt: Date | string };
export type RestoreObject = { objectKey: string; objectToken: string; documentId: number; subjectKey: string; scope: "account-private" | "shared-property" | "financial-minimum" };
export type RestoreJob = { jobKey: string; subjectKey: string; intentSequence: number; epochId: string | null;
  status: "pending" | "retry" | "blocked_storage" | "completed"; attemptCount: number; nextAttemptAt: Date | null; lastCode: string | null; receiptHash: string | null };
export interface PrivacyRestoreDbAdapter {
  getSubject(id: number): Promise<RestoreSubject | null>;
  resolveSubject(subjectKey: string): Promise<RestoreSubject | null>;
  objectsFor(subject: RestoreSubject): Promise<RestoreObject[]>;
  /** Resolve tombstoned metadata, even when original subject no longer exists. */
  resolveObject(objectToken: string): Promise<RestoreObject | null>;
  erasePrivate(subject: RestoreSubject): Promise<void>;
  verifyPrivateAbsent(subject: RestoreSubject): Promise<boolean>;
  clearPrivateReference(object: RestoreObject): Promise<void>;
  saveJob(job: RestoreJob): Promise<void>;
  getJob(jobKey: string): Promise<RestoreJob | null>;
  saveEpoch(epoch: { id: string; status: "quarantined" | "replaying" | "blocked" | "verified" | "opened";
    journalSequence: number; journalHead: string; lastCode: string | null }): Promise<void>;
}

// Deliberately explicit legal retention scope: never mutate financial ledgers,
// subscriptions, paymentTransactions, paymentCheckoutRequests, credit* tables,
// moneybirdContactLinks, legalAcceptances, auditLog, or propertyMembers/properties.
// Their restricted legal scope needs an approved retention decision before release.
// Membership rows survive but the erased account is inactive and has no credentials.
export const PRIVACY_RESTORE_PRESERVED_SCOPE = Object.freeze([
  "properties", "propertyMembers", "property-bound documents", "financial ledgers",
  "subscriptions", "paymentTransactions", "paymentCheckoutRequests", "credit ledgers",
  "moneybirdContactLinks", "legalAcceptances", "auditLog",
]);
const PRIVATE_TABLES = [passwordResetTokens, emailVerificationTokens, chatMessages, aiChatUsage,
  emailLogs, referralCodes, notifications, dossierNotes, userProfile, consents, zeroMeasurementRequests] as const;
function userPatch(subjectKey: string) {
  return { openId: null, name: "Verwijderde gebruiker", email: `erased-${subjectKey}@deleted.invalid`, loginMethod: null,
    passwordHash: null, isActive: false, emailVerifiedAt: null, isFoundingMember: false,
    onboardingCompletedAt: null, lastSignedIn: null };
}
function customerPatch(subjectKey: string) {
  return { firstName: null, lastName: null, companyName: null, email: `erased-${subjectKey}@deleted.invalid`, phone: null,
    notes: null, isActive: false };
}
function matches(row: any, patch: Record<string, unknown>) { return Object.entries(patch).every(([k, v]) => row[k] === v); }

/** Real Drizzle/MySQL implementation. No connection creation or env fallback.
 * Caller supplies an already guarded DB. Keys use stable id+createdAt identity;
 * id reuse with another createdAt never targets that new account.
 */
export class DrizzlePrivacyRestoreDb implements PrivacyRestoreDbAdapter {
  constructor(private readonly db: any, private readonly codec: PrivacyKeyCodec,
    private readonly quickRetention: QuickActivateRetentionExecution = {}) {}
  async getSubject(id: number): Promise<RestoreSubject | null> {
    const [row] = await this.db.select({ id: users.id, createdAt: users.createdAt }).from(users).where(eq(users.id, id)).limit(1);
    return row ?? null;
  }
  async resolveSubject(key: string): Promise<RestoreSubject | null> {
    // Never reconstruct an ID from a pseudonym. Streaming/index adapter can replace
    // this explicit bounded-per-project mapping for large tenants without raw IDs in journal.
    const rows = await this.db.select({ id: users.id, createdAt: users.createdAt }).from(users);
    const matches = rows.filter((row: RestoreSubject) => this.codec.subject(row) === key);
    if (matches.length > 1) fail("SUBJECT_IDENTITY_AMBIGUOUS");
    return matches[0] ?? null;
  }
  private async classify(row: any): Promise<RestoreObject> {
    if (!row.fileKey || row.uploadedBy == null) fail("OBJECT_METADATA_UNRESOLVED");
    const subject = await this.getSubject(row.uploadedBy);
    if (!subject) fail("OBJECT_SUBJECT_UNRESOLVED");
    return { objectKey: row.fileKey, objectToken: this.codec.object(row.fileKey), documentId: row.id,
      subjectKey: this.codec.subject(subject), scope: row.type === "factuur" ? "financial-minimum" :
        row.propertyId != null || row.inspectionId != null || row.inspectionItemId != null ? "shared-property" : "account-private" };
  }
  async objectsFor(subject: RestoreSubject): Promise<RestoreObject[]> {
    const rows = await this.db.select().from(documents).where(eq(documents.uploadedBy, subject.id));
    const objects: RestoreObject[] = [];
    for (const row of rows) {
      // URL-only private files are not provably deletable; block before data change.
      if (!row.fileKey) {
        if (row.propertyId == null && row.inspectionId == null && row.inspectionItemId == null && row.type !== "factuur") fail("PRIVATE_FILE_KEY_UNAVAILABLE");
        continue;
      }
      objects.push(await this.classify(row));
    }
    return objects;
  }
  async resolveObject(token: string): Promise<RestoreObject | null> {
    const rows = await this.db.select().from(documents);
    const found = rows.filter((row: any) => row.fileKey && this.codec.object(row.fileKey) === token);
    if (found.length > 1) fail("OBJECT_IDENTITY_AMBIGUOUS");
    return found[0] ? this.classify(found[0]) : null;
  }
  async erasePrivate(subject: RestoreSubject): Promise<void> {
    const current = await this.getSubject(subject.id);
    const key = this.codec.subject(subject);
    if (!current || this.codec.subject(current) !== key) fail("SUBJECT_IDENTITY_CHANGED");
    await this.db.transaction(async (tx: any) => {
      // Revalidate the subject under the same transaction lock before private
      // mutations. A reused ID/new createdAt is never a resident match.
      let subjectQuery = tx.select({ id: users.id, createdAt: users.createdAt }).from(users).where(eq(users.id, subject.id));
      if (typeof subjectQuery.for !== "function") fail("QUICK_ACTIVATE_ROW_LOCK_REQUIRED");
      subjectQuery = subjectQuery.for("update");
      const [lockedSubject] = await subjectQuery.limit(1);
      if (!lockedSubject || this.codec.subject(lockedSubject) !== key) fail("SUBJECT_IDENTITY_CHANGED");
      // Only request.userId is resident provenance. Do not infer from staff,
      // email, address, property or anonymous event identifiers.
      await eraseQuickActivatePrivateForSubject(tx, subject.id, this.quickRetention);
      for (const table of PRIVATE_TABLES) await tx.delete(table).where(eq(table.userId, subject.id));
      await tx.delete(changeRequests).where(eq(changeRequests.requestedBy, subject.id));
      const customerRows = await tx.select({ id: customers.id }).from(customers).where(eq(customers.userId, subject.id));
      for (const row of customerRows) await tx.delete(invitations).where(eq(invitations.customerId, row.id));
      // Keep customer id+userId as legal/invoice/membership join; scrub private fields.
      await tx.update(customers).set(customerPatch(key)).where(eq(customers.userId, subject.id));
      await tx.update(users).set(userPatch(key)).where(eq(users.id, subject.id));
      // Never unlink shared/financial files. Keep attribution if legal scope needs it;
      // property/document metadata and membership authorization are not mutated.
      await tx.update(privacyRequests).set({ requestNote: null }).where(eq(privacyRequests.requesterUserId, subject.id));
      const requests = await tx.select({ id: privacyRequests.id }).from(privacyRequests).where(eq(privacyRequests.requesterUserId, subject.id));
      for (const row of requests) await tx.update(privacyRequestEvents).set({ redactedMetadata: JSON.stringify({ retention: "minimum_case_receipt" }) }).where(eq(privacyRequestEvents.privacyRequestId, row.id));
    });
  }
  async verifyPrivateAbsent(subject: RestoreSubject): Promise<boolean> {
    if (!await verifyQuickActivatePrivateAbsentForSubject(this.db, subject.id)) return false;
    const [row] = await this.db.select().from(users).where(eq(users.id, subject.id)).limit(1);
    if (!row || this.codec.subject(row) !== this.codec.subject(subject) || !matches(row, userPatch(this.codec.subject(subject)))) return false;
    for (const table of PRIVATE_TABLES) {
      const rows = await this.db.select({ id: table.id }).from(table).where(eq(table.userId, subject.id)).limit(1);
      if (rows.length) return false;
    }
    if ((await this.db.select().from(changeRequests).where(eq(changeRequests.requestedBy, subject.id)).limit(1)).length) return false;
    const customerRows = await this.db.select().from(customers).where(eq(customers.userId, subject.id));
    for (const customer of customerRows) {
      if (!matches(customer, customerPatch(this.codec.subject(subject)))) return false;
      if ((await this.db.select().from(invitations).where(eq(invitations.customerId, customer.id)).limit(1)).length) return false;
    }
    const requests = await this.db.select().from(privacyRequests).where(eq(privacyRequests.requesterUserId, subject.id));
    if (requests.some((r: any) => r.requestNote != null)) return false;
    for (const request of requests) {
      const events = await this.db.select().from(privacyRequestEvents).where(eq(privacyRequestEvents.privacyRequestId, request.id));
      if (events.some((e: any) => e.redactedMetadata !== JSON.stringify({ retention: "minimum_case_receipt" }))) return false;
    }
    const privateDocuments = await this.db.select().from(documents).where(eq(documents.uploadedBy, subject.id));
    for (const document of privateDocuments) {
      if (document.type !== "factuur" && document.propertyId == null && document.inspectionId == null && document.inspectionItemId == null &&
          (document.title !== "Erased private object" || document.fileUrl !== "" || document.mimeType != null)) return false;
    }
    return true;
  }
  async clearPrivateReference(object: RestoreObject) {
    const current = await this.resolveObject(object.objectToken);
    if (!current || current.documentId !== object.documentId || current.subjectKey !== object.subjectKey || current.scope !== "account-private") fail("OBJECT_OWNERSHIP_CONFLICT");
    // Tombstone retains only token-derivable raw fileKey and subject association
    // in restored appDB for future physical retry. No title, URL or mime payload.
    await this.db.update(documents).set({ title: "Erased private object", fileUrl: "", mimeType: null })
      .where(and(eq(documents.id, object.documentId), eq(documents.uploadedBy, (await this.resolveSubject(object.subjectKey))?.id ?? -1)));
  }
  async saveJob(job: RestoreJob) {
    const existing = await this.getJob(job.jobKey);
    if (existing) await this.db.update(privacyRestoreJobs).set(job).where(eq(privacyRestoreJobs.jobKey, job.jobKey));
    else await this.db.insert(privacyRestoreJobs).values(job);
  }
  async getJob(key: string): Promise<RestoreJob | null> {
    const [row] = await this.db.select().from(privacyRestoreJobs).where(eq(privacyRestoreJobs.jobKey, key)).limit(1);
    return row ?? null;
  }
  async saveEpoch(epoch: { id: string; status: "quarantined" | "replaying" | "blocked" | "verified" | "opened"; journalSequence: number; journalHead: string; lastCode: string | null }) {
    const [existing] = await this.db.select().from(privacyRestoreEpochs).where(eq(privacyRestoreEpochs.id, epoch.id)).limit(1);
    if (existing) await this.db.update(privacyRestoreEpochs).set({ ...epoch, policy: RESTORE_POLICY }).where(eq(privacyRestoreEpochs.id, epoch.id));
    else await this.db.insert(privacyRestoreEpochs).values({ ...epoch, policy: RESTORE_POLICY });
  }
}
