export const MODEL_C_WEIGHTS = {
  installaties: 0.2,
  bouwkundig: 0.2,
  veiligheid: 0.25,
  vochtVentilatie: 0.2,
  energie: 0.15,
} as const;

export type InspectionGrade = "A" | "B" | "C" | "D" | "E";
export type EvidenceProfile = "beperkt_dossier" | "deels_onderbouwd" | "rijk_dossier" | "onbekend";
export type SourceContext = "bag_verified" | "customer_reported" | "inspection_record" | "mixed" | "unknown";

export interface ModelCInput {
  storedInspectionScore?: number | null;
  sourceContext?: SourceContext;
  scoreInstallaties?: number | null;
  scoreBouwkundig?: number | null;
  scoreVeiligheid?: number | null;
  scoreVochtVentilatie?: number | null;
  scoreEnergie?: number | null;
  dossierCompleteness?: number | null;
  registeredUrgentSignals?: number | null;
}

export interface ModelCResult {
  calculationMode: "offline_reference";
  scoreStatus: "inspectie_score" | "onvoldoende_scorebron";
  weightedScore: number | null;
  inspectionGrade: InspectionGrade | null;
  evidenceProfile: EvidenceProfile;
  sourceContext: SourceContext;
  actionSignal: {
    registeredUrgentSignals: number;
    requiresAttention: boolean;
  };
  scoreComparison: {
    storedInspectionScore: number | null;
    difference: number | null;
    interpretation: "not_available" | "same" | "reference_higher" | "reference_lower";
  };
  limitations: string[];
}

function isScore(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;
}

function compareToStoredScore(storedInspectionScore: number | null | undefined, weightedScore: number | null) {
  if (!isScore(storedInspectionScore) || weightedScore === null) {
    return { storedInspectionScore: isScore(storedInspectionScore) ? storedInspectionScore : null, difference: null, interpretation: "not_available" as const };
  }
  const difference = weightedScore - storedInspectionScore;
  return {
    storedInspectionScore,
    difference,
    interpretation: difference === 0 ? "same" as const : difference > 0 ? "reference_higher" as const : "reference_lower" as const,
  };
}

export function scoreToInspectionGrade(score: number): InspectionGrade {
  if (score >= 85) return "A";
  if (score >= 70) return "B";
  if (score >= 55) return "C";
  if (score >= 40) return "D";
  return "E";
}

export function evidenceProfileFromCompleteness(completeness?: number | null): EvidenceProfile {
  if (!isScore(completeness)) return "onbekend";
  if (completeness < 50) return "beperkt_dossier";
  if (completeness < 80) return "deels_onderbouwd";
  return "rijk_dossier";
}

/**
 * Reference-only Model C calculation. It deliberately does not replace the
 * stored inspection score. A result is only calculable when all five pillars
 * are present; missing data stays visible as a limitation instead of being
 * hidden by averaging a partial subset.
 */
export function calculateModelC(input: ModelCInput): ModelCResult {
  const pillars = [
    input.scoreInstallaties,
    input.scoreBouwkundig,
    input.scoreVeiligheid,
    input.scoreVochtVentilatie,
    input.scoreEnergie,
  ];
  const registeredUrgentSignals = Math.max(0, input.registeredUrgentSignals ?? 0);
  const evidenceProfile = evidenceProfileFromCompleteness(input.dossierCompleteness);
  const sourceContext = input.sourceContext ?? "unknown";
  const limitations = [
    "Deze uitkomst is een offline Model C-referentie en overschrijft geen opgeslagen inspectiescore of klantcommunicatie.",
    "Deze uitkomst is een inspectiescore en geen bouwkundige goedkeuring, veiligheidsverklaring of garantie.",
  ];
  if (sourceContext === "customer_reported" || sourceContext === "unknown") {
    limitations.push("De broncontext is niet volledig onafhankelijk gevalideerd; dit verandert de inspectiescore niet in een algemene woningclaim.");
  }

  if (!pillars.every(isScore)) {
    limitations.push("Niet alle vijf inspectiepijlers hebben een geldige score; daarom wordt geen nieuwe totaalscore berekend.");
    if (evidenceProfile === "beperkt_dossier" || evidenceProfile === "onbekend") {
      limitations.push("De dossierbasis is beperkt of onbekend; ontbrekende gegevens zijn geen vastgesteld risico.");
    }
    return {
      calculationMode: "offline_reference",
      scoreStatus: "onvoldoende_scorebron",
      weightedScore: null,
      inspectionGrade: null,
      evidenceProfile,
      sourceContext,
      actionSignal: { registeredUrgentSignals, requiresAttention: registeredUrgentSignals > 0 },
      scoreComparison: compareToStoredScore(input.storedInspectionScore, null),
      limitations,
    };
  }

  const weightedScore = Math.round(
    input.scoreInstallaties! * MODEL_C_WEIGHTS.installaties +
      input.scoreBouwkundig! * MODEL_C_WEIGHTS.bouwkundig +
      input.scoreVeiligheid! * MODEL_C_WEIGHTS.veiligheid +
      input.scoreVochtVentilatie! * MODEL_C_WEIGHTS.vochtVentilatie +
      input.scoreEnergie! * MODEL_C_WEIGHTS.energie
  );

  if (registeredUrgentSignals > 0) {
    limitations.push("Geregistreerde urgente inspectiesignalen vragen om opvolging; de score heft die signalen niet op.");
  }
  if (evidenceProfile === "beperkt_dossier" || evidenceProfile === "onbekend") {
    limitations.push("De dossierbasis is beperkt of onbekend; dit verlaagt de onderbouwing, niet automatisch de inspectiescore.");
  }

  return {
    calculationMode: "offline_reference",
    scoreStatus: "inspectie_score",
    weightedScore,
    inspectionGrade: scoreToInspectionGrade(weightedScore),
    evidenceProfile,
    sourceContext,
    actionSignal: { registeredUrgentSignals, requiresAttention: registeredUrgentSignals > 0 },
    scoreComparison: compareToStoredScore(input.storedInspectionScore, weightedScore),
    limitations,
  };
}
