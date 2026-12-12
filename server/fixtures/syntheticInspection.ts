import { inspectionPackageSchema, INSPECTION_SCHEMA_VERSION, type InspectionPackage } from "../../shared/inspectionImport";
export const SYNTHETIC_INSPECTION_CODES = ["V1", "V2", "V3", "V4", "V5", "V6", "V7", "G1", "G2", "G3", "G4", "G5", "A1", "A2", "A3", "A4", "A5", "A6", "A7"];
/** Codes reflect the requested test cardinality only; observations NEVER represent Lomanstraat. */
export function syntheticInspectionPackage(importId = "SYN-NULMETING-001"): InspectionPackage {
  return inspectionPackageSchema.parse({
    schemaVersion: INSPECTION_SCHEMA_VERSION, importId, synthetic: true,
    sourceLabel: "Synthetische QA-nulmeting, geen echte woninginspectie", sourceVersion: "1",
    object: { street: "Testinspectielaan", houseNumber: "13", addition: "2", postalCode: "9999 ZZ", city: "Teststad" },
    inspectionDate: "2026-10-27", inspectorName: "Fictieve QA-inspecteur", permissionReference: "SYN-LOKALE-TEST",
    context: "Herstel badkamer en afgesproken monitoring: uitsluitend fictieve testcontext. Geen verband tussen algemene gebreken en eerder werk vastgesteld.", monitoring: { years: 3, roundsPerYear: 4 }, expectedMainCodes: SYNTHETIC_INSPECTION_CODES,
    findings: SYNTHETIC_INSPECTION_CODES.map((code, i) => ({
      code, component: code.startsWith("V") ? "Veiligheid" : code.startsWith("G") ? "Gevel" : "Installaties",
      location: `Fictieve testlocatie ${i + 1}`, title: `${code} fictief testpunt`,
      observation: `Synthetische waarneming voor ${code}; geen conclusie over Lomanstraat of enig echt object.`,
      suspectedCause: "Onbekend; menselijke verificatie nodig", risk: "Fictief risico voor controle van de prioriteitsweergave",
      priority: ["V1", "V2"].includes(code) ? "urgent" : "normaal", status: "open",
      advice: "Vraag zo nodig deskundige controle; dit is een softwaretest, geen bouwkundig advies.",
      responsibility: i % 3 === 0 ? "vve" : "te_verifieren", safetyCritical: ["V1", "V2"].includes(code),
      sourceStatus: "te_verifieren", internalNote: "INTERNAL_ONLY_QA_COMMENT_NEVER_TO_OWNER",
      budget: i === 7 ? { min: 100, max: 300, priceStatus: "indicatief", inclVat: true } : undefined,
      evidence: code === "V1" ? [
        { sourceId: "SYN-PHOTO-001", originalName: "SYN-kleurvlak.jpg", mediaType: "photo", verification: "gecontroleerd", note: "Fictieve bytefixture; geen werkelijke bewijsfoto" },
        { sourceId: "SYN-VIDEO-001", originalName: "SYN-testpatroon.mp4", mediaType: "video", timecodeSeconds: 1, verification: "gecontroleerd", note: "Fictief testpatroon, geen inspectiebeeld" },
        { sourceId: "SYN-INTERNAL-001", originalName: "SYN-interne-notitie.pdf", mediaType: "document", visibility: "internal", verification: "te_verifieren" },
      ] : [],
    })),
  });
}
