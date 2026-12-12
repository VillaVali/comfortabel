import { Router, type Response } from "express";
import { randomUUID } from "node:crypto";
import { promises as fs, createReadStream } from "node:fs";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import type { MySql2Database } from "drizzle-orm/mysql2";
import { inspectionEvidenceLinks as evidence, inspectionFindingDetails as details, inspectionImportRuns as runs } from "../drizzle/schema";
import { getDb } from "./db";
import { resolveActiveSessionUser, COOKIE_NAME, type SessionUser } from "./context";
import { assertLocalInspectionRuntime, getInspectionRun, inspectionHash, publishedInspectionSnapshot } from "./inspectionWorkflow";
import { writeCriticalAudit } from "./lib/audit";
import { renderInspectionReportPdf } from "./inspectionReportPdf";

const ROOT = "/home/ubuntu/.vv7-inspection-media";
const safeKey = /^[a-f0-9-]{36}\.(jpg|mp4|pdf)$/;
export async function resolveInspectionEvidence(db: MySql2Database<any>, actor: SessionUser, evidenceId: number) {
  assertLocalInspectionRuntime();
  const [row] = await db.select({ evidence, finding: details, run: runs }).from(evidence).innerJoin(details, eq(evidence.findingId, details.id)).innerJoin(runs, eq(details.runId, runs.id)).where(eq(evidence.id, evidenceId)).limit(1);
  if (!row) throw new TRPCError({ code: "NOT_FOUND" });
  await getInspectionRun(db, actor, row.run.id);
  if (actor.role === "user" && (row.run.status !== "published" || row.evidence.visibility !== "owner" || row.evidence.verification !== "gecontroleerd")) throw new TRPCError({ code: "NOT_FOUND" });
  if (actor.role === "user") {
    const snapshot = await publishedInspectionSnapshot(db, actor, row.run.id);
    if (!snapshot.findings.some(f => f.evidence.some(e => e.id === evidenceId && e.available))) throw new TRPCError({ code: "NOT_FOUND" });
  }
  return row;
}
/** Test bytes only; never an external storage call, never a public filesystem URL. */
export async function attachSyntheticInspectionMedia(db: MySql2Database<any>, actor: SessionUser, evidenceId: number, bytes: Buffer) {
  assertLocalInspectionRuntime();
  if (!["admin", "manager", "comfortabel_employee"].includes(actor.role)) throw new TRPCError({ code: "FORBIDDEN" });
  const row = await resolveInspectionEvidence(db, actor, evidenceId);
  if (!/^SYN-/.test(row.evidence.sourceId) || bytes.length > 20 * 1024 * 1024) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Alleen lokale synthetische testmedia tot 20 MB" });
  const type = bytes.subarray(0, 3).toString("hex") === "ffd8ff" ? "jpg" : bytes.subarray(4, 8).toString() === "ftyp" ? "mp4" : bytes.subarray(0, 5).toString() === "%PDF-" ? "pdf" : null;
  if (!type || (row.evidence.mediaType === "photo" ? type !== "jpg" : row.evidence.mediaType === "video" ? type !== "mp4" : type !== "pdf")) throw new TRPCError({ code: "BAD_REQUEST", message: "Werkelijk bestandstype verschilt van bewijsmanifest" });
  const checksum = inspectionHash(bytes.toString("base64"));
  // Byte SHA-256, not a filename or provider MD5. The import checksum must match bytes.
  const { createHash } = await import("node:crypto");
  const byteHash = createHash("sha256").update(bytes).digest("hex");
  if (row.evidence.checksum && row.evidence.checksum !== byteHash) throw new TRPCError({ code: "CONFLICT", message: "SHA-256 wijkt af; bron niet overschrijven" });
  if (row.evidence.privateLocalKey) return { duplicate: true, evidenceId };
  const key = `${randomUUID()}.${type}`;
  await fs.mkdir(ROOT, { recursive: true, mode: 0o700 });
  await fs.writeFile(path.join(ROOT, key), bytes, { flag: "wx", mode: 0o600 });
  try {
    await db.transaction(async (tx: any) => {
      const [locked] = await tx.select().from(evidence).where(eq(evidence.id, evidenceId)).limit(1).for("update");
      if (locked.privateLocalKey) throw new TRPCError({ code: "CONFLICT", message: "Bewijs tegelijk gekoppeld; herhaal veilig" });
      await tx.update(evidence).set({ privateLocalKey: key, checksum: byteHash }).where(eq(evidence.id, evidenceId));
      await tx.update(details).set({ reviewStatus: "te_verifieren", reviewedAt: null, reviewedBy: null }).where(eq(details.id, row.finding.id));
      await writeCriticalAudit(tx, { actorUserId: actor.id, action: "inspection.evidence.attach.synthetic", entityType: "inspectionEvidence", entityId: evidenceId, newValue: { checksum: byteHash, synthetic: true } });
    });
  } catch (error) { await fs.unlink(path.join(ROOT, key)).catch(() => {}); throw error; }
  return { duplicate: false, evidenceId };
}
export async function readPrivateInspectionPhoto(db: MySql2Database<any>, actor: SessionUser, evidenceId: number) {
  const row = await resolveInspectionEvidence(db, actor, evidenceId);
  if (row.evidence.mediaType !== "photo" || !row.evidence.privateLocalKey || !safeKey.test(row.evidence.privateLocalKey) || row.evidence.verification !== "gecontroleerd") return null;
  return fs.readFile(path.join(ROOT, row.evidence.privateLocalKey));
}
function reportError(res: Response, error: unknown) {
  if (error instanceof TRPCError) { res.status(error.code === "UNAUTHORIZED" ? 401 : error.code === "FORBIDDEN" ? 403 : error.code === "PRECONDITION_FAILED" ? 503 : 404).json({ error: error.message }); return; }
  res.status(404).json({ error: "Privébestand niet beschikbaar" });
}
export const inspectionMediaRouter = Router();
inspectionMediaRouter.get("/:id", async (req, res) => {
  try {
    const actor = await resolveActiveSessionUser(req.cookies?.[COOKIE_NAME]);
    if (!actor) throw new TRPCError({ code: "UNAUTHORIZED" });
    const id = Number(req.params.id); if (!Number.isSafeInteger(id) || id <= 0) throw new TRPCError({ code: "NOT_FOUND" });
    const db = await getDb(); if (!db) throw new TRPCError({ code: "PRECONDITION_FAILED" });
    const row = await resolveInspectionEvidence(db, actor, id), key = row.evidence.privateLocalKey;
    if (!key || !safeKey.test(key)) throw new TRPCError({ code: "NOT_FOUND" });
    const filename = path.join(ROOT, key), stat = await fs.stat(filename);
    await writeCriticalAudit(db, { actorUserId: actor.id, action: "inspection.evidence.read", entityType: "inspectionEvidence", entityId: id });
    res.set({ "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Type": key.endsWith("jpg") ? "image/jpeg" : key.endsWith("mp4") ? "video/mp4" : "application/pdf", "Accept-Ranges": "bytes", "Cross-Origin-Resource-Policy": "same-origin" });
    let start = 0, end = stat.size - 1;
    if (req.headers.range) {
      const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range);
      if (!m) { res.status(416).set("Content-Range", `bytes */${stat.size}`).end(); return; }
      start = Number(m[1]); end = m[2] ? Math.min(Number(m[2]), end) : end;
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= stat.size) { res.status(416).set("Content-Range", `bytes */${stat.size}`).end(); return; }
      res.status(206).set("Content-Range", `bytes ${start}-${end}/${stat.size}`);
    }
    res.set("Content-Length", String(end - start + 1));
    const stream = createReadStream(filename, { start, end }); stream.on("error", () => res.destroy()); stream.pipe(res);
  } catch (error) { reportError(res, error); }
});
export const inspectionReportRouter = Router();
inspectionReportRouter.get("/:runId/:revision", async (req, res) => {
  try {
    const actor = await resolveActiveSessionUser(req.cookies?.[COOKIE_NAME]); if (!actor) throw new TRPCError({ code: "UNAUTHORIZED" });
    const runId = Number(req.params.runId), revision = Number(req.params.revision);
    if (![runId, revision].every(x => Number.isSafeInteger(x) && x > 0)) throw new TRPCError({ code: "NOT_FOUND" });
    const db = await getDb(); if (!db) throw new TRPCError({ code: "PRECONDITION_FAILED" });
    const snapshot = await publishedInspectionSnapshot(db, actor, runId, revision);
    const origin = process.env.COMFORTABEL_INSPECTION_PORTAL_ORIGIN || "http://127.0.0.1:3100";
    const cacheId = inspectionHash(JSON.stringify(snapshot) + origin);
    const dir = path.join(ROOT, "reports"), filename = path.join(dir, `${cacheId}.pdf`);
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    let bytes: Buffer;
    try { bytes = await fs.readFile(filename); } catch {
      bytes = await renderInspectionReportPdf(snapshot, origin, id => readPrivateInspectionPhoto(db, actor, id));
      // Immutable cache; no old PDF overwritten by later status changes.
      await fs.writeFile(filename, bytes, { mode: 0o600, flag: "wx" }).catch(async e => { if (e.code !== "EEXIST") throw e; bytes = await fs.readFile(filename); });
    }
    res.set({ "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="Comfortabel-nulmeting-${runId}-v${revision}.pdf"`, "Cache-Control": "private, no-store" }).send(bytes);
  } catch (error) { reportError(res, error); }
});
