import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { z } from "zod";
import { eq, desc } from "drizzle-orm";
import type { TrpcContext } from "./context";
import { getDb } from "./db";
import { inspectionImportRuns, inspectionReportVersions } from "../drizzle/schema";
import { assertPropertyAccess } from "./lib/membership";
import { REVIEW_STATES, FINDING_STATES, MONITORING_RESULTS } from "../shared/inspectionImport";
import { assertLocalInspectionRuntime, importInspectionPackage, inspectionDraft, reviewInspectionFinding, updateInspectionFinding, publishInspectionRevision, publishedInspectionSnapshot, recordMonitoringResult, inspectionInvitationConcept, getInspectionRun } from "./inspectionWorkflow";

const t = initTRPC.context<TrpcContext>().create({ transformer: superjson });
const protectedProcedure = t.procedure.use(({ ctx, next }) => {
  if (!ctx.user?.isActive) throw new TRPCError({ code: "UNAUTHORIZED" });
  assertLocalInspectionRuntime();
  return next({ ctx: { ...ctx, user: ctx.user } });
});
const editor = protectedProcedure.use(({ ctx, next }) => {
  if (!["admin", "manager", "comfortabel_employee"].includes(ctx.user.role)) throw new TRPCError({ code: "FORBIDDEN" });
  return next({ ctx });
});
const id = z.number().int().positive();
async function database() { const db = await getDb(); if (!db) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Testdatabase niet beschikbaar" }); return db; }
export const inspectionWorkflowRouter = t.router({
  status: t.procedure.query(() => { try { assertLocalInspectionRuntime(); return { syntheticOnly: true, available: true }; } catch { return { syntheticOnly: true, available: false }; } }),
  list: protectedProcedure.input(z.object({ propertyId: id })).query(async ({ ctx, input }) => {
    const db = await database(); await assertPropertyAccess(db, ctx.user, input.propertyId);
    const rows = await db.select({ id: inspectionImportRuns.id, inspectionId: inspectionImportRuns.inspectionId, status: inspectionImportRuns.status, revision: inspectionImportRuns.latestRevision, sourceLabel: inspectionImportRuns.sourceLabel }).from(inspectionImportRuns).where(eq(inspectionImportRuns.propertyId, input.propertyId)).orderBy(desc(inspectionImportRuns.id));
    return ctx.user.role === "user" ? rows.filter(r => r.status === "published") : rows;
  }),
  importPackage: editor.input(z.object({ propertyId: id, package: z.unknown() })).mutation(async ({ ctx, input }) => importInspectionPackage(await database(), ctx.user, input.propertyId, input.package)),
  draft: editor.input(z.object({ runId: id })).query(async ({ ctx, input }) => inspectionDraft(await database(), ctx.user, input.runId)),
  snapshot: protectedProcedure.input(z.object({ runId: id, revision: id.optional() })).query(async ({ ctx, input }) => publishedInspectionSnapshot(await database(), ctx.user, input.runId, input.revision)),
  review: editor.input(z.object({ runId: id, findingId: id, reviewStatus: z.enum(REVIEW_STATES) })).mutation(async ({ ctx, input }) => reviewInspectionFinding(await database(), ctx.user, input.runId, input.findingId, input.reviewStatus)),
  updateStatus: editor.input(z.object({ runId: id, findingId: id, status: z.enum(FINDING_STATES), releaseEvidenceId: id.optional() })).mutation(async ({ ctx, input }) => updateInspectionFinding(await database(), ctx.user, input.runId, input.findingId, input.status, input.releaseEvidenceId)),
  publish: editor.input(z.object({ runId: id })).mutation(async ({ ctx, input }) => publishInspectionRevision(await database(), ctx.user, input.runId)),
  revisions: protectedProcedure.input(z.object({ runId: id })).query(async ({ ctx, input }) => { const db = await database(); await getInspectionRun(db, ctx.user, input.runId); return db.select({ revision: inspectionReportVersions.revision, hash: inspectionReportVersions.snapshotHash, createdAt: inspectionReportVersions.createdAt }).from(inspectionReportVersions).where(eq(inspectionReportVersions.runId, input.runId)).orderBy(desc(inspectionReportVersions.revision)); }),
  monitoring: editor.input(z.object({ runId: id, roundId: id, findingId: id, result: z.enum(MONITORING_RESULTS), note: z.string().max(5000), evidenceReference: z.string().min(1).max(255) })).mutation(async ({ ctx, input }) => recordMonitoringResult(await database(), ctx.user, input.runId, input.roundId, input.findingId, input.result, input.note, input.evidenceReference)),
  invitationConcept: editor.input(z.object({ runId: id })).query(async ({ ctx, input }) => inspectionInvitationConcept(await database(), ctx.user, input.runId)),
});
