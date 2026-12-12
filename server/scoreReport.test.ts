import { describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { canonicalJson, scoreReportHash } from "./scoreReport";
import { renderScoreReportPdf } from "./scoreReportPdf";
import type { ScoreReportSnapshot } from "./scoreReport";

const snapshot = (): ScoreReportSnapshot => ({
  propertyId: 7, inspectionId: 8, inspectionDate: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-02T00:00:00.000Z", sourceTitle: "Inspectierapport Teststraat 7",
  scores: { installaties: 80, bouwkundig: 70, veiligheid: 90, vochtventilatie: null, energie: 60, total: 75 },
  items: [{ id: 1, inspectionId: 8, category: "energie", subcategory: "Dak", question: "Is isolatie aanwezig?", answer: "goed", notes: "Vastgelegd", sortOrder: 1 }],
});

describe("score report", () => {
  it("canonicalizes object key order and binds updatedAt/items into the hash", () => {
    expect(canonicalJson({ b: 2, a: 1 })).toBe('{"a":1,"b":2}');
    const first = snapshot();
    const changed = snapshot(); changed.updatedAt = "2026-12-03T00:00:00.000Z";
    expect(scoreReportHash(first)).not.toBe(scoreReportHash(changed));
    const itemChanged = snapshot(); itemChanged.items[0].answer = "aandacht";
    expect(scoreReportHash(first)).not.toBe(scoreReportHash(itemChanged));
  });

  it("renders a genuine searchable PDF with all saved questions and no internal fields", async () => {
    const bytes = await renderScoreReportPdf(snapshot());
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    expect(bytes.toString("latin1")).toContain("%%EOF");
    expect(bytes.toString("latin1")).toContain("Reconstructed export from saved inspection");
    expect(bytes.toString("latin1")).not.toContain("internalNotes");
    expect(bytes.toString("latin1")).not.toContain("pdfUrl");
  });

  it("exports exact 100-point scores, summary and every source item as searchable PDF text", async () => {
    const source = snapshot();
    source.summary = "Synthetische samenvatting met een vastgelegd onderhoudspunt.";
    source.grade = "C";
    source.items.push({ ...source.items[0], id: 2, category: "Veiligheid", answer: "urgent", question: "Synthetische veiligheidsvraag", notes: "<script>niet uitvoeren</script>" });
    const dir = mkdtempSync(join(tmpdir(), "score-pdf-synthetic-"));
    try {
      const filename = join(dir,"report.pdf");
      writeFileSync(filename,await renderScoreReportPdf(source));
      const text = execFileSync("pdftotext",[filename,"-"],{encoding:"utf8"});
      expect(text).toContain("80/100");
      expect(text).not.toContain("80/10\n");
      expect(text).toContain("Inspectieklasse: C");
      expect(text).toContain(source.summary);
      for (const item of source.items) { expect(text).toContain(item.question); expect(text).toContain(item.notes); }
      expect(text).toContain("niet het oorspronkelijke gearchiveerde PDF-bestand");
    } finally { rmSync(dir,{recursive:true,force:true}); }
  });
});
