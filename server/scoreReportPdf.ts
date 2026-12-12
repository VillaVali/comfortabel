import PDFDocument from "pdfkit";
import type { ScoreReportSnapshot } from "./scoreReport";

const CATEGORIES = [
  ["installaties", "Installaties"], ["bouwkundig", "Bouwkundig"], ["veiligheid", "Veiligheid"],
  ["vochtventilatie", "Vocht & Ventilatie"], ["energie", "Energie"],
] as const;
const clean = (v: unknown) => String(v ?? "Onbekend").replace(/[\u0000-\u001f\u007f]/g, "").trim() || "Onbekend";

export async function renderScoreReportPdf(snapshot: ScoreReportSnapshot): Promise<Buffer> {
  const copy = structuredClone(snapshot);
  const doc = new PDFDocument({ size: "A4", margin: 48, info: { Title: copy.sourceTitle, Subject: "Reconstructed export from saved inspection" } });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => { doc.on("data", c => chunks.push(c)); doc.on("end", () => resolve(Buffer.concat(chunks))); doc.on("error", reject); });
  doc.font("Helvetica-Bold").fontSize(22).fillColor("#2C6D93").text("MijnComfortabel");
  doc.moveDown(0.5).fontSize(18).text("Volledig inspectierapport");
  doc.font("Helvetica").fontSize(10).fillColor("#333").text("Gereconstrueerde export uit de opgeslagen inspectie; niet het oorspronkelijke gearchiveerde PDF-bestand.");
  doc.moveDown().fontSize(11).text(`Bron: ${clean(copy.sourceTitle)}`);
  doc.text(`Inspectiedatum: ${clean(copy.inspectionDate)}`);
  doc.text(`Inspectie-ID: ${copy.inspectionId} | Woning-ID: ${copy.propertyId}`);
  doc.text(`Bron bijgewerkt: ${clean(copy.updatedAt)}`);
  doc.moveDown().font("Helvetica-Bold").fontSize(14).text("Scores");
  doc.font("Helvetica").fontSize(10);
  doc.text(`Inspectieklasse: ${clean(copy.grade)}`);
  for (const [key, label] of CATEGORIES) doc.text(`${label}: ${copy.scores[key] == null ? "Onbekend" : `${copy.scores[key]}/100`}`);
  doc.text(`Totaalscore: ${copy.scores.total == null ? "Onbekend" : `${copy.scores.total}/100`}`);
  if (copy.summary) {
    doc.moveDown().font("Helvetica-Bold").fontSize(14).text("Samenvatting inspectie");
    doc.font("Helvetica").fontSize(10).text(clean(copy.summary));
  }
  doc.moveDown().font("Helvetica-Bold").fontSize(14).text("Alle vragen en antwoorden");
  doc.font("Helvetica").fontSize(9);
  if (!copy.items.length) doc.text("Geen onderliggende vragen of bevindingen vastgelegd. De score alleen verklaart geen afzonderlijke gebreken.");
  for (const item of copy.items) {
    if (doc.y > doc.page.height - 100) doc.addPage();
    doc.font("Helvetica-Bold").text(`${clean(item.category)}${item.subcategory ? ` — ${clean(item.subcategory)}` : ""}`);
    doc.font("Helvetica").text(`Vraag: ${clean(item.question)}`);
    doc.text(`Antwoord: ${clean(item.answer)}`);
    doc.text(`Notitie: ${clean(item.notes)}`);
    doc.moveDown(0.45);
  }
  doc.moveDown().font("Helvetica-Oblique").fontSize(8).text("Bron: de genoemde afgeronde inspectie. Deze export bevat de vastgelegde scores, samenvatting, vragen, antwoorden en onderhoudstoelichtingen. Latere onderhoudsacties en een eventuele originele rapportbijlage zijn niet automatisch onderdeel van deze export. Ontbrekende informatie is geen bewijs dat er geen gebreken zijn.");
  doc.end();
  return done;
}
