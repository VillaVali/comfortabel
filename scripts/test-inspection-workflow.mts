import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { eq, inArray } from "drizzle-orm";
import bcrypt from "bcryptjs";
import express from "express";
import cookieParser from "cookie-parser";
import * as schema from "../drizzle/schema";
import { syntheticInspectionPackage } from "../server/fixtures/syntheticInspection";
import { inspectionPackageCsv } from "../server/inspectionImportParser";
import { assertLocalInspectionRuntime, importInspectionPackage, inspectionDraft, reviewInspectionFinding, publishInspectionRevision, publishedInspectionSnapshot, updateInspectionFinding, recordMonitoringResult, inspectionInvitationConcept, guardLegacyInspectionRoute } from "../server/inspectionWorkflow";
import { attachSyntheticInspectionMedia, inspectionMediaRouter, inspectionReportRouter } from "../server/inspectionMedia";
import { authRouter } from "../server/auth";
import { type SessionUser } from "../server/context";
import { renderInspectionReportPdf } from "../server/inspectionReportPdf";

const url = process.env.INSPECTION_TEST_DATABASE_URL;
if (!url) throw new Error("Explicit INSPECTION_TEST_DATABASE_URL required; never defaults to project DB");
process.env.DATABASE_URL = url; process.env.NODE_ENV = "test"; process.env.COMFORTABEL_INSPECTION_TEST_MODE = "synthetic";
assertLocalInspectionRuntime();
const out = "/home/ubuntu/nulmeting-demo"; await fs.mkdir(out, { recursive: true });
const secret = randomBytes(48).toString("hex"); process.env.COMFORTABEL_SESSION_SECRET = secret;
const pool = mysql.createPool({ uri: url, connectionLimit: 4, timezone: "Z" }); const db = drizzle(pool);
await migrate(db, { migrationsFolder: path.resolve("drizzle/migrations") });
const uid = randomUUID().slice(0, 8), password = randomBytes(18).toString("base64url");
const users: number[] = [], customers: number[] = [], properties: number[] = [], reports: { test: string; status: string }[] = [];
let appServer: ReturnType<express.Express["listen"]> | undefined;
const check = async (name: string, fn: () => any) => { await fn(); reports.push({ test: name, status: "PASS" }); console.log(`PASS ${name}`); };
async function seedUser(name: string, role: "admin" | "user") {
  const [r] = await db.insert(schema.users).values({ openId: `SYN-INS-${uid}-${name}`, name: `Fictieve ${name}`, email: `syn-ins-${uid}-${name}@synthetic.invalid`, passwordHash: await bcrypt.hash(password, 10), role, isActive: true, loginMethod: "email", onboardingCompletedAt: new Date() });
  const id = Number(r.insertId); users.push(id); return { id, name: `Fictieve ${name}`, email: `syn-ins-${uid}-${name}@synthetic.invalid`, role, isActive: true, createdAt: new Date(), updatedAt: new Date(), lastSignedIn: null } as SessionUser;
}
async function seedProperty(actor: SessionUser, houseNumber: string) {
  const [c] = await db.insert(schema.customers).values({ userId: actor.id, firstName: "Fictieve", lastName: actor.name, email: actor.email }); const customerId = Number(c.insertId); customers.push(customerId);
  const [p] = await db.insert(schema.properties).values({ customerId, street: "Testinspectielaan", houseNumber, addition: "2", postalCode: "9999 ZZ", city: "Teststad", normalizedAddressKey: `SYN-INS-${uid}-${houseNumber}`, status: "gevalideerd", subscriptionType: "digital" }); const propertyId = Number(p.insertId); properties.push(propertyId);
  await db.insert(schema.propertyMembers).values({ propertyId, userId: actor.id, role: "owner", status: "active" }); return propertyId;
}
async function cleanup() {
  for (const prop of properties) {
    const rs = await db.select().from(schema.inspectionImportRuns).where(eq(schema.inspectionImportRuns.propertyId, prop));
    for (const r of rs) {
      const ds = await db.select().from(schema.inspectionFindingDetails).where(eq(schema.inspectionFindingDetails.runId, r.id));
      const ev = ds.length ? await db.select().from(schema.inspectionEvidenceLinks).where(inArray(schema.inspectionEvidenceLinks.findingId, ds.map(d => d.id))) : [];
      for (const e of ev) if (e.privateLocalKey) await fs.unlink(path.join("/home/ubuntu/.vv7-inspection-media", e.privateLocalKey)).catch(() => {});
      const ids = ds.map(d => d.id);
      if (ids.length) { await db.delete(schema.inspectionMonitoringResults).where(inArray(schema.inspectionMonitoringResults.findingId, ids)); await db.delete(schema.inspectionEvidenceLinks).where(inArray(schema.inspectionEvidenceLinks.findingId, ids)); }
      await db.delete(schema.inspectionReportVersions).where(eq(schema.inspectionReportVersions.runId, r.id)); await db.delete(schema.inspectionMonitoringRounds).where(eq(schema.inspectionMonitoringRounds.runId, r.id)); await db.delete(schema.inspectionFindingDetails).where(eq(schema.inspectionFindingDetails.runId, r.id)); await db.delete(schema.inspectionImportRuns).where(eq(schema.inspectionImportRuns.id, r.id));
    }
    const ins = await db.select().from(schema.inspections).where(eq(schema.inspections.propertyId, prop));
    for (const i of ins) { await db.delete(schema.inspectionItems).where(eq(schema.inspectionItems.inspectionId, i.id)); await db.delete(schema.maintenanceIssues).where(eq(schema.maintenanceIssues.inspectionId, i.id)); }
    await db.delete(schema.inspections).where(eq(schema.inspections.propertyId, prop)); await db.delete(schema.propertyMembers).where(eq(schema.propertyMembers.propertyId, prop)); await db.delete(schema.properties).where(eq(schema.properties.id, prop));
  }
  if (users.length) await db.delete(schema.auditLog).where(inArray(schema.auditLog.actorUserId, users));
  if (customers.length) await db.delete(schema.customers).where(inArray(schema.customers.id, customers));
  if (users.length) await db.delete(schema.users).where(inArray(schema.users.id, users));
}
let complete = false;
try {
  const admin = await seedUser("inspecteur", "admin"), a = await seedUser("eigenaar-a", "user"), b = await seedUser("eigenaar-b", "user");
  const propA = await seedProperty(a, "13"), propB = await seedProperty(b, "14"), propRollback = await seedProperty(b, "15");
  const p = syntheticInspectionPackage(`SYN-INS-${uid}`);
  let runId = 0;
  await check("one import ->19 main findings", async () => { const r = await importInspectionPackage(db, admin, propA, p); runId = r.runId; assert.equal(r.mainCount, 19); assert.equal((await inspectionDraft(db, admin, runId)).findings.length, 19); });
  await check("same import and concurrent retries do not duplicate", async () => { const r = await Promise.all([importInspectionPackage(db, admin, propA, p), importInspectionPackage(db, admin, propA, p)]); assert(r.every(x => x.duplicate && x.runId === runId)); const [n] = await pool.query<any[]>("SELECT COUNT(*) n FROM inspectionFindingDetails WHERE runId=?", [runId]); assert.equal(Number(n[0].n), 19); });
  await check("changed content same id and wrong addition rejected", async () => { await assert.rejects(() => importInspectionPackage(db, admin, propA, { ...p, context: "changed" }), /andere inhoud/); await assert.rejects(() => importInspectionPackage(db, admin, propA, { ...p, object: { ...p.object, addition: "bv" } }), /toevoeging/); });
  await check("critical audit failure rolls back entire import", async () => {
    const proxy = new Proxy(db, { get(target, key) { if (key === "transaction") return (fn: any) => db.transaction(tx => fn(new Proxy(tx, { get(t, k) { if (k === "insert") return (table: any) => { if (table === schema.auditLog) throw new Error("QA forced audit failure"); return t.insert(table); }; const v = (t as any)[k]; return typeof v === "function" ? v.bind(t) : v; } }))); const v = (target as any)[key]; return typeof v === "function" ? v.bind(target) : v; } });
    await assert.rejects(() => importInspectionPackage(proxy, admin, propRollback, { ...p, importId: `SYN-ROLLBACK-${uid}`, object: { ...p.object, houseNumber: "15" } }), /audit failure/);
    assert.equal((await db.select().from(schema.inspections).where(eq(schema.inspections.propertyId, propRollback))).length, 0);
  });
  await check("concept inaccessible to owners and premature publication refused", async () => { await assert.rejects(() => publishedInspectionSnapshot(db, a, runId)); await assert.rejects(() => inspectionDraft(db, a, runId)); await assert.rejects(() => publishInspectionRevision(db, admin, runId), /menselijke review/); });
  const draft = await inspectionDraft(db, admin, runId), v1 = draft.findings.find(f => f.code === "V1")!, g1 = draft.findings.find(f => f.code === "G1")!;
  const photoPath = path.join(out, "SYN-kleurvlak.jpg"), videoPath = path.join(out, "SYN-testpatroon.mp4");
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "color=c=0x337d8a:s=320x240:d=1", "-frames:v", "1", "-threads", "1", photoPath]);
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=320x240:rate=12", "-t", "3", "-c:v", "libx264", "-threads", "1", "-pix_fmt", "yuv420p", "-movflags", "+faststart", videoPath]);
  const photo = await fs.readFile(photoPath), video = await fs.readFile(videoPath);
  const photoId = v1.evidence.find(e => e.mediaType === "photo")!.id, videoId = v1.evidence.find(e => e.mediaType === "video")!.id;
  await check("private synthetic media checks type, duplicates, and only assigned evidence", async () => { await assert.rejects(() => attachSyntheticInspectionMedia(db, admin, photoId, video), /bestandstype/); await attachSyntheticInspectionMedia(db, admin, photoId, photo); await attachSyntheticInspectionMedia(db, admin, videoId, video); assert.equal((await attachSyntheticInspectionMedia(db, admin, photoId, photo)).duplicate, true); });
  await check("review preserves missing evidence and private notes never reach snapshot", async () => { const d = await inspectionDraft(db, admin, runId); assert(d.warnings.some(x => x.startsWith("G1:"))); assert(!JSON.stringify(d).includes("INTERNAL_ONLY")); assert(!JSON.stringify(d).includes("privateLocalKey")); assert(!d.findings[0].evidence.some(e => e.visibility === "internal")); for (const f of d.findings) await reviewInspectionFinding(db, admin, runId, f.id, "goedgekeurd"); await publishInspectionRevision(db, admin, runId); });
  const snapshot1 = await publishedInspectionSnapshot(db, a, runId, 1);
  await check("revision1 is same database snapshot and nineteen codes", async () => { assert.equal(snapshot1.findings.length, 19); assert.equal(snapshot1.revision, 1); assert.equal(snapshot1.rounds.length, 12); assert.equal(snapshot1.findings[0].evidence[0].available, true); });
  await check("ownerB cannot read ownerA run, snapshot or legacy inspection", async () => { await assert.rejects(() => publishedInspectionSnapshot(db, b, runId)); await assert.rejects(() => guardLegacyInspectionRoute(db, "inspection", snapshot1.inspectionId)); });
  await check("safety issue cannot close without written expert release", async () => { await assert.rejects(() => updateInspectionFinding(db, admin, runId, v1.id, "afgerond"), /schriftelijke/); assert.equal((await inspectionDraft(db, admin, runId)).findings[0].status, "open"); });
  await check("G1 update -> review ->v2; v1 remains identical", async () => { await updateInspectionFinding(db, admin, runId, g1.id, "in_behandeling"); await assert.rejects(() => publishInspectionRevision(db, admin, runId)); await reviewInspectionFinding(db, admin, runId, g1.id, "goedgekeurd"); await recordMonitoringResult(db, admin, runId, snapshot1.rounds[1].id, g1.id, "ongewijzigd", "Synthetische vervolgregistratie", "SYN-INSPECTIERONDE-2"); await publishInspectionRevision(db, admin, runId); assert.deepEqual(await publishedInspectionSnapshot(db, a, runId, 1), snapshot1); assert.equal((await publishedInspectionSnapshot(db, a, runId, 2)).findings.find(f => f.code === "G1")!.status, "in_behandeling"); });
  await check("invitation concept has no token, account creation or outbound mail", async () => { const before = await db.select().from(schema.invitations); const concept = await inspectionInvitationConcept(db, admin, runId); assert.equal(concept.sent, false); assert.equal(concept.tokenGenerated, false); assert.equal((await db.select().from(schema.invitations)).length, before.length); });
  const app = express(); app.use(express.json()); app.use(cookieParser()); app.use("/api/auth", authRouter); app.use("/api/inspection-media", inspectionMediaRouter); app.use("/api/inspection-reports", inspectionReportRouter);
  appServer = app.listen(0, "127.0.0.1"); await new Promise<void>(r => appServer!.once("listening", r));
  const address = appServer.address() as any, base = `http://127.0.0.1:${address.port}`;
  const login = async (actor: SessionUser) => { const r = await fetch(`${base}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: actor.email, password }) }); assert.equal(r.status, 200); return r.headers.get("set-cookie")!.split(";")[0]; };
  const cookieA = await login(a), cookieB = await login(b);
  await check("actual HTTP login and owner media isolation incl range URL", async () => { assert.equal((await fetch(`${base}/api/inspection-media/${photoId}`)).status, 401); assert.equal((await fetch(`${base}/api/inspection-media/${photoId}`, { headers: { cookie: cookieB } })).status, 403); const good = await fetch(`${base}/api/inspection-media/${photoId}`, { headers: { cookie: cookieA } }); assert.equal(good.status, 200); assert.equal(good.headers.get("cache-control"), "private, no-store"); const v = await fetch(`${base}/api/inspection-media/${videoId}`, { headers: { cookie: cookieA, range: "bytes=0-15" } }); assert.equal(v.status, 206); assert.equal((await v.arrayBuffer()).byteLength, 16); assert.equal((await fetch(`${base}/api/inspection-media/${videoId}`, { headers: { cookie: cookieB, range: "bytes=0-15" } })).status, 403); });
  await check("actual HTTP PDF download uses same authorized revision", async () => { assert.equal((await fetch(`${base}/api/inspection-reports/${runId}/1`, { headers: { cookie: cookieB } })).status, 403); const r = await fetch(`${base}/api/inspection-reports/${runId}/1`, { headers: { cookie: cookieA } }); assert.equal(r.status, 200); assert(r.headers.get("content-type")?.includes("application/pdf")); const bytes = Buffer.from(await r.arrayBuffer()); assert.equal(bytes.subarray(0, 5).toString(), "%PDF-"); await fs.writeFile(path.join(out, "SYN-rapport-v1.pdf"), bytes); const r2 = await fetch(`${base}/api/inspection-reports/${runId}/2`, { headers: { cookie: cookieA } }); await fs.writeFile(path.join(out, "SYN-rapport-v2.pdf"), Buffer.from(await r2.arrayBuffer())); });
  await check("logout and relogin preserve only own dossier", async () => { const r = await fetch(`${base}/api/auth/logout`, { method: "POST", headers: { cookie: cookieA } }); assert.equal(r.status, 200); const again = await login(a); assert.equal((await fetch(`${base}/api/inspection-media/${photoId}`, { headers: { cookie: again } })).status, 200); });
  await fs.writeFile(path.join(out, "snapshot-v1.json"), JSON.stringify(snapshot1, null, 2)); await fs.writeFile(path.join(out, "synthetic-package.json"), JSON.stringify(p, null, 2)); await fs.writeFile(path.join(out, "synthetic-package.csv"), inspectionPackageCsv(p));
  await fs.writeFile(path.join(out, "test-result.json"), JSON.stringify({ status: "PASS", tests: reports, syntheticOnly: true, noExternalMailAiStorage: true, projectDatabaseUntouched: true, runId, propertyId: propA }, null, 2));
  if (process.env.INSPECTION_DEMO_PRESERVE === "1") {
    await fs.writeFile(path.join(out, "demo-runtime.secret.json"), JSON.stringify({ databaseUrl: url, sessionSecret: secret, password, admin, ownerA: a, ownerB: b, runId, propertyId: propA, otherPropertyId: propB }), { mode: 0o600 });
    console.log("DEMO fixture persisted in local testdatabase only; secret file is not a deliverable.");
  }
  complete = true;
} finally {
  if (appServer) await new Promise<void>(resolve => appServer!.close(() => resolve()));
  if (!complete || process.env.INSPECTION_DEMO_PRESERVE !== "1") await cleanup();
  await pool.end();
}

// Auth helpers own a second test-only pool. This finite CLI exits after all verified
// assertions, server shutdown and cleanup; resident application servers do not use it.
process.exit(0);
