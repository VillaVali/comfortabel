import { createHash } from "node:crypto";
import { and, eq, asc, inArray } from "drizzle-orm";
import type { MySql2Database } from "drizzle-orm/mysql2";
import { TRPCError } from "@trpc/server";
import { properties, customers, inspections, inspectionItems, maintenanceIssues, inspectionImportRuns as runs, inspectionFindingDetails as details, inspectionEvidenceLinks as evidence, inspectionReportVersions as versions, inspectionMonitoringRounds as rounds, inspectionMonitoringResults as results } from "../drizzle/schema";
import { inspectionPackageSchema, inspectionReviewWarnings, proposedMonitoringDates, INSPECTION_SCHEMA_VERSION, type InspectionSnapshot, type ReportFinding } from "../shared/inspectionImport";
import { assertPropertyAccess } from "./lib/membership";
import { writeCriticalAudit } from "./lib/audit";
import type { SessionUser } from "./context";
type Db = MySql2Database<any>;
export const inspectionHash = (v: string) => createHash("sha256").update(v).digest("hex");
function canonical(v: any): string { if (v === null || typeof v !== "object") return JSON.stringify(v); if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`; return `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}`; }
export function assertLocalInspectionRuntime(): void {
  let url: URL;
  try { url = new URL(process.env.DATABASE_URL || ""); } catch { throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Nulmetingtest vereist lokale synthetische testdatabase." }); }
  if (process.env.NODE_ENV === "production" || process.env.COMFORTABEL_INSPECTION_TEST_MODE !== "synthetic" || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || !/^\/(vv7|comfortabel)_.*test[a-z0-9_]*$/i.test(url.pathname)) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Alleen lokale synthetische testdatabase; geen project- of productiehandeling." });
}
function assertEditor(actor: SessionUser) { if (!actor.isActive || !["admin", "manager", "comfortabel_employee"].includes(actor.role)) throw new TRPCError({ code: "FORBIDDEN" }); }
function addressKey(o: { street: string; houseNumber: string; addition?: string | null; postalCode: string; city: string }) { return [o.street, o.houseNumber, o.addition || "", o.postalCode.replace(/\s/g, ""), o.city].map(v => v.trim().toLocaleLowerCase("nl-NL")).join("|"); }
export async function getInspectionRun(db: Db, actor: SessionUser, runId: number) {
  assertLocalInspectionRuntime();
  const [run] = await db.select().from(runs).where(eq(runs.id, runId)).limit(1);
  if (!run) throw new TRPCError({ code: "NOT_FOUND" });
  await assertPropertyAccess(db, actor, run.propertyId);
  if (!run.synthetic) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Echte nulmetingen nog niet vrijgegeven." });
  return run;
}
export async function importInspectionPackage(db: Db, actor: SessionUser, propertyId: number, input: unknown) {
  assertLocalInspectionRuntime(); assertEditor(actor);
  const p = inspectionPackageSchema.parse(input);
  if (!p.synthetic || !/^SYN-/.test(p.importId) || !/^(Synthetisch|Test)/i.test(p.sourceLabel)) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Alleen herkenbare fictieve pakketten; echte bronimport blijft gesloten." });
  await assertPropertyAccess(db, actor, propertyId);
  const hash = inspectionHash(canonical(JSON.parse(JSON.stringify(p))));
  return db.transaction(async (tx: any) => {
    const [property] = await tx.select().from(properties).where(eq(properties.id, propertyId)).limit(1).for("update");
    if (!property || !/^(Test|Synthetisch)/i.test(property.street) || !/^(Test|Synthetisch)/i.test(property.city)) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Geen fictief doelobject." });
    if (addressKey(property) !== addressKey(p.object)) throw new TRPCError({ code: "CONFLICT", message: "Adresidentiteit inclusief toevoeging verschilt; niet automatisch koppelen." });
    const [prior] = await tx.select().from(runs).where(and(eq(runs.propertyId, propertyId), eq(runs.importId, p.importId))).limit(1);
    if (prior) {
      if (prior.payloadHash !== hash) throw new TRPCError({ code: "CONFLICT", message: "Import-ID bestaat met andere inhoud; bronversie en review vereist." });
      await writeCriticalAudit(tx, { actorUserId: actor.id, action: "inspection.import.duplicate", entityType: "inspectionImport", entityId: prior.id, newValue: { payloadHash: hash } });
      return { runId: prior.id, duplicate: true, mainCount: p.findings.filter(f => !f.parentCode).length, warnings: inspectionReviewWarnings(p) };
    }
    const [zero] = await tx.select({ id: inspections.id }).from(inspections).where(and(eq(inspections.propertyId, propertyId), eq(inspections.type, "nulmeting"))).limit(1);
    if (zero) throw new TRPCError({ code: "CONFLICT", message: "Nulmeting bestaat al. Gebruik update of vervolginspectie." });
    const [ins] = await tx.insert(inspections).values({ propertyId, performedBy: actor.id, inspectionDate: new Date(`${p.inspectionDate}T12:00:00Z`), type: "nulmeting", status: "concept", summary: p.context });
    const inspectionId = Number(ins.insertId);
    const [r] = await tx.insert(runs).values({ propertyId, inspectionId, importId: p.importId, payloadHash: hash, sourceLabel: p.sourceLabel, sourceVersion: p.sourceVersion, inspectorName: p.inspectorName, permissionReference: p.permissionReference, context: p.context, synthetic: true, createdBy: actor.id });
    const runId = Number(r.insertId);
    for (let i = 0; i < p.findings.length; i++) {
      const f = p.findings[i];
      const [it] = await tx.insert(inspectionItems).values({ inspectionId, category: f.component, subcategory: f.location, question: f.title, answer: f.priority === "urgent" ? "urgent" : "aandacht", notes: f.observation, sortOrder: i });
      const [is] = await tx.insert(maintenanceIssues).values({ propertyId, inspectionId, title: `${f.code}: ${f.title}`, description: f.advice, category: f.component, priority: f.priority, status: f.status, dueDate: f.targetDate ? new Date(`${f.targetDate}T12:00:00Z`) : null });
      const [d] = await tx.insert(details).values({ runId, itemId: Number(it.insertId), issueId: Number(is.insertId), code: f.code, parentCode: f.parentCode, suspectedCause: f.suspectedCause, risk: f.risk, advice: f.advice, responsibility: f.responsibility, budgetMin: f.budget?.min, budgetMax: f.budget?.max, priceStatus: f.budget?.priceStatus, inclVat: f.budget?.inclVat, safetyCritical: f.safetyCritical || ["V1", "V2"].includes(f.code), sourceStatus: f.sourceStatus, internalNote: f.internalNote });
      for (const e of f.evidence) await tx.insert(evidence).values({ findingId: Number(d.insertId), sourceId: e.sourceId, originalName: e.originalName, mediaType: e.mediaType, checksum: e.checksum, capturedAt: e.capturedAt ? new Date(e.capturedAt) : null, timecodeSeconds: e.timecodeSeconds, note: e.note, verification: e.verification, visibility: e.visibility });
    }
    const dates = proposedMonitoringDates(p.inspectionDate, p.monitoring.years);
    for (let i = 0; i < dates.length; i++) await tx.insert(rounds).values({ runId, roundNumber: i + 1, dueDate: new Date(`${dates[i]}T12:00:00Z`), status: i === 0 ? "uitgevoerd" : "voorstel" });
    await writeCriticalAudit(tx, { actorUserId: actor.id, action: "inspection.import.concept", entityType: "inspectionImport", entityId: runId, newValue: { importId: p.importId, payloadHash: hash, mainCount: p.findings.filter(f => !f.parentCode).length, synthetic: true } });
    return { runId, duplicate: false, mainCount: p.findings.filter(f => !f.parentCode).length, warnings: inspectionReviewWarnings(p) };
  });
}
export async function inspectionDraft(db: Db, actor: SessionUser, runId: number): Promise<InspectionSnapshot> { const run = await getInspectionRun(db, actor, runId); assertEditor(actor); return buildSnapshot(db, actor, run, run.latestRevision + 1); }
async function buildSnapshot(db: Db, actor: SessionUser, run: typeof runs.$inferSelect, revision: number): Promise<InspectionSnapshot> {
  const [property] = await db.select().from(properties).where(eq(properties.id, run.propertyId));
  const [inspection] = await db.select().from(inspections).where(eq(inspections.id, run.inspectionId));
  const [owner] = property.customerId ? await db.select().from(customers).where(eq(customers.id, property.customerId)) : [];
  const rows = await db.select({ detail: details, item: inspectionItems, issue: maintenanceIssues }).from(details).innerJoin(inspectionItems, eq(details.itemId, inspectionItems.id)).innerJoin(maintenanceIssues, eq(details.issueId, maintenanceIssues.id)).where(eq(details.runId, run.id)).orderBy(asc(inspectionItems.sortOrder));
  const allEvidence = rows.length ? await db.select().from(evidence).where(inArray(evidence.findingId, rows.map(r => r.detail.id))).orderBy(asc(evidence.id)) : [];
  const allRounds = await db.select().from(rounds).where(eq(rounds.runId, run.id)).orderBy(asc(rounds.roundNumber));
  const allResults = allRounds.length ? await db.select().from(results).where(inArray(results.roundId, allRounds.map(r => r.id))) : [];
  const findings: ReportFinding[] = rows.map(({ detail: d, item: it, issue: is }) => ({ id: d.id, code: d.code, parentCode: d.parentCode || undefined, component: it.category, location: it.subcategory || "Onbekend", title: it.question, observation: it.notes || "Onbekend", suspectedCause: d.suspectedCause, risk: d.risk, advice: d.advice, responsibility: d.responsibility, priority: is.priority, status: is.status, targetDate: is.dueDate?.toISOString().slice(0, 10), budget: d.budgetMin != null && d.budgetMax != null && d.priceStatus ? { min: d.budgetMin, max: d.budgetMax, priceStatus: d.priceStatus, inclVat: Boolean(d.inclVat) } : undefined, safetyCritical: d.safetyCritical, sourceStatus: d.sourceStatus, reviewStatus: d.reviewStatus, releaseReference: d.releaseReference || undefined, evidence: allEvidence.filter(e => e.findingId === d.id && e.visibility === "owner" && e.verification !== "afgewezen").map(e => ({ id: e.id, sourceId: e.sourceId, originalName: e.originalName, mediaType: e.mediaType, checksum: e.checksum || undefined, capturedAt: e.capturedAt?.toISOString(), timecodeSeconds: e.timecodeSeconds ?? undefined, note: e.note || "", verification: e.verification, visibility: e.visibility, available: !!e.privateLocalKey && e.verification === "gecontroleerd", accessPath: e.privateLocalKey && e.verification === "gecontroleerd" ? `/api/inspection-media/${e.id}` : undefined })) }));
  return { schemaVersion: INSPECTION_SCHEMA_VERSION, runId: run.id, inspectionId: run.inspectionId, propertyId: run.propertyId, revision, generatedAt: new Date().toISOString(), lastStatusAt: new Date(Math.max(run.updatedAt.getTime(), ...rows.map(r => r.detail.updatedAt.getTime()))).toISOString(), inspectionDate: inspection.inspectionDate.toISOString().slice(0, 10), sourceLabel: run.sourceLabel, sourceVersion: run.sourceVersion, synthetic: run.synthetic, approvedBy: actor.name, objectLabel: `${property.street} ${property.houseNumber}${property.addition ? `-${property.addition}` : ""}, ${property.postalCode} ${property.city}`, ownerLabel: owner ? `${owner.firstName} ${owner.lastName}` : "Onbekend", inspectorName: run.inspectorName, context: run.context || "", findings, rounds: allRounds.map(r => ({ id: r.id, dueDate: r.dueDate.toISOString().slice(0, 10), status: r.status, results: allResults.filter(z => z.roundId === r.id).map(z => ({ code: findings.find(f => f.id === z.findingId)?.code || "?", result: z.result, note: z.note || "", evidenceReference: z.evidenceReference })) })), warnings: findings.flatMap(f => [...(!f.evidence.length ? [`${f.code}: bewijs ontbreekt`] : []), ...(f.sourceStatus !== "inspectiewaarneming" ? [`${f.code}: ${f.sourceStatus}`] : []), ...f.evidence.filter(e => e.verification !== "gecontroleerd").map(e => `${f.code}: ${e.originalName} te verifiëren`)]) };
}
export async function reviewInspectionFinding(db: Db, actor: SessionUser, runId: number, findingId: number, reviewStatus: typeof details.$inferSelect.reviewStatus) {
  await getInspectionRun(db, actor, runId); assertEditor(actor);
  return db.transaction(async (tx: any) => {
    const [d] = await tx.select().from(details).where(and(eq(details.id, findingId), eq(details.runId, runId))).limit(1).for("update"); if (!d) throw new TRPCError({ code: "NOT_FOUND" });
    await tx.update(details).set({ reviewStatus, reviewedBy: actor.id, reviewedAt: new Date() }).where(eq(details.id, findingId));
    await writeCriticalAudit(tx, { actorUserId: actor.id, action: "inspection.finding.review", entityType: "inspectionFinding", entityId: findingId, previousValue: { reviewStatus: d.reviewStatus }, newValue: { reviewStatus } });
    return { success: true };
  });
}
export async function updateInspectionFinding(db: Db, actor: SessionUser, runId: number, findingId: number, status: typeof maintenanceIssues.$inferSelect.status, releaseEvidenceId?: number) {
  await getInspectionRun(db, actor, runId); assertEditor(actor);
  return db.transaction(async (tx: any) => {
    const [d] = await tx.select().from(details).where(and(eq(details.id, findingId), eq(details.runId, runId))).limit(1).for("update"); if (!d) throw new TRPCError({ code: "NOT_FOUND" });
    let reference = d.releaseReference;
    if (d.safetyCritical && ["uitgevoerd", "afgerond"].includes(status)) {
      const [ev] = releaseEvidenceId ? await tx.select().from(evidence).where(and(eq(evidence.id, releaseEvidenceId), eq(evidence.findingId, findingId), eq(evidence.mediaType, "document"), eq(evidence.verification, "gecontroleerd"))).limit(1) : [];
      if (!ev || !ev.privateLocalKey || !ev.checksum) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Veiligheidsissue blijft open zonder gecontroleerde schriftelijke deskundige vrijgave." }); reference = ev.sourceId;
    }
    await tx.update(maintenanceIssues).set({ status, completionEvidence: reference || null }).where(eq(maintenanceIssues.id, d.issueId));
    await tx.update(details).set({ reviewStatus: "te_verifieren", reviewedAt: null, reviewedBy: null, releaseReference: reference || null, updatedAt: new Date() }).where(eq(details.id, findingId));
    await writeCriticalAudit(tx, { actorUserId: actor.id, action: "inspection.finding.status", entityType: "inspectionFinding", entityId: findingId, newValue: { status, releaseEvidenceId: releaseEvidenceId || null } }); return { success: true, requiresReview: true };
  });
}
export async function publishInspectionRevision(db: Db, actor: SessionUser, runId: number) {
  await getInspectionRun(db, actor, runId); if (actor.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
  return db.transaction(async (tx: any) => {
    const [run] = await tx.select().from(runs).where(eq(runs.id, runId)).limit(1).for("update");
    const pending = await tx.select({ review: details.reviewStatus }).from(details).where(eq(details.runId, runId));
    if (!pending.length || pending.some((d: any) => d.review !== "goedgekeurd")) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Alle bevindingen vereisen menselijke review; onzeker bewijs blijft zichtbaar." });
    const snapshot = await buildSnapshot(tx, actor, run, run.latestRevision + 1), snapshotJson = JSON.stringify(snapshot), snapshotHash = inspectionHash(snapshotJson);
    await tx.insert(versions).values({ runId, revision: snapshot.revision, snapshotJson, snapshotHash, approvedBy: actor.id });
    await tx.update(runs).set({ status: "published", latestRevision: snapshot.revision }).where(eq(runs.id, runId));
    await tx.update(inspections).set({ status: "afgerond" }).where(eq(inspections.id, run.inspectionId));
    await writeCriticalAudit(tx, { actorUserId: actor.id, action: "inspection.revision.publish.synthetic", entityType: "inspectionImport", entityId: runId, newValue: { revision: snapshot.revision, snapshotHash, synthetic: true } }); return { revision: snapshot.revision, snapshotHash };
  });
}
export async function publishedInspectionSnapshot(db: Db, actor: SessionUser, runId: number, revision?: number): Promise<InspectionSnapshot> {
  const run = await getInspectionRun(db, actor, runId);
  const [version] = await db.select().from(versions).where(and(eq(versions.runId, runId), eq(versions.revision, revision ?? run.latestRevision))).limit(1);
  if (!version || inspectionHash(version.snapshotJson) !== version.snapshotHash) throw new TRPCError({ code: "NOT_FOUND", message: "Geen vrijgegeven, integere rapportversie." });
  await writeCriticalAudit(db, { actorUserId: actor.id, action: "inspection.revision.read", entityType: "inspectionImport", entityId: runId, newValue: { revision: version.revision } }); return JSON.parse(version.snapshotJson);
}
export async function recordMonitoringResult(db: Db, actor: SessionUser, runId: number, roundId: number, findingId: number, result: typeof results.$inferSelect.result, note: string, evidenceReference: string) {
  await getInspectionRun(db, actor, runId); assertEditor(actor);
  return db.transaction(async (tx: any) => {
    const [r] = await tx.select().from(rounds).where(and(eq(rounds.id, roundId), eq(rounds.runId, runId))).limit(1);
    const [f] = await tx.select().from(details).where(and(eq(details.id, findingId), eq(details.runId, runId))).limit(1);
    if (!r || !f) throw new TRPCError({ code: "NOT_FOUND" });
    await tx.insert(results).values({ roundId, findingId, result, note, evidenceReference, recordedBy: actor.id });
    await tx.update(rounds).set({ status: "uitgevoerd" }).where(eq(rounds.id, roundId));
    await writeCriticalAudit(tx, { actorUserId: actor.id, action: "inspection.monitoring.record", entityType: "inspectionFinding", entityId: findingId, newValue: { roundId, result, evidenceReference } }); return { success: true };
  });
}
export async function inspectionInvitationConcept(db: Db, actor: SessionUser, runId: number) { const run = await getInspectionRun(db, actor, runId); if (actor.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" }); return { subject: "Uw nulmeting staat klaar in MijnComfortabel", body: "Na afzonderlijke vrijgave ontvangt u een tijdgebonden uitnodiging voor uitsluitend uw eigen woning. Stel zelf uw wachtwoord in; wij mailen nooit wachtwoorden.", dossierPath: `/mijn/woning/${run.propertyId}/inspecties/${runId}`, sent: false, tokenGenerated: false, activationReleased: false }; }
export async function guardLegacyInspectionRoute(db: Db, kind: "inspection" | "item" | "issue", id: number) {
  if (process.env.COMFORTABEL_INSPECTION_TEST_MODE !== "synthetic") return;
  assertLocalInspectionRuntime();
  const row = kind === "inspection" ? await db.select({ id: runs.id }).from(runs).where(eq(runs.inspectionId, id)).limit(1) : await db.select({ id: details.id }).from(details).where(eq(kind === "item" ? details.itemId : details.issueId, id)).limit(1);
  if (row.length) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Gebruik de gereviewde nulmetingworkflow; geen oude route als omweg." });
}
export async function filterLegacyInspectionRows<T extends { id: number }>(db: Db, kind: "inspection" | "issue", rows: T[]): Promise<T[]> {
  if (process.env.COMFORTABEL_INSPECTION_TEST_MODE !== "synthetic" || !rows.length) return rows;
  assertLocalInspectionRuntime();
  const hidden = kind === "inspection" ? await db.select({ id: runs.inspectionId }).from(runs).where(inArray(runs.inspectionId, rows.map(r => r.id))) : await db.select({ id: details.issueId }).from(details).where(inArray(details.issueId, rows.map(r => r.id)));
  return rows.filter(r => !hidden.some(h => h.id === r.id));
}
