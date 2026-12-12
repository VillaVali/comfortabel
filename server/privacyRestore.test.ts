import { beforeEach, describe, expect, it, vi } from "vitest";
import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
vi.mock("drizzle-orm", async importOriginal => {
  const actual: any = await importOriginal();
  return { ...actual, eq: (col: any, value: any) => ({ kind: "eq", col, value }),
    and: (...parts: any[]) => ({ kind: "and", parts }), inArray: (col: any, values: any[]) => ({ kind: "in", col, values }),
    asc: (col: any) => ({ col, dir: "asc" }), desc: (col: any) => ({ col, dir: "desc" }) };
});
import { RetentionTestDb } from "./test/quickRetentionDb";
import { FileErasureJournal, GENESIS_HEAD, JournalAnchor, PrivacyKeyCodec, TrustedJournalAnchor } from "./privacyRestoreJournal";
import { DrizzlePrivacyRestoreDb } from "./privacyRestoreDb";
import { LocalTestPrivacyFileAdapter, unavailablePrivacyFileDeleteAdapter } from "./privacyRestoreFiles";
import { PrivacyRestoreService, authorizeRestoreAdminFromResolvedSession, configurePrivacyRestoreRuntime } from "./privacyRestore";
import { createPrivacyRestoreMiddleware } from "./privacyRestoreMiddleware";
import { createPrivacyRequest } from "./privacy";

const base = "/home/ubuntu/execution-003-20261210/privacy/fixtures";
const codec = new PrivacyKeyCodec(Buffer.alloc(32, 3), "execution003-fixture");
const admin = () => authorizeRestoreAdminFromResolvedSession({ id: 990031, role: "admin", isActive: true });
class IndependentFixtureAnchor implements TrustedJournalAnchor {
  value: JournalAnchor = { expectedHead: GENESIS_HEAD, minSequence: 0 };
  unavailable = false;
  async read() { if (this.unavailable) throw Error("injected unavailable"); return { ...this.value }; }
  async advance(previous: JournalAnchor, next: JournalAnchor) {
    if (this.unavailable || JSON.stringify(previous) !== JSON.stringify(this.value) || next.minSequence !== previous.minSequence + 1) throw Error("injected CAS failure");
    this.value = { ...next };
  }
}
async function fixture() {
  if (process.env.NODE_ENV !== "test" || process.env.TEST_ISOLATED !== "true" || process.env.DATABASE_URL) throw Error("isolated environment required");
  const root = path.join(base, randomUUID());
  const live = path.join(root, "live"); const outside = path.join(root, "outside-restore"); const objects = path.join(live, "objects");
  await fs.mkdir(objects, { recursive: true, mode: 0o700 }); await fs.mkdir(outside, { recursive: true, mode: 0o700 });
  for (const key of ["private/one.bin", "private/two.bin", "shared/house.bin", "financial/invoice.bin", "other/note.bin"]) {
    await fs.mkdir(path.dirname(path.join(objects, key)), { recursive: true, mode: 0o700 });
    await fs.writeFile(path.join(objects, key), `synthetic ${key}`, { mode: 0o600 });
  }
  const createdAt = new Date("2026-12-01T01:00:00.000Z");
  const db = new RetentionTestDb({
    users: [{ id: 990001, createdAt, name: "Own synthetic", email: "own@synthetisch.invalid", passwordHash: "fixture-only", isActive: true },
      { id: 990002, createdAt, name: "Other synthetic", email: "other@synthetisch.invalid", isActive: true }],
    customers: [{ id: 990003, userId: 990001, email: "own@synthetisch.invalid", firstName: "Own", notes: "private" }],
    properties: [{ id: 990004, customerId: 990003, roofType: "plat_dak", street: "Synthetic", amountMinor: 100 }],
    propertyMembers: [{ id: 990005, propertyId: 990004, userId: 990001, status: "active" }, { id: 990006, propertyId: 990004, userId: 990002, status: "active" }],
    userProfile: [{ id: 1, userId: 990001, phone: "private" }, { id: 2, userId: 990002, phone: "other" }],
    consents: [{ id: 1, userId: 990001, granted: true }],
    chatMessages: [{ id: 1, userId: 990001, propertyId: 990004, content: "private" }],
    notifications: [{ id: 1, userId: 990001, title: "private" }],
    emailVerificationTokens: [{ id: 1, userId: 990001, token: "synthetic" }],
    dossierNotes: [{ id: 1, userId: 990001, body: "private" }],
    invitations: [{ id: 1, customerId: 990003, email: "private" }],
    documents: [
      { id: 1, uploadedBy: 990001, propertyId: null, type: "foto", title: "private1", fileKey: "private/one.bin", fileUrl: "privateurl" },
      { id: 2, uploadedBy: 990001, propertyId: null, type: "overig", title: "private2", fileKey: "private/two.bin", fileUrl: "privateurl" },
      { id: 3, uploadedBy: 990001, propertyId: 990004, type: "foto", title: "shared", fileKey: "shared/house.bin", fileUrl: "sharedurl" },
      { id: 4, uploadedBy: 990001, propertyId: null, type: "factuur", title: "legal", fileKey: "financial/invoice.bin", fileUrl: "legalurl" },
      { id: 5, uploadedBy: 990002, propertyId: null, type: "overig", title: "other", fileKey: "other/note.bin", fileUrl: "otherurl" },
    ],
    subscriptions: [{ id: 1, customerId: 990003, amountMinor: 10000, providerCustomerId: "legal-synthetic" }],
    paymentTransactions: [{ id: 1, customerId: 990003, amountMinor: 10000, status: "paid" }],
    moneybirdContactLinks: [{ id: 1, userId: 990001, providerContactId: "legal-synthetic" }],
    privacyRequests: [], privacyRequestEvents: [], auditLog: [], privacyRestoreJobs: [], privacyRestoreEpochs: [],
  });
  const original = structuredClone(db.tables);
  const snapshot = path.join(root, "snapshot"); await fs.cp(live, snapshot, { recursive: true });
  const anchor = new IndependentFixtureAnchor();
  const journal = new FileErasureJournal({ directory: outside, appDataRoots: [live], codec, trustedAnchor: anchor, outsideRestoreBoundary: true });
  await journal.initializeEmpty();
  const files = new LocalTestPrivacyFileAdapter(objects);
  const adapter = new DrizzlePrivacyRestoreDb(db, codec);
  const service = new PrivacyRestoreService({ mode: "normal", journal, db: adapter, codec, files });
  async function restore() { db.tables = structuredClone(original); await fs.rm(live, { recursive: true }); await fs.cp(snapshot, live, { recursive: true }); }
  return { root, live, objects, outside, db, original, anchor, journal, files, adapter, service, restore };
}
async function absent(file: string) { try { await fs.stat(file); return false; } catch (e: any) { if (e.code === "ENOENT") return true; throw e; } }
async function closed(service: PrivacyRestoreService) { expect((await service.accessDecision()).open).toBe(false); }

describe("Execution003 product restore functions; synthetic DB and physical files", () => {
  it("normal baseline is open without journal, explicit restore/quarantine fail closed", async () => {
    const f = await fixture();
    for (const mode of ["restore", "quarantine"] as const) await closed(new PrivacyRestoreService({ mode, db: f.adapter, codec }));
    expect((await new PrivacyRestoreService({ db: f.adapter, codec }).accessDecision()).open).toBe(true);
  });
  it("minimum journal precedes submit; existing blocked_storage is never upgraded", async () => {
    const f = await fixture(); configurePrivacyRestoreRuntime(f.service);
    const first = await createPrivacyRequest(f.db, { requesterUserId: 990001, kind: "erasure", note: "never in journal" });
    const again = await createPrivacyRequest(f.db, { requesterUserId: 990001, kind: "erasure" });
    expect(first.status).toBe("blocked_storage"); expect(again.replayed).toBe(true);
    expect(f.db.rowsOf("privacyRequests")[0].resolutionCode).toBe("STORAGE_ERASURE_UNVERIFIED");
    const events = (await f.journal.verify()).events;
    expect(events).toHaveLength(1); expect(events[0].objectKeys).toHaveLength(2);
    const text = await fs.readFile(f.journal.file, "utf8");
    for (const value of ["Own synthetic", "own@", "private/one.bin", "990001", "never in journal"]) expect(text).not.toContain(value);
    expect(f.db.rowsOf("users")[0].isActive).toBe(true);
  });
  it("actually erases account-private appdata and bytes, preserving shared property/membership/financial/other account", async () => {
    const f = await fixture(); await f.service.recordErasureIntent(990001); const auth = admin();
    await f.service.startRestore(auth); await f.restore(); await closed(f.service);
    const replay = await f.service.replay(auth); expect(replay.status).toBe("replayed"); await closed(f.service);
    expect(await absent(path.join(f.objects, "private/one.bin"))).toBe(true);
    expect(await f.adapter.verifyPrivateAbsent((await f.adapter.getSubject(990001))!)).toBe(true);
    for (const table of ["properties", "propertyMembers", "subscriptions", "paymentTransactions", "moneybirdContactLinks"]) expect(f.db.rowsOf(table)).toEqual(f.original[table]);
    expect(f.db.rowsOf("users")[1]).toEqual(f.original.users[1]);
    expect(f.db.rowsOf("documents").find(r => r.id === 3)).toEqual(f.original.documents[2]);
    for (const key of ["shared/house.bin", "financial/invoice.bin", "other/note.bin"]) expect(await absent(path.join(f.objects, key))).toBe(false);
    await f.service.verifyRestore(auth); await closed(f.service); await f.service.unquarantine(auth);
    expect((await f.service.accessDecision()).open).toBe(true);
  });
  it("replayed identity remains idempotent across retry and a second real snapshot-copy restore", async () => {
    const f = await fixture(); const first = await f.service.recordErasureIntent(990001);
    expect(await f.service.recordErasureIntent(990001)).toEqual({ intentSequence: first.intentSequence, replayed: true });
    const auth = admin(); await f.service.startRestore(auth); await f.service.replay(auth); await f.service.replay(auth);
    await f.service.verifyRestore(auth); await f.service.unquarantine(auth); await f.service.startRestore(auth); await f.restore();
    expect(await absent(path.join(f.objects, "private/one.bin"))).toBe(false);
    await closed(f.service); await f.service.replay(auth); await f.service.verifyRestore(auth); await f.service.unquarantine(auth);
    expect(await absent(path.join(f.objects, "private/one.bin"))).toBe(true);
    expect((await f.journal.verify()).events.filter(e => e.kind === "erasure_pending")).toHaveLength(1);
  });
  it("partial local delete becomes durable retry; next replay removes remaining bytes", async () => {
    const f = await fixture(); let inject = true;
    const files = { scope: "local-test" as const, verifyAbsent: f.files.verifyAbsent.bind(f.files), async deleteAndVerify(key: string) {
      if (inject && key === "private/two.bin") throw Error("injected physical unlink failure"); return f.files.deleteAndVerify(key); } };
    const service = new PrivacyRestoreService({ journal: f.journal, db: f.adapter, codec, files }); const auth = admin();
    await service.recordErasureIntent(990001); await service.startRestore(auth);
    expect((await service.replay(auth)).status).toBe("blocked");
    expect(await absent(path.join(f.objects, "private/one.bin"))).toBe(true);
    expect(await absent(path.join(f.objects, "private/two.bin"))).toBe(false); await closed(service);
    expect(f.db.rowsOf("privacyRestoreJobs").find(r => r.epochId)?.status).toBe("retry");
    await expect(service.verifyRestore(auth)).rejects.toMatchObject({ code: "RESTORE_ERASURE_JOB_INCOMPLETE" });
    inject = false; expect((await service.replay(auth)).status).toBe("replayed");
    await service.verifyRestore(auth); await service.unquarantine(auth); expect(await absent(path.join(f.objects, "private/two.bin"))).toBe(true);
  });
  it("unavailable provider keeps blocked_storage and cannot unquarantine", async () => {
    const f = await fixture(); const service = new PrivacyRestoreService({ journal: f.journal, db: f.adapter, codec, files: unavailablePrivacyFileDeleteAdapter });
    await service.recordErasureIntent(990001); const auth = admin(); await service.startRestore(auth);
    expect((await service.replay(auth)).status).toBe("blocked");
    expect(f.db.rowsOf("privacyRestoreJobs").find(r => r.epochId)?.status).toBe("blocked_storage");
    await expect(service.unquarantine(auth)).rejects.toMatchObject({ code: "RESTORE_NOT_VERIFIED" }); await closed(service);
  });
  it("missing journal is never auto-bootstrapped and prevents destructive submit/startrestore", async () => {
    const f = await fixture(); await fs.unlink(f.journal.file); configurePrivacyRestoreRuntime(f.service);
    await expect(createPrivacyRequest(f.db, { requesterUserId: 990001, kind: "erasure" })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(f.db.rowsOf("privacyRequests")).toHaveLength(0);
    await expect(f.service.startRestore(admin())).rejects.toBeDefined(); await closed(f.service);
  });
  it("corrupt HMAC journal fails closed", async () => {
    const f = await fixture(); await f.service.recordErasureIntent(990001);
    const data = JSON.parse(await fs.readFile(f.journal.file, "utf8")); data.events[0].code = "FORGED_CODE";
    await fs.writeFile(f.journal.file, JSON.stringify(data)); await expect(f.journal.verify()).rejects.toMatchObject({ code: "JOURNAL_AUTHENTICITY_INVALID" }); await closed(f.service);
  });
  it("valid old HMAC journal rollback cannot use self-watermark as proof", async () => {
    const f = await fixture(); const previous = await fs.readFile(f.journal.file);
    await f.service.recordErasureIntent(990001); await fs.writeFile(f.journal.file, previous);
    await expect(f.journal.verify()).rejects.toMatchObject({ code: "JOURNAL_WATERMARK_ROLLBACK_OR_DRIFT" }); await closed(f.service);
  });
  it("external anchor outage and failed CAS prevent acknowledging intent", async () => {
    const f = await fixture(); f.anchor.unavailable = true;
    await expect(f.service.recordErasureIntent(990001)).rejects.toBeDefined(); await closed(f.service);
    f.anchor.unavailable = false; f.anchor.advance = async () => { throw Error("injected external CAS failure"); };
    await expect(f.service.recordErasureIntent(990001)).rejects.toBeDefined(); await closed(f.service);
    expect(f.db.rowsOf("users")[0].name).toBe("Own synthetic");
  });
  it("new/uncovered restored private object closes before erasure", async () => {
    const f = await fixture(); await f.service.recordErasureIntent(990001);
    f.db.rowsOf("documents").push({ id: 8, uploadedBy: 990001, fileKey: "private/new.bin", type: "foto" });
    const auth = admin(); await f.service.startRestore(auth); expect((await f.service.replay(auth)).status).toBe("blocked");
    expect(f.db.rowsOf("users")[0].name).toBe("Own synthetic"); await closed(f.service);
  });
  it("shared ownership conflict closes without deleting shared object", async () => {
    const f = await fixture(); await f.service.recordErasureIntent(990001); f.db.rowsOf("documents")[0].propertyId = 990004;
    const auth = admin(); await f.service.startRestore(auth); expect((await f.service.replay(auth)).status).toBe("blocked");
    expect(await absent(path.join(f.objects, "private/one.bin"))).toBe(false); await closed(f.service);
  });
  it("ID reuse with changed createdAt never erases replacement account", async () => {
    const f = await fixture(); await f.service.recordErasureIntent(990001); f.db.rowsOf("users")[0].createdAt = new Date("2026-12-09T00:00:00Z");
    const auth = admin(); await f.service.startRestore(auth); expect((await f.service.replay(auth)).status).toBe("blocked");
    expect(f.db.rowsOf("users")[0].name).toBe("Own synthetic"); await closed(f.service);
  });
  it("restart discovers durable restore quarantine even with normal baseline mode", async () => {
    const f = await fixture(); await f.service.recordErasureIntent(990001); await f.service.startRestore(admin());
    const restart = new PrivacyRestoreService({ journal: f.journal, db: f.adapter, codec, files: f.files }); await closed(restart);
    await expect(restart.unquarantine(admin())).rejects.toMatchObject({ code: "RESTORE_NOT_VERIFIED" });
  });
  it("opening is blocked if private bytes reappear after verify", async () => {
    const f = await fixture(); await f.service.recordErasureIntent(990001); const auth = admin(); await f.service.startRestore(auth); await f.service.replay(auth); await f.service.verifyRestore(auth);
    await fs.writeFile(path.join(f.objects, "private/one.bin"), "restored synthetic", { mode: 0o600 });
    await expect(f.service.unquarantine(auth)).rejects.toMatchObject({ code: "PRIVATE_FILE_STILL_PRESENT" }); await closed(f.service);
  });
  it("local file adapter rejects traversal, symlinks and production mode", async () => {
    const f = await fixture(); await expect(f.files.deleteAndVerify("../outside")).rejects.toMatchObject({ code: "UNSAFE_LOCAL_OBJECT_KEY" });
    await fs.symlink(path.join(f.objects, "shared/house.bin"), path.join(f.objects, "private/link.bin"));
    await expect(f.files.deleteAndVerify("private/link.bin")).rejects.toMatchObject({ code: "SYMLINK_PATH_BLOCKED" });
    const previous = process.env.NODE_ENV; process.env.NODE_ENV = "production";
    try { expect(() => new LocalTestPrivacyFileAdapter(f.objects)).toThrow("LOCAL_FILE_TEST_ONLY"); } finally { process.env.NODE_ENV = previous; }
  });
  it("journal rejects restored directory, broad permissions and symlink journal", async () => {
    const f = await fixture(); expect(() => new FileErasureJournal({ directory: f.objects, appDataRoots: [f.live], codec, trustedAnchor: f.anchor, outsideRestoreBoundary: true })).toThrow("JOURNAL_INSIDE_RESTORE_BOUNDARY");
    await fs.chmod(f.outside, 0o755); await expect(f.journal.verify()).rejects.toMatchObject({ code: "JOURNAL_PERMISSIONS_UNSAFE" }); await fs.chmod(f.outside, 0o700);
    const saved = f.journal.file + ".saved"; await fs.rename(f.journal.file, saved); await fs.symlink(saved, f.journal.file);
    await expect(f.journal.verify()).rejects.toMatchObject({ code: "SYMLINK_PATH_BLOCKED" });
  });
  it("admin authorization rejects inactive/user/forged caller authorization", async () => {
    const f = await fixture(); expect(() => authorizeRestoreAdminFromResolvedSession({ id: 2, role: "user", isActive: true })).toThrow("RESTORE_ADMIN_REQUIRED");
    expect(() => authorizeRestoreAdminFromResolvedSession({ id: 2, role: "admin", isActive: false })).toThrow("RESTORE_ADMIN_REQUIRED");
    await expect(f.service.startRestore({} as any)).rejects.toMatchObject({ code: "RESTORE_ADMIN_REQUIRED" });
  });
  it("middleware gates all API methods, baseline pass-through and exact non-sensitive health only", async () => {
    async function invoke(middleware: any, method: string, url: string) {
      let next = false; let status = 0;
      const res: any = { setHeader() {}, status(value: number) { status = value; return this; }, json() {} };
      await middleware({ method, path: url, headers: {} }, res, () => { next = true; }); return { next, status };
    }
    const gate = createPrivacyRestoreMiddleware({ mode: "restore", nonSensitiveHealthPaths: ["/api/build-info"] });
    for (const method of ["GET", "POST", "PUT", "DELETE", "PATCH", "HEAD", "OPTIONS"]) expect(await invoke(gate, method, "/api/trpc/batch")).toEqual({ next: false, status: 503 });
    expect(await invoke(gate, "GET", "/api/build-info")).toEqual({ next: true, status: 0 });
    expect(await invoke(gate, "POST", "/api/build-info")).toEqual({ next: false, status: 503 });
    expect(await invoke(createPrivacyRestoreMiddleware(), "POST", "/api/upload")).toEqual({ next: true, status: 0 });
    expect(await invoke(gate, "POST", "/api/privacy-restore-admin/unquarantine")).toEqual({ next: false, status: 503 });
  });
});
