import { describe, expect, it } from "vitest";
import {
  MATI_ANALYSIS_MAX_IMAGE_BYTES,
  formatMatiPhotoAnalysis,
  isMatiPhotoAnalysis,
  validateMatiAnalysisImage,
  type MatiPhotoAnalysis,
} from "../shared/matiPhotoAnalysis";

describe("Mati photo analysis safeguards", () => {
  it("accepts supported image formats within the dedicated analysis limit", () => {
    expect(validateMatiAnalysisImage({ mimetype: "image/jpeg", size: MATI_ANALYSIS_MAX_IMAGE_BYTES })).toBeNull();
  });

  it("rejects documents and oversized files before they reach an AI model", () => {
    expect(validateMatiAnalysisImage({ mimetype: "application/pdf", size: 100 })).toContain("JPG");
    expect(validateMatiAnalysisImage({ mimetype: "image/png", size: MATI_ANALYSIS_MAX_IMAGE_BYTES + 1 })).toContain("10 MB");
  });

  it("formats an analysis as fact, inference, unknown and next action without an inspection claim", () => {
    const analysis: MatiPhotoAnalysis = {
      visibleFacts: ["Er is een donkere verkleuring zichtbaar langs een rand."],
      inferences: ["Dit kan passen bij vocht, maar de oorzaak is niet zichtbaar."],
      unknowns: ["Of er achterliggende schade is."],
      recommendedAction: "Maak ook een overzichtsfoto en laat dit beoordelen als de plek groter wordt.",
      urgency: "laat_beoordelen",
    };

    const text = formatMatiPhotoAnalysis(analysis);

    expect(text).toContain("FEIT");
    expect(text).toContain("AFLEIDING");
    expect(text).toContain("ONBEKEND");
    expect(text).toContain("vervangt geen inspectie");
    expect(text).not.toContain("goedgekeurd");
  });

  it("rejects malformed model output before it can be presented as a Mati analysis", () => {
    expect(isMatiPhotoAnalysis({ visibleFacts: [], inferences: [], unknowns: [] })).toBe(false);
    expect(isMatiPhotoAnalysis({
      visibleFacts: [],
      inferences: [],
      unknowns: [],
      recommendedAction: "Laat het beoordelen.",
      urgency: "onbewezen_status",
    })).toBe(false);
  });
});
