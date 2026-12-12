import { describe, expect, it } from "vitest";
import { calculateModelC } from "../shared/scoreModelC";

describe("Score Model C reference calculation", () => {
  it("keeps Golden Case #001 measurable but raises an action signal for registered urgent items", () => {
    const result = calculateModelC({
      storedInspectionScore: 64,
      sourceContext: "customer_reported",
      scoreInstallaties: 90,
      scoreBouwkundig: 70,
      scoreVeiligheid: 33,
      scoreVochtVentilatie: 38,
      scoreEnergie: 88,
      dossierCompleteness: 80,
      registeredUrgentSignals: 3,
    });

    expect(result).toMatchObject({
      calculationMode: "offline_reference",
      scoreStatus: "inspectie_score",
      weightedScore: 61,
      inspectionGrade: "C",
      evidenceProfile: "rijk_dossier",
      actionSignal: { registeredUrgentSignals: 3, requiresAttention: true },
      sourceContext: "customer_reported",
    });
    expect(result.limitations.join(" ")).toContain("score heft die signalen niet op");
    expect(result.scoreComparison).toEqual({ storedInspectionScore: 64, difference: -3, interpretation: "reference_lower" });
  });

  it("compares a reference score with the stored inspection score without changing the stored score", () => {
    const result = calculateModelC({
      storedInspectionScore: 61,
      scoreInstallaties: 90,
      scoreBouwkundig: 70,
      scoreVeiligheid: 33,
      scoreVochtVentilatie: 38,
      scoreEnergie: 88,
      dossierCompleteness: 80,
      registeredUrgentSignals: 3,
    });

    expect(result.calculationMode).toBe("offline_reference");
    expect(result.scoreComparison).toEqual({ storedInspectionScore: 61, difference: 0, interpretation: "same" });
    expect(result.limitations[0]).toContain("overschrijft geen opgeslagen inspectiescore");
  });

  it("does not turn Golden Case #002's high inspection result into a dossier-quality claim", () => {
    const result = calculateModelC({
      storedInspectionScore: 100,
      sourceContext: "bag_verified",
      scoreInstallaties: 100,
      scoreBouwkundig: 100,
      scoreVeiligheid: 100,
      scoreVochtVentilatie: 100,
      scoreEnergie: 100,
      dossierCompleteness: 40,
      registeredUrgentSignals: 0,
    });

    expect(result).toMatchObject({
      calculationMode: "offline_reference",
      scoreStatus: "inspectie_score",
      weightedScore: 100,
      inspectionGrade: "A",
      evidenceProfile: "beperkt_dossier",
      actionSignal: { registeredUrgentSignals: 0, requiresAttention: false },
      sourceContext: "bag_verified",
    });
    expect(result.limitations.join(" ")).toContain("verlaagt de onderbouwing, niet automatisch de inspectiescore");
  });

  it("refuses to calculate a weighted score when one or more pillars are missing", () => {
    const result = calculateModelC({
      scoreInstallaties: 90,
      scoreBouwkundig: 70,
      scoreVeiligheid: null,
      scoreVochtVentilatie: 38,
      scoreEnergie: 88,
      dossierCompleteness: 40,
    });

    expect(result.scoreStatus).toBe("onvoldoende_scorebron");
    expect(result.weightedScore).toBeNull();
    expect(result.inspectionGrade).toBeNull();
  });
});
