export const MATI_ANALYSIS_MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MATI_ANALYSIS_MAX_IMAGE_LABEL = "10 MB";
export const MATI_ANALYSIS_ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type MatiPhotoUrgency = "geen_direct_signaal" | "laat_beoordelen" | "directe_veiligheidsactie";

export type MatiPhotoAnalysis = {
  visibleFacts: string[];
  inferences: string[];
  unknowns: string[];
  recommendedAction: string;
  urgency: MatiPhotoUrgency;
};

export function validateMatiAnalysisImage(file: { mimetype: string; size: number }): string | null {
  if (!MATI_ANALYSIS_ALLOWED_MIME_TYPES.includes(file.mimetype as (typeof MATI_ANALYSIS_ALLOWED_MIME_TYPES)[number])) {
    return "Gebruik voor Mati een JPG-, PNG- of WEBP-foto.";
  }
  if (file.size <= 0) return "Deze foto is leeg. Kies een andere foto.";
  if (file.size > MATI_ANALYSIS_MAX_IMAGE_BYTES) {
    return `Deze foto is te groot voor analyse. Kies een foto van maximaal ${MATI_ANALYSIS_MAX_IMAGE_LABEL}.`;
  }
  return null;
}

export function isMatiPhotoAnalysis(value: unknown): value is MatiPhotoAnalysis {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  const isStringList = (input: unknown) => Array.isArray(input) && input.every((item) => typeof item === "string");
  return (
    isStringList(candidate.visibleFacts) &&
    isStringList(candidate.inferences) &&
    isStringList(candidate.unknowns) &&
    typeof candidate.recommendedAction === "string" &&
    ["geen_direct_signaal", "laat_beoordelen", "directe_veiligheidsactie"].includes(String(candidate.urgency))
  );
}

function toList(lines: string[], emptyText: string): string {
  return lines.length > 0 ? lines.map((line) => `- ${line}`).join("\n") : `- ${emptyText}`;
}

/**
 * Keep presentation deterministic. The model supplies only the limited fields;
 * copy about inspections and safety is controlled by the application.
 */
export function formatMatiPhotoAnalysis(analysis: MatiPhotoAnalysis): string {
  const urgencyCopy = analysis.urgency === "directe_veiligheidsactie"
    ? "Als er direct gevaar kan zijn, blijf uit de buurt en schakel bij twijfel meteen een passende professional of hulpdienst in."
    : analysis.urgency === "laat_beoordelen"
      ? "Laat dit bij twijfel beoordelen door een passende vakdeskundige, zeker als de situatie verandert of verergert."
      : "Op basis van alleen deze foto zie ik geen duidelijk signaal voor directe veiligheidsactie. Dat is geen technische goedkeuring.";

  return [
    "FOTOANALYSE DOOR MATI",
    "Een foto geeft alleen visuele aanwijzingen en vervangt geen inspectie of technisch oordeel.",
    "",
    "FEIT — zichtbaar op de foto",
    toList(analysis.visibleFacts, "Ik kan op deze foto geen betrouwbare, specifieke kenmerken benoemen."),
    "",
    "AFLEIDING — mogelijk, maar niet vastgesteld",
    toList(analysis.inferences, "Op basis van deze foto maak ik geen betrouwbare technische afleiding."),
    "",
    "ONBEKEND",
    toList(analysis.unknowns, "De oorzaak, ernst, maatvoering en technische staat zijn niet met één foto vast te stellen."),
    "",
    "AANBEVOLEN VERVOLGSTAP",
    analysis.recommendedAction.trim() || "Maak eventueel extra overzichts- en detailfoto’s en laat de situatie beoordelen als je twijfelt.",
    urgencyCopy,
  ].join("\n");
}
