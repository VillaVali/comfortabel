import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateSync } from "node:zlib";
import QRCode from "qrcode";
import { describe, expect, it, vi } from "vitest";
import { INSPECTION_SCHEMA_VERSION, type InspectionSnapshot, type ReportFinding } from "../shared/inspectionImport";
import { renderInspectionReportPdf } from "./inspectionReportPdf";

const CODES = ["B1", "B2", "B3", "B4", "B5", "D1", "D2", "D3", "G1", "G2", "I1", "I2", "I3", "K1", "K2", "V1", "V2", "W1", "W2"];
function fixture(): InspectionSnapshot {
  const findings: ReportFinding[] = CODES.map((code, i) => ({
    id: i + 1, code, component: i < 5 ? "Badkamer" : "Installaties en woning", location: `Ruimte ${i + 1}`,
    title: `Controlepunt ${code}`, observation: `Feitelijke zichtbare waarneming bij ${code}; vochtplek en verkleuring gezien.`,
    suspectedCause: `Mogelijke lekkage bij ${code}; niet vastgesteld.`, risk: "Verdere schade; omvang te verifiëren.",
    priority: code.startsWith("V") ? "urgent" : "normaal", status: "open", advice: `Laat ${code} door een specialist controleren.`,
    responsibility: i % 2 ? "vve" : "eigenaar", targetDate: "2027-01-31",
    budget: { min: 150, max: 450, priceStatus: "indicatief", inclVat: true },
    safetyCritical: code.startsWith("V"), sourceStatus: "inspectiewaarneming", reviewStatus: "te_verifieren", evidence: [],
  }));
  // Hostile extra fields must not leak even if a caller bypasses the TypeScript contract.
  Object.assign(findings[0], { internalNote: "SECRET_INTERNAL_NOTE_81927", storageKey: "SECRET_FINDING_STORAGE_482", accessToken: "SECRET_TOKEN_911" });
  return {
    schemaVersion: INSPECTION_SCHEMA_VERSION, runId: 81, inspectionId: 25, propertyId: 44,
    revision: 3, generatedAt: "2026-11-03T20:15:00.000Z", lastStatusAt: "2026-11-02T18:12:00.000Z",
    inspectionDate: "2026-10-31", sourceLabel: "Synthetische inspectiebron", sourceVersion: "voorbeeld-v1",
    synthetic: true, approvedBy: "Voorbeeldbeheerder", objectLabel: "Voorbeeldstraat 12, 1234 AB Voorbeeldstad",
    ownerLabel: "Voorbeeld Eigenaar", inspectorName: "Voorbeeldinspecteur",
    context: "Badkamer is eerder hersteld; context van de opdrachtgever, geen oorzaakonderzoek.", findings,
    warnings: ["SECRET_INTERNAL_WARNING internal-photo-storage/key-999"],
    rounds: [{ id: 1, dueDate: "2026-10-31", status: "afgerond", results: [{ code: "V1", result: "niet_gecontroleerd", note: "Nog niet opnieuw beoordeeld", evidenceReference: "SECRET_ROUND_STORAGE_KEY" }] }],
  };
}

function inspectPdf(bytes: Buffer) {
  const directory = mkdtempSync(join(tmpdir(), "comfortabel-inspection-pdf-"));
  try {
    const pdf = join(directory, "report.pdf");
    const txt = join(directory, "report.txt");
    writeFileSync(pdf, bytes);
    execFileSync("pdftotext", ["-layout", pdf, txt]);
    const info = execFileSync("pdfinfo", [pdf], { encoding: "utf8" });
    const text = readFileSync(txt, "utf8");
    const pageCount = Number(info.match(/^Pages:\s+(\d+)/m)?.[1]);
    return { text, pageCount, info };
  } finally { rmSync(directory, { recursive: true, force: true }); }
}

/** Inspect real compressed PDF content streams, not mock calls to PDFKit. */
function contentStreams(bytes: Buffer): string[] {
  return Array.from(bytes.toString("latin1").matchAll(/\bstream\r?\n([\s\S]*?)\r?\nendstream/g)).flatMap(match => {
    try { return [inflateSync(Buffer.from(match[1], "latin1")).toString("latin1")]; } catch { return []; }
  });
}

/** Recover each vector QR matrix from actual re drawing operations in the generated PDF. */
function qrMatrices(bytes: Buffer): boolean[][][] {
  const matrices: boolean[][][] = [];
  const rectangle = /(-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) re/g;
  for (const stream of contentStreams(bytes)) {
    for (const block of stream.matchAll(/(?:^|\n)q\n([\s\S]*?)\nQ(?:\n|$)/g)) {
      const rects = Array.from(block[1].matchAll(rectangle), r => r.slice(1).map(Number));
      const [background, first] = rects;
      if (!background || !first || ![76, 100].includes(background[2]) || background[2] !== background[3] || first[2] >= 4) continue;
      const moduleSize = first[2];
      const dimension = Math.round(background[2] / moduleSize) - 8;
      const matrix = Array.from({ length: dimension }, () => Array<boolean>(dimension).fill(false));
      for (const [x, y, w, h] of rects.slice(1)) {
        expect(Math.abs(w - moduleSize)).toBeLessThan(0.00002);
        expect(Math.abs(h - moduleSize)).toBeLessThan(0.00002);
        const col = Math.round((x - background[0]) / moduleSize) - 4;
        const row = Math.round((y - background[1]) / moduleSize) - 4;
        expect(row).toBeGreaterThanOrEqual(0); expect(row).toBeLessThan(dimension);
        expect(col).toBeGreaterThanOrEqual(0); expect(col).toBeLessThan(dimension);
        matrix[row][col] = true;
      }
      matrices.push(matrix);
    }
  }
  return matrices;
}

function expectedQr(url: string): boolean[][] {
  const matrix = QRCode.create(url, { errorCorrectionLevel: "M" }).modules;
  return Array.from({ length: matrix.size }, (_, row) => Array.from({ length: matrix.size }, (_, col) => Boolean(matrix.get(row, col))));
}

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAFElEQVR4nGM0inJjgAEmBiSAmwMAKfQA2p9R5hAAAAAASUVORK5CYII=", "base64");
const evidence = (id: number, overrides: Partial<ReportFinding["evidence"][number]> = {}): ReportFinding["evidence"][number] => ({
  id, sourceId: `SECRET_SOURCE_${id}`, originalName: `SECRET_FILE_${id}.png`, mediaType: "photo",
  note: `Eigenaarcaption ${id}`, verification: "gecontroleerd", visibility: "owner", available: true,
  accessPath: `https://untrusted.example/SECRET_STORAGE_${id}?secret=1`, checksum: "a".repeat(64), ...overrides,
});

describe("renderInspectionReportPdf", () => {
  it("renders searchable branded bytes, all 19 codes, separated findings, dates and compact pages", async () => {
    const snapshot = fixture();
    const before = structuredClone(snapshot);
    const bytes = await renderInspectionReportPdf(snapshot, "https://portal.example/");
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    expect(bytes.toString("latin1")).toContain("%%EOF");
    const { text, pageCount } = inspectPdf(bytes);
    expect(snapshot).toEqual(before);
    for (const code of CODES) expect(text).toContain(`${code} - Controlepunt ${code}`);
    for (const phrase of ["Comfortabel", "Villa Vali Projects B.V.", "99533162", "SYNTHETISCH VOORBEELD", "GEEN ECHTE INSPECTIE", "Inspectiedatum", "31-10-2026", "Rapportdatum", "03-11-2026", "Statusdatum", "02-11-2026", "Onveranderlijke revisie", "Feitelijke waarneming", "Vermoedelijke oorzaak", "Risico", "Advies / vervolgactie", "Verantwoordelijkheid / VvE", "Budget / prijsstatus", "Indicatief", "inclusief btw", "Foto ontbreekt", "12 rondes", "11 vervolgrondes", "33 maanden", "context, geen bewezen oorzaak", "Geen destructief onderzoek", "Niet gecontroleerd"]) expect(text.replace(/\s+/g, " ")).toContain(phrase);
    expect(pageCount).toBeGreaterThan(2);
    expect(pageCount).toBeLessThan(19);
    const pages = text.split("\f").filter(p => p.trim());
    expect(pages).toHaveLength(pageCount);
    for (const page of pages) {
      expect(page).toContain("SYNTHETISCH VOORBEELD");
      expect(page.trim().length).toBeGreaterThan(250);
    }
    expect(text).not.toMatch(/SECRET_|internalNote|internal-photo-storage/);
    expect(bytes.toString("latin1")).not.toMatch(/SECRET_|internalNote|internal-photo-storage/);
  });

  it("embeds functioning internal destinations, HTTPS deeplinks and real QR matrices without PII", async () => {
    const snapshot = fixture();
    const bytes = await renderInspectionReportPdf(snapshot, "https://portal.example");
    const raw = bytes.toString("latin1");
    const url = "https://portal.example/mijn/woning/44/inspecties/81";
    expect(raw).toContain(`/URI (${url})`);
    expect(raw).toContain(`/URI (${url}?bevinding=V1)`);
    expect(raw).toContain("/S /GoTo");
    expect(raw).toContain("/D (finding-15)");
    expect(raw).toContain("(finding-15) [");
    for (const target of ["index", "summary", "overview", "details", "monitoring", "limitations"]) {
      expect(raw).toContain(`/D (${target})`);
      expect(raw).toContain(`(${target}) [`);
    }
    const uris = Array.from(raw.matchAll(/\/URI \(([^)]+)\)/g), m => m[1]);
    expect(uris.length).toBeGreaterThan(19);
    for (const uri of uris) expect(uri).toMatch(/^https:\/\/portal\.example\/mijn\/woning\/44\/inspecties\/81(?:\?bevinding=[A-Z][0-9]+)?$/);
    const actualMatrices = qrMatrices(bytes);
    expect(actualMatrices).toHaveLength(20);
    expect(actualMatrices[0]).toEqual(expectedQr(url));
    CODES.forEach((code, i) => expect(actualMatrices[i + 1]).toEqual(expectedQr(`${url}?bevinding=${encodeURIComponent(code)}`)));
  });

  it.each([
    "http://portal.example", "ftp://portal.example", "javascript:alert(1)", "//portal.example",
    "https://user:password@portal.example", "https://portal.example/path", "https://portal.example?key=1",
    "https://portal.example#fragment", "https://portal.example/a/..", " https://portal.example",
    "https://portal.example/ ", "http://localhost.evil.example", "http://127.1", "http://2130706433",
    "https://portal.example?", "https://portal.example#", "https://portal.example\\evil",
  ])("rejects unsafe or non-origin URL %s before loading photos", async origin => {
    const loader = vi.fn(async () => png);
    const snapshot = fixture(); snapshot.findings[0].evidence = [evidence(1)];
    await expect(renderInspectionReportPdf(snapshot, origin, loader)).rejects.toThrow(/origine|HTTPS/);
    expect(loader).not.toHaveBeenCalled();
  });

  it.each(["http://localhost:3000", "http://127.0.0.1:8080", "http://[::1]:3000", "https://portal.example:8443"])("accepts a secure origin or exact loopback %s", async origin => {
    const snapshot = fixture(); snapshot.findings = snapshot.findings.slice(0, 1);
    const bytes = await renderInspectionReportPdf(snapshot, origin);
    expect(bytes.toString("latin1")).toContain(`/URI (${origin}/mijn/woning/44/inspecties/81)`);
  });

  it("only loads owner-visible available photos, ignores storage URLs, and captions timecodes and verification", async () => {
    const snapshot = fixture(); snapshot.findings = snapshot.findings.slice(0, 1);
    snapshot.findings[0].evidence = [
      evidence(1, { capturedAt: "2026-10-31T10:30:00+01:00" }),
      evidence(2, { visibility: "internal", note: "SECRET_INTERNAL_CAPTION" }),
      evidence(3, { available: false }),
      evidence(4, { mediaType: "video", timecodeSeconds: 65, verification: "te_verifieren" }),
      evidence(5, { verification: "te_verifieren" }),
      evidence(6, { verification: "afgewezen" }),
    ];
    const loader = vi.fn(async (_id: number) => png);
    const bytes = await renderInspectionReportPdf(snapshot, "https://portal.example", loader);
    expect(loader.mock.calls.map(args => args[0])).toEqual([1, 5]);
    expect(bytes.toString("latin1")).toContain("/Subtype /Image");
    const { text } = inspectPdf(bytes);
    for (const phrase of ["Eigenaarcaption 1", "Gecontroleerd", "Eigenaarcaption 5", "Te verifiëren", "31-10-2026", "Tijdcode 00:01:05", "VOORBEELDFOTO", "Afgewezen bewijs"]) expect(text).toContain(phrase);
    expect(text).not.toMatch(/SECRET_|untrusted\.example|secret=1|a{64}/);
    expect(bytes.toString("latin1")).not.toMatch(/SECRET_|untrusted\.example|secret=1|a{64}/);
  });

  it("honestly reports missing, failed and malformed photo bytes without leaking loader errors", async () => {
    const snapshot = fixture(); snapshot.findings = snapshot.findings.slice(0, 1);
    snapshot.findings[0].evidence = [evidence(1), evidence(2), evidence(3)];
    const loader = vi.fn(async (id: number) => {
      if (id === 1) throw new Error("SECRET_PROVIDER_ERROR/storage-key");
      if (id === 2) return null;
      return Buffer.from("not a picture https://untrusted.example");
    });
    for (const suppliedLoader of [undefined, loader]) {
      const bytes = await renderInspectionReportPdf(snapshot, "https://portal.example", suppliedLoader);
      const { text } = inspectPdf(bytes);
      expect(text).toContain("Foto ontbreekt in dit PDF-bestand");
      expect(bytes.toString("latin1")).not.toContain("/Subtype /Image");
      expect(text).not.toMatch(/SECRET_|untrusted\.example/);
    }
  });

  it("omits a corrupt PNG before PDFKit can start asynchronous alpha decoding", async () => {
    const snapshot = fixture(); snapshot.findings = snapshot.findings.slice(0, 1);
    snapshot.findings[0].evidence = [evidence(1)];
    const corruptPng = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6x0kAAAAASUVORK5CYII=", "base64");
    const bytes = await renderInspectionReportPdf(snapshot, "https://portal.example", async () => corruptPng);
    expect(bytes.toString("latin1")).not.toContain("/Subtype /Image");
    expect(inspectPdf(bytes).text).toContain("Foto ontbreekt in dit PDF-bestand");
  });

  it("caps example photos at three and captures an immutable snapshot before asynchronous loading", async () => {
    const snapshot = fixture(); snapshot.findings = snapshot.findings.slice(0, 1);
    snapshot.findings[0].evidence = Array.from({ length: 5 }, (_, i) => evidence(i + 1));
    const loader = vi.fn(async (_id: number) => {
      snapshot.findings[0].observation = "MUTATED_AFTER_RENDER_STARTED";
      snapshot.revision = 99;
      return png;
    });
    const bytes = await renderInspectionReportPdf(snapshot, "https://portal.example", loader);
    expect(loader).toHaveBeenCalledTimes(3);
    const { text } = inspectPdf(bytes);
    expect(text).toContain("maximaal 3 voorbeelden");
    expect(text).toContain("vaste revisie 3");
    expect(text).toContain("Feitelijke zichtbare waarneming");
    expect(text).not.toContain("MUTATED_AFTER_RENDER_STARTED");
  });

  it("wraps and paginates long text without dropping the final words", async () => {
    const snapshot = fixture(); snapshot.findings = snapshot.findings.slice(0, 1);
    snapshot.synthetic = false;
    snapshot.findings[0].observation = `${"Een lange feitelijke waarneming zonder oorzaakconclusie. ".repeat(85)} OBSERVATION_END_7391`;
    snapshot.findings[0].advice = `${"Laat de specialist de omvang en veiligheid beoordelen. ".repeat(85)} ADVICE_END_6139`;
    const { text, pageCount } = inspectPdf(await renderInspectionReportPdf(snapshot, "https://portal.example"));
    expect(text).toContain("OBSERVATION_END_7391");
    // Advice occurs in both overview and detail, and neither instance may be truncated.
    expect(text.match(/ADVICE_END_6139/g)).toHaveLength(2);
    expect(text).not.toContain("SYNTHETISCH VOORBEELD");
    expect(pageCount).toBeGreaterThan(3);
    expect(pageCount).toBeLessThan(19);
  });

  it("rejects unsafe identifiers and malformed codes instead of placing them in QR links", async () => {
    for (const mutate of [
      (s: InspectionSnapshot) => { s.propertyId = -1; },
      (s: InspectionSnapshot) => { s.runId = NaN; },
      (s: InspectionSnapshot) => { s.findings[0].code = "V1&secret=key"; },
      (s: InspectionSnapshot) => { s.findings[1].code = s.findings[0].code; },
    ]) {
      const snapshot = fixture(); mutate(snapshot);
      await expect(renderInspectionReportPdf(snapshot, "https://portal.example")).rejects.toThrow(/Ongeldige/);
    }
  });
});
