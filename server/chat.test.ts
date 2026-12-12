import { describe, expect, it } from "vitest";
import { MATI_TRUST_GUARDRAILS } from "./chat";

describe("MATI Trust Guardrails", () => {
  it("requires fact, inference, unknown and recommendation separation", () => {
    expect(MATI_TRUST_GUARDRAILS).toContain("FEIT");
    expect(MATI_TRUST_GUARDRAILS).toContain("AFLEIDING");
    expect(MATI_TRUST_GUARDRAILS).toContain("ONBEKEND");
    expect(MATI_TRUST_GUARDRAILS).toContain("AANBEVELING");
  });

  it("blocks unsupported negative, safety and approval claims", () => {
    expect(MATI_TRUST_GUARDRAILS).toContain("geen geregistreerde melding");
    expect(MATI_TRUST_GUARDRAILS).toContain("veilig");
    expect(MATI_TRUST_GUARDRAILS).toContain("goedgekeurd");
    expect(MATI_TRUST_GUARDRAILS).toContain("schadevrij");
    expect(MATI_TRUST_GUARDRAILS).toContain("Trek nooit een conclusie over één onderdeel uitsluitend uit de totaalscore");
  });

  it("limits absence claims in maintenance overviews to registered open reports", () => {
    expect(MATI_TRUST_GUARDRAILS).toContain("geen andere geregistreerde openstaande onderhoudsmeldingen");
    expect(MATI_TRUST_GUARDRAILS).toContain("dit niet bewijst dat er geen andere gebreken zijn");
  });

  it("prohibits invented inspection, document and source metadata", () => {
    expect(MATI_TRUST_GUARDRAILS).toContain("inspectievorm");
    expect(MATI_TRUST_GUARDRAILS).toContain("fotostatus");
    expect(MATI_TRUST_GUARDRAILS).toContain("documentinhoud");
    expect(MATI_TRUST_GUARDRAILS).toContain("officiële bron");
  });

  it("uses reliable dossier facts before asking and marks missing data unknown", () => {
    expect(MATI_TRUST_GUARDRAILS).toContain("VERIFY-BEFORE-ASK");
    expect(MATI_TRUST_GUARDRAILS).toContain("vraag niet opnieuw naar een bekend gegeven");
    expect(MATI_TRUST_GUARDRAILS).toContain("Benoem ontbrekende informatie als ONBEKEND");
  });

  it("treats PDOK as address provenance only and score as inspection-only", () => {
    expect(MATI_TRUST_GUARDRAILS).toContain("PDOK/BAG-adresbron");
    expect(MATI_TRUST_GUARDRAILS).toContain("bij relevante adresvragen expliciet als adresfeit");
    expect(MATI_TRUST_GUARDRAILS).toContain("uitsluitend als uitkomst van de betreffende inspectie");
    expect(MATI_TRUST_GUARDRAILS).toContain("score bewijst dat de woning volledig, veilig of goed onderhouden is");
  });
});
