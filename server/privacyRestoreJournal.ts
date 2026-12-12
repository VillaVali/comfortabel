import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { promises as fs, constants } from "node:fs";
import path from "node:path";

export const RESTORE_POLICY = "comfortabel-account-private-v1" as const;
export const GENESIS_HEAD = "0".repeat(64);
export class PrivacyRestoreError extends Error {
  constructor(readonly code: string) { super(code); this.name = "PrivacyRestoreError"; }
}
export function fail(code: string): never { throw new PrivacyRestoreError(code); }
export type JournalAnchor = { expectedHead: string; minSequence: number };
/** Must live in an independently administered, monotonic store OUTSIDE all app
 * restores. Never implement this by reading a watermark alongside this journal.
 * advance is compare-and-set; acknowledge only after independently durable write.
 */
export interface TrustedJournalAnchor {
  read(): Promise<JournalAnchor>;
  advance(previous: JournalAnchor, next: JournalAnchor): Promise<void>;
}
export type JournalEventKind = "erasure_pending" | "erasure_retry" | "erasure_completed" |
  "restore_started" | "restore_verified" | "restore_opened";
export type JournalEvent = {
  sequence: number; previousHead: string; head: string; kind: JournalEventKind;
  at: string; policy: typeof RESTORE_POLICY; subjectKey?: string; objectKeys?: string[];
  epoch?: string; intentSequence?: number; code?: string;
};
export type EventInput = Omit<JournalEvent, "sequence" | "previousHead" | "head" | "at" | "policy">;
export type VerifiedJournal = { events: JournalEvent[]; anchor: JournalAnchor };
export interface ErasureJournal {
  verify(): Promise<VerifiedJournal>;
  append(event: EventInput): Promise<JournalEvent>;
}
export class PrivacyKeyCodec {
  private readonly key: Buffer;
  constructor(key: Buffer, readonly namespace: string) {
    if (key.length < 32 || !/^[a-z0-9_-]{3,64}$/.test(namespace)) fail("INVALID_JOURNAL_KEY_CONFIG");
    this.key = Buffer.from(key);
  }
  private digest(domain: string, value: string): string {
    return createHmac("sha256", this.key).update(JSON.stringify([this.namespace, domain, value])).digest("hex");
  }
  subject(user: { id: number; createdAt: Date | string }): string {
    if (!Number.isSafeInteger(user.id) || user.id <= 0) fail("INVALID_SUBJECT_IDENTITY");
    const date = new Date(user.createdAt);
    if (!Number.isFinite(date.getTime())) fail("INVALID_SUBJECT_IDENTITY");
    return this.digest("subject", `${user.id}:${date.toISOString()}`);
  }
  object(key: string): string {
    if (!key || key.length > 4096) fail("INVALID_OBJECT_IDENTITY");
    return this.digest("object", key);
  }
  sign(value: unknown): string { return this.digest("journal", JSON.stringify(value)); }
}
const HEX = /^[a-f0-9]{64}$/;
const KINDS = new Set<JournalEventKind>(["erasure_pending", "erasure_retry", "erasure_completed", "restore_started", "restore_verified", "restore_opened"]);
function validAnchor(a: JournalAnchor) {
  if (!a || !HEX.test(a.expectedHead) || !Number.isSafeInteger(a.minSequence) || a.minSequence < 0) fail("UNTRUSTED_JOURNAL_WATERMARK");
}
function same(a: JournalAnchor, b: JournalAnchor) {
  return a.expectedHead === b.expectedHead && a.minSequence === b.minSequence;
}
function validateInput(e: EventInput) {
  const allowed = new Set(["kind", "subjectKey", "objectKeys", "epoch", "intentSequence", "code"]);
  if (Object.keys(e).some(k => !allowed.has(k)) || !KINDS.has(e.kind)) fail("INVALID_JOURNAL_EVENT");
  if (e.code !== undefined && !/^[A-Z0-9_]{1,64}$/.test(e.code)) fail("INVALID_JOURNAL_EVENT");
  if (e.subjectKey !== undefined && !HEX.test(e.subjectKey)) fail("INVALID_JOURNAL_EVENT");
  if (e.objectKeys !== undefined && (!Array.isArray(e.objectKeys) || e.objectKeys.length > 10000 ||
    e.objectKeys.some(k => typeof k !== "string" || !HEX.test(k)) || new Set(e.objectKeys).size !== e.objectKeys.length)) fail("INVALID_JOURNAL_EVENT");
  if (e.epoch !== undefined && !/^[a-f0-9-]{36}$/.test(e.epoch)) fail("INVALID_JOURNAL_EVENT");
  if (e.intentSequence !== undefined && (!Number.isSafeInteger(e.intentSequence) || e.intentSequence < 1)) fail("INVALID_JOURNAL_EVENT");
  if (e.kind === "erasure_pending" && (!e.subjectKey || !e.objectKeys || e.intentSequence !== undefined || e.epoch !== undefined)) fail("INVALID_JOURNAL_EVENT");
  if ((e.kind === "erasure_retry" || e.kind === "erasure_completed") && (!e.subjectKey || !e.intentSequence || e.objectKeys !== undefined)) fail("INVALID_JOURNAL_EVENT");
  if (e.kind.startsWith("restore_") && (!e.epoch || e.subjectKey !== undefined || e.objectKeys !== undefined || e.intentSequence !== undefined)) fail("INVALID_JOURNAL_EVENT");
}

/** Check every ancestor; restrictive journal paths cannot traverse symlinks. */
export async function assertCanonicalPath(target: string, allowMissingLeaf = false) {
  if (!path.isAbsolute(target) || path.resolve(target) !== target) fail("NONCANONICAL_PATH");
  const parts = target.split(path.sep).filter(Boolean);
  let current = path.parse(target).root;
  for (let i = 0; i < parts.length; i++) {
    current = path.join(current, parts[i]);
    try {
      const stat = await fs.lstat(current);
      if (stat.isSymbolicLink()) fail("SYMLINK_PATH_BLOCKED");
      if (i < parts.length - 1 && !stat.isDirectory()) fail("INVALID_PATH_ANCESTOR");
    } catch (e: any) {
      if (e.code === "ENOENT" && allowMissingLeaf && i === parts.length - 1) return;
      throw e;
    }
  }
}

export class FileErasureJournal implements ErasureJournal {
  readonly file: string;
  constructor(private readonly options: {
    directory: string; appDataRoots: string[]; codec: PrivacyKeyCodec;
    trustedAnchor: TrustedJournalAnchor;
    /** Operator-declared boundary: directory excluded from DB/filesystem restores. */
    outsideRestoreBoundary: true;
  }) {
    if (options.outsideRestoreBoundary !== true || !options.trustedAnchor || !options.appDataRoots.length) fail("EXTERNAL_JOURNAL_REQUIRED");
    if (!path.isAbsolute(options.directory) || path.resolve(options.directory) !== options.directory) fail("NONCANONICAL_PATH");
    for (const root of options.appDataRoots) {
      if (!path.isAbsolute(root) || path.resolve(root) !== root) fail("NONCANONICAL_PATH");
      const relative = path.relative(root, options.directory);
      const reverse = path.relative(options.directory, root);
      if ((!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative)) ||
          (!reverse.startsWith(`..${path.sep}`) && reverse !== ".." && !path.isAbsolute(reverse))) fail("JOURNAL_INSIDE_RESTORE_BOUNDARY");
    }
    this.file = path.join(options.directory, "erasure-journal.json");
  }
  private async checkDirectory() {
    await assertCanonicalPath(this.options.directory);
    const stat = await fs.stat(this.options.directory);
    if (!stat.isDirectory() || (stat.mode & 0o077) !== 0 || stat.uid !== process.getuid?.()) fail("JOURNAL_PERMISSIONS_UNSAFE");
    for (const root of this.options.appDataRoots) await assertCanonicalPath(root);
  }
  private async atomicWrite(events: JournalEvent[]) {
    const temporary = path.join(this.options.directory, `.journal-${randomUUID()}.tmp`);
    const handle = await fs.open(temporary, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
    try {
      await handle.writeFile(JSON.stringify({ version: 1, namespace: this.options.codec.namespace, events }) + "\n");
      await handle.sync();
    } finally { await handle.close(); }
    try {
      await fs.rename(temporary, this.file);
      const dir = await fs.open(this.options.directory, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
      try { await dir.sync(); } finally { await dir.close(); }
    } finally { await fs.rm(temporary, { force: true }); }
  }
  private async exclusive<T>(fn: () => Promise<T>): Promise<T> {
    await this.checkDirectory();
    const lockPath = path.join(this.options.directory, "journal.lock");
    let lock;
    try { lock = await fs.open(lockPath, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW, 0o600); }
    catch { return fail("JOURNAL_BUSY_OR_UNAVAILABLE"); }
    try { return await fn(); } finally { await lock.close(); await fs.unlink(lockPath); }
  }
  /** Explicit operator bootstrap ONLY with independently known genesis. Missing
   * journals are never automatically initialized during verify/replay. */
  async initializeEmpty(): Promise<void> {
    await this.exclusive(async () => {
      const anchor = await this.options.trustedAnchor.read(); validAnchor(anchor);
      if (anchor.minSequence !== 0 || anchor.expectedHead !== GENESIS_HEAD) fail("JOURNAL_BOOTSTRAP_NOT_GENESIS");
      try { await fs.lstat(this.file); fail("JOURNAL_ALREADY_EXISTS"); }
      catch (e: any) { if (e.code !== "ENOENT") throw e; }
      await this.atomicWrite([]);
      await this.verify();
    });
  }
  async verify(): Promise<VerifiedJournal> {
    try {
      await this.checkDirectory();
      const anchor = await this.options.trustedAnchor.read(); validAnchor(anchor);
      await assertCanonicalPath(this.file);
      const handle = await fs.open(this.file, constants.O_RDONLY | constants.O_NOFOLLOW);
      let data: any;
      try {
        const stat = await handle.stat();
        if (!stat.isFile() || stat.nlink !== 1 || stat.size > 32 * 1024 * 1024 || (stat.mode & 0o077) !== 0 || stat.uid !== process.getuid?.()) fail("JOURNAL_PERMISSIONS_UNSAFE");
        data = JSON.parse(await handle.readFile("utf8"));
      } finally { await handle.close(); }
      if (!data || Object.keys(data).sort().join() !== "events,namespace,version" || data.version !== 1 || data.namespace !== this.options.codec.namespace || !Array.isArray(data.events)) fail("JOURNAL_SCHEMA_INVALID");
      let head = GENESIS_HEAD;
      for (let i = 0; i < data.events.length; i++) {
        const event = data.events[i] as JournalEvent;
        if (!event || event.sequence !== i + 1 || event.previousHead !== head || event.policy !== RESTORE_POLICY || !HEX.test(event.head) || !Number.isFinite(Date.parse(event.at))) fail("JOURNAL_CHAIN_INVALID");
        const { head: signature, sequence, previousHead, at, policy, ...input } = event;
        validateInput(input);
        const expected = this.options.codec.sign({ sequence, previousHead, at, policy, ...input });
        if (!timingSafeEqual(Buffer.from(signature, "hex"), Buffer.from(expected, "hex"))) fail("JOURNAL_AUTHENTICITY_INVALID");
        if (event.intentSequence !== undefined) {
          const intent = data.events[event.intentSequence - 1];
          if (!intent || intent.kind !== "erasure_pending" || intent.sequence >= event.sequence || intent.subjectKey !== event.subjectKey) fail("JOURNAL_INTENT_INVALID");
        }
        if (event.kind === "erasure_pending" && data.events.slice(0, i).some((e: JournalEvent) => e.kind === "erasure_pending" && e.subjectKey === event.subjectKey)) fail("JOURNAL_DUPLICATE_IDENTITY");
        head = signature;
      }
      // Exact external head and sequence required: being ahead is also closed
      // (crash between file fsync and anchor CAS requires operator reconciliation).
      if (data.events.length !== anchor.minSequence || head !== anchor.expectedHead) fail("JOURNAL_WATERMARK_ROLLBACK_OR_DRIFT");
      const second = await this.options.trustedAnchor.read(); validAnchor(second);
      if (!same(anchor, second)) fail("JOURNAL_ANCHOR_CHANGED");
      return { events: data.events, anchor };
    } catch (e) {
      if (e instanceof PrivacyRestoreError) throw e;
      return fail("JOURNAL_UNAVAILABLE_OR_CORRUPT");
    }
  }
  async append(input: EventInput): Promise<JournalEvent> {
    validateInput(input);
    return this.exclusive(async () => {
      const verified = await this.verify();
      const unsigned = { sequence: verified.anchor.minSequence + 1, previousHead: verified.anchor.expectedHead,
        at: new Date().toISOString(), policy: RESTORE_POLICY, ...input };
      const event: JournalEvent = { ...unsigned, head: this.options.codec.sign(unsigned) };
      await this.atomicWrite([...verified.events, event]);
      await this.options.trustedAnchor.advance(verified.anchor, { expectedHead: event.head, minSequence: event.sequence });
      await this.verify();
      return event;
    });
  }
}
