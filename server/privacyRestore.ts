import { createHash, randomUUID } from "node:crypto";
import { ErasureJournal, JournalEvent, PrivacyKeyCodec, PrivacyRestoreError, fail } from "./privacyRestoreJournal";
import { PrivacyRestoreDbAdapter, RestoreJob, RestoreObject } from "./privacyRestoreDb";
import { PrivacyFileDeleteAdapter, unavailablePrivacyFileDeleteAdapter } from "./privacyRestoreFiles";

export type RestoreMode = "normal" | "restore" | "quarantine";
const authorizations = new WeakSet<object>();
const adminBrand: unique symbol = Symbol("validated-restore-admin-session");
export type RestoreAdminAuthorization = { readonly [adminBrand]: true };
/** Only middleware/API authenticator may mint this after server session lookup. */
export function authorizeRestoreAdminFromResolvedSession(session: { id: number; role: string; isActive: boolean } | null): RestoreAdminAuthorization {
  if (!session || !session.isActive || session.role !== "admin" || !Number.isSafeInteger(session.id) || session.id <= 0) fail("RESTORE_ADMIN_REQUIRED");
  const authorization = Object.freeze({ [adminBrand]: true as const });
  authorizations.add(authorization);
  return authorization;
}
function admin(auth: RestoreAdminAuthorization) { if (!auth || !authorizations.has(auth)) fail("RESTORE_ADMIN_REQUIRED"); }
function errorCode(error: unknown): string {
  return error instanceof PrivacyRestoreError ? error.code : "RESTORE_OPERATION_RETRY_REQUIRED";
}
export type RestoreReceipt = { operation: string; status: string; code: string; journalSequence: number; journalHead: string; epoch?: string; receiptHash: string };
function receipt(operation: string, status: string, code: string, journalSequence: number, journalHead: string, epoch?: string): RestoreReceipt {
  const value = { operation, status, code, journalSequence, journalHead, ...(epoch ? { epoch } : {}) };
  return { ...value, receiptHash: createHash("sha256").update(JSON.stringify(value)).digest("hex") };
}

/** External journal is source of truth. AppDB jobs/epochs are retry projections.
 * Mode must be set to restore/quarantine BEFORE provider restore, on every
 * replica, with ingress drained. This class does not invoke provider restore.
 */
export class PrivacyRestoreService {
  private mode: RestoreMode;
  private epoch: string | undefined;
  private busy = false;
  private fault: string | undefined;
  readonly files: PrivacyFileDeleteAdapter;
  constructor(readonly config: { mode?: RestoreMode; journal?: ErasureJournal; db: PrivacyRestoreDbAdapter;
    codec: PrivacyKeyCodec; files?: PrivacyFileDeleteAdapter }) {
    const configuredMode = config.mode ?? "normal";
    if (!["normal", "restore", "quarantine"].includes(configuredMode)) fail("RESTORE_MODE_INVALID");
    this.mode = configuredMode;
    this.files = config.files ?? unavailablePrivacyFileDeleteAdapter;
    if (this.files.scope === "local-test" && (process.env.NODE_ENV !== "test" || process.env.TEST_ISOLATED !== "true")) fail("LOCAL_FILE_TEST_ONLY");
  }
  private journal(): ErasureJournal { if (!this.config.journal) fail("VERIFIED_EXTERNAL_JOURNAL_REQUIRED"); return this.config.journal; }
  private async runExclusive<T>(fn: () => Promise<T>): Promise<T> {
    if (this.busy) fail("RESTORE_OPERATION_BUSY");
    this.busy = true;
    try { return await fn(); } finally { this.busy = false; }
  }
  private latestEpoch(events: JournalEvent[]) {
    const started = [...events].reverse().find(e => e.kind === "restore_started");
    if (!started) return undefined;
    const state = [...events].reverse().find(e => e.epoch === started.epoch);
    return { id: started.epoch!, status: state?.kind ?? "restore_started" };
  }
  async accessDecision(): Promise<{ open: boolean; code: string }> {
    if (this.fault) return { open: false, code: this.fault };
    if (this.busy) return { open: false, code: "RESTORE_OPERATION_BUSY" };
    if (!this.config.journal) return { open: this.mode === "normal", code: this.mode === "normal" ? "NORMAL_OPERATION" : "VERIFIED_EXTERNAL_JOURNAL_REQUIRED" };
    try {
      const verified = await this.journal().verify();
      const epoch = this.latestEpoch(verified.events);
      if (epoch && epoch.status !== "restore_opened") return { open: false, code: "RESTORE_QUARANTINED" };
      return { open: this.mode === "normal", code: this.mode === "normal" ? "NORMAL_OPERATION" : "RESTORE_QUARANTINED" };
    } catch (error) { return { open: false, code: errorCode(error) }; }
  }
  /** Self-service hook: input ID is taken only from protected ctx.user.id by parent.
   * No destructive appDB mutation here. Durable minimum intent MUST precede it.
   */
  async recordErasureIntent(authenticatedSelfUserId: number): Promise<{ intentSequence: number; replayed: boolean }> {
    return this.runExclusive(async () => {
      const verified = await this.journal().verify();
      if (this.mode !== "normal" || this.latestEpoch(verified.events)?.status && this.latestEpoch(verified.events)?.status !== "restore_opened") fail("RESTORE_QUARANTINED");
      const subject = await this.config.db.getSubject(authenticatedSelfUserId);
      if (!subject) fail("ERASURE_SUBJECT_NOT_FOUND");
      const subjectKey = this.config.codec.subject(subject);
      const existing = verified.events.find(e => e.kind === "erasure_pending" && e.subjectKey === subjectKey);
      const objects = (await this.config.db.objectsFor(subject)).filter(o => o.scope === "account-private");
      const keys = objects.map(o => o.objectToken).sort();
      if (new Set(keys).size !== keys.length) fail("OBJECT_IDENTITY_AMBIGUOUS");
      if (existing) {
        if (keys.some(key => !existing.objectKeys!.includes(key))) fail("JOURNAL_PRIVATE_OBJECTS_UNCOVERED");
        return { intentSequence: existing.sequence, replayed: true };
      }
      const event = await this.journal().append({ kind: "erasure_pending", subjectKey, objectKeys: keys });
      await this.config.db.saveJob({ jobKey: `intent:${event.sequence}`, subjectKey, intentSequence: event.sequence,
        epochId: null, status: "pending", attemptCount: 0, nextAttemptAt: null, lastCode: null, receiptHash: null });
      return { intentSequence: event.sequence, replayed: false };
    });
  }
  async validateJournal(auth: RestoreAdminAuthorization): Promise<RestoreReceipt> {
    admin(auth);
    const verified = await this.journal().verify();
    return receipt("validatejournal", "verified", "JOURNAL_VERIFIED", verified.anchor.minSequence, verified.anchor.expectedHead);
  }
  async startRestore(auth: RestoreAdminAuthorization): Promise<RestoreReceipt> {
    admin(auth);
    return this.runExclusive(async () => {
      // Local gate closes even if external journal is missing/unavailable.
      this.mode = "quarantine";
      try {
        const verified = await this.journal().verify();
        const existing = this.latestEpoch(verified.events);
        this.epoch = existing && existing.status !== "restore_opened" ? existing.id : randomUUID();
        if (!existing || existing.status === "restore_opened") await this.journal().append({ kind: "restore_started", epoch: this.epoch });
        const current = await this.journal().verify();
        await this.config.db.saveEpoch({ id: this.epoch, status: "quarantined", journalSequence: current.anchor.minSequence,
          journalHead: current.anchor.expectedHead, lastCode: null });
        this.fault = undefined;
        return receipt("startrestore", "quarantined", "RESTORE_QUARANTINED", current.anchor.minSequence, current.anchor.expectedHead, this.epoch);
      } catch (e) { this.fault = errorCode(e); throw e; }
    });
  }
  private async requireEpoch() {
    const verified = await this.journal().verify();
    const current = this.latestEpoch(verified.events);
    if (!current || current.status === "restore_opened") fail("ACTIVE_RESTORE_EPOCH_REQUIRED");
    if (this.epoch && this.epoch !== current.id) fail("RESTORE_EPOCH_CHANGED");
    this.epoch = current.id;
    this.mode = "quarantine";
    return verified;
  }
  private async coveredObjects(intent: JournalEvent): Promise<RestoreObject[]> {
    const subject = await this.config.db.resolveSubject(intent.subjectKey!);
    if (!subject) fail("SUBJECT_IDENTITY_UNRESOLVED");
    const current = (await this.config.db.objectsFor(subject)).filter(o => o.scope === "account-private");
    if (current.some(o => !intent.objectKeys!.includes(o.objectToken))) fail("JOURNAL_PRIVATE_OBJECTS_UNCOVERED");
    const objects: RestoreObject[] = [];
    for (const token of intent.objectKeys!) {
      const object = await this.config.db.resolveObject(token);
      // Tokens are pseudonyms: never guess a provider key. A trustworthy resolver
      // must retain tombstones; absence of metadata alone cannot prove byte erasure.
      if (!object) fail("OBJECT_IDENTITY_UNRESOLVED");
      if (object.scope !== "account-private" || object.subjectKey !== intent.subjectKey) fail("OBJECT_OWNERSHIP_CONFLICT");
      objects.push(object);
    }
    return objects;
  }
  private async replayIntent(intent: JournalEvent): Promise<boolean> {
    const jobKey = `restore:${this.epoch}:${intent.sequence}`;
    const previous = await this.config.db.getJob(jobKey);
    const job: RestoreJob = { jobKey, subjectKey: intent.subjectKey!, intentSequence: intent.sequence, epochId: this.epoch!,
      status: "pending", attemptCount: (previous?.attemptCount ?? 0) + 1, nextAttemptAt: null, lastCode: null, receiptHash: null };
    await this.config.db.saveJob(job);
    try {
      const objects = await this.coveredObjects(intent);
      const subject = await this.config.db.resolveSubject(intent.subjectKey!);
      if (!subject) fail("SUBJECT_IDENTITY_UNRESOLVED");
      await this.config.db.erasePrivate(subject);
      for (const object of objects) {
        const result = await this.files.deleteAndVerify(object.objectKey);
        if (result.status !== "absent" || !["provider", "local-test"].includes(result.scope)) fail("FILE_ERASURE_UNVERIFIED");
        await this.config.db.clearPrivateReference(object);
      }
      if (!await this.config.db.verifyPrivateAbsent(subject)) fail("PRIVATE_APPDATA_REMAINS");
      for (const object of objects) await this.files.verifyAbsent(object.objectKey);
      const event = await this.journal().append({ kind: "erasure_completed", subjectKey: intent.subjectKey,
        intentSequence: intent.sequence, epoch: this.epoch, code: this.files.scope === "local-test" ? "LOCAL_TEST_ERASURE_COMPLETE" : "APP_PRIVATE_SCOPE_COMPLETE" });
      job.status = "completed"; job.receiptHash = receipt("replay", "completed", event.code!, event.sequence, event.head, this.epoch).receiptHash;
      await this.config.db.saveJob(job);
      return true;
    } catch (e) {
      const code = errorCode(e);
      job.status = code === "PROVIDER_FILE_DELETE_UNAVAILABLE" ? "blocked_storage" : "retry";
      job.lastCode = code; job.nextAttemptAt = new Date(Date.now() + 60_000);
      await this.config.db.saveJob(job);
      await this.journal().append({ kind: "erasure_retry", subjectKey: intent.subjectKey, intentSequence: intent.sequence,
        epoch: this.epoch, code });
      return false;
    }
  }
  async replay(auth: RestoreAdminAuthorization): Promise<RestoreReceipt> {
    admin(auth);
    return this.runExclusive(async () => {
      const verified = await this.requireEpoch();
      await this.config.db.saveEpoch({ id: this.epoch!, status: "replaying", journalSequence: verified.anchor.minSequence,
        journalHead: verified.anchor.expectedHead, lastCode: null });
      let completed = true;
      for (const intent of verified.events.filter(e => e.kind === "erasure_pending")) {
        // Replay every intent in every epoch; a pre-restore completion is never proof.
        if (!await this.replayIntent(intent)) completed = false;
      }
      const current = await this.journal().verify();
      await this.config.db.saveEpoch({ id: this.epoch!, status: completed ? "quarantined" : "blocked",
        journalSequence: current.anchor.minSequence, journalHead: current.anchor.expectedHead,
        lastCode: completed ? null : "RESTORE_REPLAY_RETRY_REQUIRED" });
      return receipt("replay", completed ? "replayed" : "blocked", completed ? "REPLAY_REQUIRES_VERIFICATION" : "RESTORE_REPLAY_RETRY_REQUIRED",
        current.anchor.minSequence, current.anchor.expectedHead, this.epoch);
    });
  }
  private async verifyEffects(): Promise<void> {
    const verified = await this.requireEpoch();
    for (const intent of verified.events.filter(e => e.kind === "erasure_pending")) {
      const latest = [...verified.events].reverse().find(e => e.intentSequence === intent.sequence && e.epoch === this.epoch);
      if (latest?.kind !== "erasure_completed") fail("RESTORE_ERASURE_JOB_INCOMPLETE");
      const job = await this.config.db.getJob(`restore:${this.epoch}:${intent.sequence}`);
      if (!job || job.status !== "completed") fail("RESTORE_ERASURE_JOB_INCOMPLETE");
      const subject = await this.config.db.resolveSubject(intent.subjectKey!);
      if (!subject || !await this.config.db.verifyPrivateAbsent(subject)) fail("PRIVATE_APPDATA_REMAINS");
      for (const object of await this.coveredObjects(intent)) await this.files.verifyAbsent(object.objectKey);
    }
  }
  async verifyRestore(auth: RestoreAdminAuthorization): Promise<RestoreReceipt> {
    admin(auth);
    return this.runExclusive(async () => {
      await this.verifyEffects();
      const event = await this.journal().append({ kind: "restore_verified", epoch: this.epoch, code: "RESTORE_APP_PRIVATE_SCOPE_VERIFIED" });
      await this.config.db.saveEpoch({ id: this.epoch!, status: "verified", journalSequence: event.sequence, journalHead: event.head, lastCode: null });
      return receipt("verify", "verified", "RESTORE_APP_PRIVATE_SCOPE_VERIFIED", event.sequence, event.head, this.epoch);
    });
  }
  async unquarantine(auth: RestoreAdminAuthorization): Promise<RestoreReceipt> {
    admin(auth);
    return this.runExclusive(async () => {
      const verified = await this.requireEpoch();
      if (this.latestEpoch(verified.events)?.status !== "restore_verified") fail("RESTORE_NOT_VERIFIED");
      await this.verifyEffects(); // Recheck after verify, before opening.
      const event = await this.journal().append({ kind: "restore_opened", epoch: this.epoch, code: "RESTORE_CONTROLLED_OPEN" });
      await this.config.db.saveEpoch({ id: this.epoch!, status: "opened", journalSequence: event.sequence, journalHead: event.head, lastCode: null });
      this.mode = "normal"; this.fault = undefined;
      return receipt("unquarantine", "opened", "RESTORE_CONTROLLED_OPEN", event.sequence, event.head, this.epoch);
    });
  }
}

let installed: PrivacyRestoreService | undefined;
/** Startup-only injection by parent; no env/credential/DB fallback. */
export function configurePrivacyRestoreRuntime(service: PrivacyRestoreService) { installed = service; }
export async function recordPrivacyErasureIntent(requesterUserId: number) {
  if (!installed) fail("VERIFIED_EXTERNAL_JOURNAL_REQUIRED");
  return installed.recordErasureIntent(requesterUserId);
}
export function privacyRestoreRuntime(): PrivacyRestoreService | undefined { return installed; }
