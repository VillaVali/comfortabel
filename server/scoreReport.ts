import { createHash } from "node:crypto";
import { and, asc, eq, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { CREDIT_PRICES } from "../shared/credits";
import { PLAN_FEATURES, type SubscriptionTier } from "../shared/const";
import { properties, inspections, inspectionItems, creditAccounts, creditTransactions } from "../drizzle/schema";
import { assertPropertyAccess } from "./lib/membership";
import { canUseValidatedFeatures, type AccountRole } from "./lib/passport";
import { writeCriticalAudit } from "./lib/audit";
import { guardLegacyInspectionRoute } from "./inspectionWorkflow";
import { getDb } from "./db";
import { renderScoreReportPdf } from "./scoreReportPdf";
import { ensureCreditAccount } from "./credits";

export const REPORT_CREDIT_ACTION = "inspection_report_download" as const;
export const REPORT_CREDIT_PRICE = CREDIT_PRICES.inspection_report_download;
export type ScoreReportItem = {
  id: number; inspectionId: number; category: string; subcategory: string | null;
  question: string; answer: string | null; notes: string | null; sortOrder: number | null;
};
export type ScoreReportSnapshot = {
  propertyId: number; inspectionId: number; inspectionDate: string; updatedAt: string;
  summary?: string | null; grade?: string | null;
  sourceTitle: string; scores: { installaties: number | null; bouwkundig: number | null; veiligheid: number | null; vochtventilatie: number | null; energie: number | null; total: number | null };
  items: ScoreReportItem[];
};
export type ScoreReportDeps = { db?: any; render?: (snapshot: ScoreReportSnapshot) => Promise<Buffer>; ensureAccount?: (userId: number, tier: SubscriptionTier) => Promise<void> };

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  return `{${Object.keys(value as Record<string, unknown>).sort().map(k => `${JSON.stringify(k)}:${canonicalJson((value as Record<string, unknown>)[k])}`).join(",")}}`;
}
export function scoreReportHash(snapshot: ScoreReportSnapshot): string { return createHash("sha256").update(canonicalJson(snapshot)).digest("hex"); }
function trpc(code: any, message: string): never { throw new TRPCError({ code, message }); }
function tierOf(property: any): SubscriptionTier { return (property.subscriptionType || "free") as SubscriptionTier; }
function checkFeatures(user: any, property: any, feature: "comfortabelScore" | "jaarlijksRapport") {
  if (!canUseValidatedFeatures({ accountRole: user.role as AccountRole, propertyStatus: property.status })) trpc("PRECONDITION_FAILED", "Deze score is pas beschikbaar na woningvalidatie.");
  const tier = tierOf(property);
  if (!PLAN_FEATURES[tier]?.[feature]) trpc("FORBIDDEN", "Deze functie is niet beschikbaar in uw abonnement.");
}

export async function loadScoreReportSnapshot(db: any, user: any, propertyId: number, inspectionId: number): Promise<{ snapshot: ScoreReportSnapshot; property: any }> {
  await assertPropertyAccess(db, { id: user.id, role: user.role as AccountRole }, propertyId);
  await guardLegacyInspectionRoute(db, "inspection", inspectionId);
  const [property] = await db.select().from(properties).where(eq(properties.id, propertyId)).limit(1);
  const [inspection] = await db.select().from(inspections).where(and(eq(inspections.id, inspectionId), eq(inspections.propertyId, propertyId))).limit(1);
  if (!property || !inspection) trpc("NOT_FOUND", "Inspectie niet gevonden.");
  if (inspection.status !== "afgerond") trpc("PRECONDITION_FAILED", "Alleen afgeronde inspecties kunnen worden gerapporteerd.");
  const rows = await db.select({ id: inspectionItems.id, inspectionId: inspectionItems.inspectionId, category: inspectionItems.category, subcategory: inspectionItems.subcategory, question: inspectionItems.question, answer: inspectionItems.answer, notes: inspectionItems.notes, sortOrder: inspectionItems.sortOrder }).from(inspectionItems).where(eq(inspectionItems.inspectionId, inspectionId)).orderBy(asc(inspectionItems.sortOrder), asc(inspectionItems.id));
  const snapshot: ScoreReportSnapshot = {
    propertyId, inspectionId, inspectionDate: inspection.inspectionDate.toISOString(), updatedAt: inspection.updatedAt.toISOString(),
    summary: inspection.summary ?? null, grade: inspection.woningGrade ?? null,
    sourceTitle: `Inspectierapport ${property.street} ${property.houseNumber}${property.addition ? `-${property.addition}` : ""}`,
    scores: { installaties: inspection.scoreInstallaties, bouwkundig: inspection.scoreBouwkundig, veiligheid: inspection.scoreVeiligheid, vochtventilatie: inspection.scoreVochtVentilatie, energie: inspection.scoreEnergie, total: inspection.totalScore },
    items: rows.map((row: any) => ({ ...row, id: Number(row.id), inspectionId: Number(row.inspectionId) })),
  };
  return { snapshot, property };
}

export async function quoteScoreReport(db: any, user: any, propertyId: number, inspectionId: number) {
  const { snapshot, property } = await loadScoreReportSnapshot(db, user, propertyId, inspectionId);
  checkFeatures(user, property, "comfortabelScore");
  return { propertyId, inspectionId, inspectionDate: snapshot.inspectionDate, sourceHash: scoreReportHash(snapshot), price: REPORT_CREDIT_PRICE, sourceTitle: snapshot.sourceTitle };
}

export async function downloadScoreReport(db: any, user: any, input: { propertyId: number; inspectionId: number; sourceHash: string; requestId: string; confirmedCredits: 4 }, deps: ScoreReportDeps = {}) {
  const { snapshot, property } = await loadScoreReportSnapshot(db, user, input.propertyId, input.inspectionId);
  checkFeatures(user, property, "comfortabelScore");
  const actualHash = scoreReportHash(snapshot);
  if (actualHash !== input.sourceHash) trpc("CONFLICT", "De inspectie is gewijzigd. Controleer de nieuwe rapportversie en bevestig opnieuw.");
  if (input.confirmedCredits !== REPORT_CREDIT_PRICE) trpc("BAD_REQUEST", "Bevestig exact 4 credits.");
  const render = deps.render ?? ((s: ScoreReportSnapshot) => renderScoreReportPdf(s));
  const pdf = await render(snapshot);
  if (!Buffer.isBuffer(pdf) || pdf.subarray(0, 5).toString() !== "%PDF-" || !pdf.includes(Buffer.from("%%EOF"))) trpc("INTERNAL_SERVER_ERROR", "Rapport kon niet worden opgebouwd.");
  const referenceKey = `report-download:${createHash("sha256").update(`${user.id}:${input.propertyId}:${input.inspectionId}:${actualHash}:${input.requestId}`).digest("hex")}`;
  const ensure = deps.ensureAccount ?? (async (userId: number, tier: SubscriptionTier) => { await ensureCreditAccount(userId, tier); });
  const [existingAccount] = await db.select({ subscriptionType: creditAccounts.subscriptionType }).from(creditAccounts).where(eq(creditAccounts.userId, user.id)).limit(1);
  await ensure(user.id, existingAccount?.subscriptionType ?? tierOf(property));
  const result = await db.transaction(async (tx: any) => {
    const [account] = await tx.select().from(creditAccounts).where(eq(creditAccounts.userId, user.id)).limit(1).for("update");
    if (!account) trpc("PRECONDITION_FAILED", "Creditaccount ontbreekt.");
    const [prior] = await tx.select().from(creditTransactions).where(eq(creditTransactions.referenceKey, referenceKey)).limit(1);
    if (prior) return { charged: 0, idempotent: true };
    if (account.availableCredits < REPORT_CREDIT_PRICE) trpc("PRECONDITION_FAILED", "Onvoldoende credits.");
    await tx.update(creditAccounts).set({ availableCredits: sql`${creditAccounts.availableCredits} - ${REPORT_CREDIT_PRICE}` }).where(eq(creditAccounts.id, account.id));
    await tx.insert(creditTransactions).values({ accountId: account.id, userId: user.id, type: "commit", amount: REPORT_CREDIT_PRICE, actionType: REPORT_CREDIT_ACTION, referenceKey, note: "Volledig inspectierapport gedownload" });
    await writeCriticalAudit(tx, { actorUserId: user.id, action: "inspection.score_report.download", entityType: "inspection", entityId: input.inspectionId, newValue: { propertyId: input.propertyId, inspectionId: input.inspectionId, sourceHash: actualHash, requestId: input.requestId, credits: REPORT_CREDIT_PRICE } });
    return { charged: REPORT_CREDIT_PRICE, idempotent: false };
  });
  return { base64: pdf.toString("base64"), filename: `inspectierapport-${input.propertyId}-${input.inspectionId}.pdf`, mimeType: "application/pdf" as const, creditsCharged: result.charged, idempotent: result.idempotent, sourceHash: actualHash, propertyId: input.propertyId, inspectionId: input.inspectionId };
}

export async function scoreReportDb() { const db = await getDb(); if (!db) trpc("INTERNAL_SERVER_ERROR", "Database niet beschikbaar."); return db; }
