import { parseCsvRows } from "./invoercentrumPartner";
import { inspectionPackageSchema, type InspectionPackage } from "../shared/inspectionImport";

export const INSPECTION_CSV_HEADERS = ["code", "parentCode", "component", "location", "title", "observation", "suspectedCause", "risk", "priority", "status", "advice", "responsibility", "targetDate", "budgetMin", "budgetMax", "priceStatus", "inclVat", "safetyCritical", "sourceStatus", "internalNote", "evidenceJson"] as const;
export function parseInspectionSource(format: "json" | "csv" | "markdown", content: string, metadata?: Omit<InspectionPackage, "findings">): InspectionPackage {
  if (Buffer.byteLength(content, "utf8") > 256 * 1024) throw new Error("Importregister maximaal 256 KB; media niet in JSON/CSV opnemen");
  if (format === "json") return inspectionPackageSchema.parse(JSON.parse(content));
  if (format === "markdown") {
    const m = /```json\s*([\s\S]*?)```/.exec(content);
    if (!m) throw new Error("Markdown zonder canoniek JSON-register vereist menselijke bronreview; tekst wordt niet als feiten geraden");
    return inspectionPackageSchema.parse(JSON.parse(m[1]));
  }
  if (!metadata) throw new Error("CSV vereist object-/inspectiemetadata; geen automatische woningkoppeling");
  const [headers, ...rows] = parseCsvRows(content.replace(/^\uFEFF/, ""));
  if (!headers || headers.length !== INSPECTION_CSV_HEADERS.length || headers.some((h, i) => h.trim() !== INSPECTION_CSV_HEADERS[i])) throw new Error("CSV-header wijkt af van inspection-v1");
  const number = (v: string) => { if (!v.trim() || !/^\d+(\.\d+)?$/.test(v)) throw new Error("Ongeldig budgetgetal"); return Number(v); };
  const bool = (v: string) => { if (!["true", "false"].includes(v)) throw new Error("Gebruik true/false voor booleans"); return v === "true"; };
  const findings = rows.map((cells, line) => {
    if (cells.length !== headers.length) throw new Error(`CSV-regel ${line + 2}: onjuist kolomaantal`);
    const r = Object.fromEntries(headers.map((h, i) => [h, cells[i].trim()]));
    const { budgetMin, budgetMax, priceStatus, inclVat, safetyCritical, evidenceJson, ...f } = r;
    return { ...f, parentCode: f.parentCode || undefined, targetDate: f.targetDate || undefined, safetyCritical: bool(safetyCritical), evidence: evidenceJson ? JSON.parse(evidenceJson) : [], budget: budgetMin || budgetMax ? { min: number(budgetMin), max: number(budgetMax), priceStatus, inclVat: bool(inclVat) } : undefined };
  });
  return inspectionPackageSchema.parse({ ...metadata, findings });
}
export function inspectionPackageCsv(p: InspectionPackage): string {
  const cell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  return [INSPECTION_CSV_HEADERS.join(","), ...p.findings.map(f => {
    const r: Record<string, unknown> = { ...f, budgetMin: f.budget?.min, budgetMax: f.budget?.max, priceStatus: f.budget?.priceStatus, inclVat: f.budget?.inclVat, evidenceJson: JSON.stringify(f.evidence) };
    return INSPECTION_CSV_HEADERS.map(h => cell(r[h])).join(",");
  })].join("\n");
}
