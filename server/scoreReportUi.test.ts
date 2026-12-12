import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CREDIT_PRICES } from "../shared/credits";
const root = resolve(import.meta.dirname, "..");
const read = (p: string) => readFileSync(resolve(root,p),"utf8");

describe("score report UI boundaries", () => {
  it("uses the approved report price without changing existing MATI prices", () => {
    expect(CREDIT_PRICES.inspection_report_download).toBe(4);
    expect(CREDIT_PRICES.mati_standard).toBe(2);
    expect(CREDIT_PRICES.mati_extended).toBe(4);
  });
  it("uses the exact finalized score inspection for details and report", () => {
    const s=read("client/src/pages/client/Property.tsx");
    expect(s).toContain('inspections.find((i) => i.status === "afgerond")');
    expect(s).toContain('inspection={latestInspection}');
    expect(s).toContain('inspectionId={latestInspection.id}');
    expect(s).toContain('!awaitingValidation && latestInspection?.status === "afgerond"');
  });
  it("offers real accessible category buttons and literal source text", () => {
    const s=read("client/src/components/InspectionScoreDetails.tsx");
    expect(s).toContain('aria-haspopup="dialog"');
    expect(s).toContain('inspectionId: inspection.id');
    expect(s).toContain('Bekijken is gratis');
    expect(s).toContain('{f.question}');
    expect(s).not.toContain("dangerouslySetInnerHTML");
    expect(s).toContain('Uit alleen het cijfer');
  });
  it("requires explicit confirmation and synchronous double click guard", () => {
    const s=read("client/src/components/ScoreReportDownload.tsx");
    expect(s).toContain('confirmedCredits: price');
    expect(s).toContain('busy.current = true');
    expect(s).toContain('Bevestig en download');
    expect(s).toContain('requestId: intent.current.requestId');
    expect(s).toContain('retrying');
    expect(s).toContain('result.mimeType !== "application/pdf"');
    expect(s).toContain('credits.history.invalidate');
  });
  it("does not let old GET URLs bypass credit confirmation or generate a report", () => {
    const s=read("server/pdf.ts").split('pdfRouter.get("/inspectierapport/:propertyId"')[1];
    expect(s).toContain('res.redirect(303');
    expect(s).toContain('canUserAccessProperty');
    expect(s).not.toContain('res.send(html)');
    expect(s).not.toContain('reserveCredits(');
  });
  it("exposes the protected source quote and POST download only", () => {
    const s=read("server/scoreReportRouter.ts");
    expect(s).toContain('!ctx.user?.isActive');
    expect(s).toContain('confirmedCredits: z.literal(4)');
    expect(s).toContain('.mutation(');
    expect(s).toContain('z.string().uuid()');
    expect(read("server/routers.ts")).toContain('scoreReports: scoreReportRouter');
  });
});
