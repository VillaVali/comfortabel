import { z } from "zod";

export const INSPECTION_SCHEMA_VERSION = "comfortabel-inspection-v1" as const;
export const FINDING_STATES = ["open", "in_behandeling", "gepland", "uitgevoerd", "afgerond"] as const;
export const REVIEW_STATES = ["te_verifieren", "goedgekeurd", "meer_bewijs", "afgewezen"] as const;
export const MONITORING_RESULTS = ["ongewijzigd", "verbeterd", "verslechterd", "niet_gecontroleerd"] as const;
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v, "Ongeldige kalenderdatum");
const text = z.string().trim().min(1).max(5000);
const code = z.string().regex(/^[A-Z][A-Z0-9]{0,12}[0-9](?:[a-z])?$/);
export const inspectionEvidenceSchema = z.object({
  sourceId: z.string().trim().min(1).max(160),
  originalName: z.string().trim().min(1).max(255).refine(v => !/[\\/\x00]/.test(v), "Geen pad als bestandsnaam"),
  mediaType: z.enum(["photo", "video", "document"]),
  checksum: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  capturedAt: z.string().datetime({ offset: true }).optional(),
  timecodeSeconds: z.number().finite().min(0).max(86400).optional(),
  note: z.string().max(2000).default(""),
  verification: z.enum(["te_verifieren", "gecontroleerd", "afgewezen"]).default("te_verifieren"),
  visibility: z.enum(["owner", "internal"]).default("owner"),
}).strict();
export const inspectionFindingSchema = z.object({
  code, parentCode: code.optional(),
  component: z.string().trim().min(1).max(100), location: z.string().trim().min(1).max(100),
  title: z.string().trim().min(1).max(300), observation: text,
  suspectedCause: z.string().max(5000).default("Onbekend; te verifiëren"),
  risk: z.string().max(5000).default("Te verifiëren"),
  priority: z.enum(["laag", "normaal", "hoog", "urgent"]).default("normaal"),
  status: z.enum(FINDING_STATES).default("open"),
  advice: text, responsibility: z.enum(["eigenaar", "vve", "specialist", "te_verifieren"]).default("te_verifieren"),
  targetDate: date.optional(),
  budget: z.object({ min: z.number().finite().min(0).max(10000000), max: z.number().finite().min(0).max(10000000), priceStatus: z.enum(["indicatief", "te_verifieren"]), inclVat: z.boolean() }).refine(v => v.max >= v.min, "Budgetmaximum lager dan minimum").optional(),
  safetyCritical: z.boolean().default(false),
  sourceStatus: z.enum(["inspectiewaarneming", "volgens_aanvullend_advies", "te_verifieren"]).default("te_verifieren"),
  internalNote: z.string().max(5000).default(""),
  evidence: z.array(inspectionEvidenceSchema).max(100).default([]),
}).strict();
export const inspectionPackageSchema = z.object({
  schemaVersion: z.literal(INSPECTION_SCHEMA_VERSION),
  importId: z.string().regex(/^[a-zA-Z0-9_-]{3,100}$/), synthetic: z.boolean(),
  sourceLabel: z.string().trim().min(1).max(200), sourceVersion: z.string().min(1).max(80),
  object: z.object({ street: z.string().min(1).max(200), houseNumber: z.string().min(1).max(20), addition: z.string().max(20).default(""), postalCode: z.string().regex(/^\d{4}\s?[A-Z]{2}$/), city: z.string().min(1).max(100) }).strict(),
  inspectionDate: date, inspectorName: z.string().min(1).max(200),
  permissionReference: z.string().min(1).max(200),
  context: z.string().max(5000).default(""),
  monitoring: z.object({ years: z.number().int().min(1).max(10), roundsPerYear: z.literal(4) }).default({ years: 3, roundsPerYear: 4 }),
  expectedMainCodes: z.array(code).max(2000).optional(),
  findings: z.array(inspectionFindingSchema).min(1).max(2000),
}).strict().superRefine((p, ctx) => {
  const codes = p.findings.map(f => f.code);
  if (new Set(codes).size !== codes.length) ctx.addIssue({ code: "custom", message: "Dubbele bevindingcode" });
  for (const f of p.findings) {
    if (f.parentCode && (!codes.includes(f.parentCode) || f.parentCode === f.code)) ctx.addIssue({ code: "custom", message: `Ongeldige hoofdbevinding voor ${f.code}` });
    if (f.parentCode && p.findings.find(p => p.code === f.parentCode)?.parentCode) ctx.addIssue({ code: "custom", message: "Deelacties mogen niet worden genest" });
    if ((f.safetyCritical || ["V1", "V2"].includes(f.code)) && ["uitgevoerd", "afgerond"].includes(f.status)) ctx.addIssue({ code: "custom", message: `${f.code}: import mag veiligheidsissue niet sluiten` });
    if (new Set(f.evidence.map(e => `${e.sourceId}:${e.timecodeSeconds ?? ""}`)).size !== f.evidence.length) ctx.addIssue({ code: "custom", message: `${f.code}: dubbel bewijs` });
    for (const e of f.evidence) if (e.timecodeSeconds !== undefined && e.mediaType !== "video") ctx.addIssue({ code: "custom", message: `${f.code}: tijdcode vereist video` });
  }
  if (p.expectedMainCodes) {
    const main = p.findings.filter(f => !f.parentCode).map(f => f.code).sort();
    if (JSON.stringify(main) !== JSON.stringify(Array.from(new Set(p.expectedMainCodes)).sort()) || new Set(p.expectedMainCodes).size !== p.expectedMainCodes.length) ctx.addIssue({ code: "custom", message: "Hoofdbevindingen komen niet overeen met bronmanifest" });
  }
});
export type InspectionPackage = z.infer<typeof inspectionPackageSchema>;
export type InspectionFinding = z.infer<typeof inspectionFindingSchema>;
export type InspectionEvidence = z.infer<typeof inspectionEvidenceSchema>;
export type ReportFinding = Omit<InspectionFinding, "internalNote" | "evidence"> & {
  id: number; reviewStatus: typeof REVIEW_STATES[number]; releaseReference?: string;
  evidence: (InspectionEvidence & { id: number; available: boolean; accessPath?: string })[];
};
export type InspectionSnapshot = {
  schemaVersion: typeof INSPECTION_SCHEMA_VERSION; runId: number; inspectionId: number; propertyId: number;
  revision: number; generatedAt: string; lastStatusAt: string; inspectionDate: string;
  sourceLabel: string; sourceVersion: string; synthetic: boolean; approvedBy: string;
  objectLabel: string; ownerLabel: string; inspectorName: string; context: string;
  findings: ReportFinding[]; rounds: { id: number; dueDate: string; status: string; results: { code: string; result: string; note: string; evidenceReference: string }[] }[];
  warnings: string[];
};

/** Proposed quarterly visits, including the baseline as round 1: 12 total, 11 follow-ups for three years. */
export function proposedMonitoringDates(startDate: string, years = 3): string[] {
  const start = new Date(`${startDate}T12:00:00.000Z`);
  return Array.from({ length: years * 4 }, (_, i) => {
    const year = start.getUTCFullYear(), month = start.getUTCMonth() + i * 3;
    const d = new Date(Date.UTC(year, month, 1, 12));
    const endDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(start.getUTCDate(), endDay));
    return d.toISOString().slice(0, 10);
  });
}
export function inspectionReviewWarnings(p: InspectionPackage): string[] {
  return p.findings.flatMap(f => [
    ...(f.evidence.length === 0 ? [`${f.code}: geen bewijs gematcht`] : []),
    ...f.evidence.filter(e => e.verification !== "gecontroleerd").map(e => `${f.code}: ${e.originalName} te verifiëren`),
    ...(f.sourceStatus !== "inspectiewaarneming" ? [`${f.code}: bronstatus ${f.sourceStatus}`] : []),
  ]);
}
