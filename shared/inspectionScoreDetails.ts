export const SCORE_CATEGORIES = [
  { key: "installaties", label: "Installaties", scoreField: "scoreInstallaties" },
  { key: "bouwkundig", label: "Bouwkundig", scoreField: "scoreBouwkundig" },
  { key: "veiligheid", label: "Veiligheid", scoreField: "scoreVeiligheid" },
  { key: "vochtventilatie", label: "Vocht & Ventilatie", scoreField: "scoreVochtVentilatie" },
  { key: "energie", label: "Energie", scoreField: "scoreEnergie" },
] as const;

export type ScoreCategoryKey = (typeof SCORE_CATEGORIES)[number]["key"];
export type ScoreItemAnswer = "goed" | "aandacht" | "urgent" | "onbekend" | "nvt";

/** Structural input type: deliberately independent of database and server modules. */
export type ScoreCategoryItem = {
  id: number | string;
  inspectionId: number | string;
  category: string;
  subcategory?: string | null;
  question: string;
  answer: ScoreItemAnswer | null;
  notes?: string | null;
  sortOrder?: number | null;
};

export type ScoreCategoryFinding = {
  id: ScoreCategoryItem["id"];
  inspectionId: ScoreCategoryItem["inspectionId"];
  category: string;
  subcategory: string | null;
  question: string;
  /** Keep the source answer; only the counters group null under onbekend. */
  answer: ScoreItemAnswer | null;
  notes: string | null;
};

export type ScoreCategoryOverview = {
  categoryKey: ScoreCategoryKey;
  label: string;
  /** No items means unknown, never an inferred good result or deficiency. */
  status: "onbekend" | "beschikbaar";
  total: number;
  counts: Record<ScoreItemAnswer, number>;
  findings: ScoreCategoryFinding[];
  moreCount: number;
};

const CATEGORY_ALIASES: Record<ScoreCategoryKey, readonly string[]> = {
  installaties: ["installaties"],
  bouwkundig: ["bouwkundig"],
  veiligheid: ["veiligheid"],
  vochtventilatie: [
    "vochtventilatie",
    "vocht ventilatie",
    "vocht & ventilatie",
    "vocht en ventilatie",
    "vocht/ventilatie",
    "vocht / ventilatie",
    "vocht",
  ],
  energie: ["energie"],
};

const ANSWER_PRIORITY: Record<ScoreItemAnswer, number> = {
  urgent: 0,
  aandacht: 1,
  onbekend: 2,
  goed: 3,
  nvt: 4,
};

function normalizeCategory(category: string): string {
  return category.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
}

function itemOrder(item: ScoreCategoryItem): number {
  return typeof item.sortOrder === "number" && Number.isFinite(item.sortOrder)
    ? item.sortOrder
    : Number.POSITIVE_INFINITY;
}

/**
 * Summarize actual items for exactly one inspection and one explicit category alias.
 * Does not calculate a score, infer defects, generate advice, or mutate the input.
 * Findings are source strings, not HTML: consumers must render/escape them as text.
 * Priority comes before sortOrder; source order resolves ties deterministically.
 */
export function buildScoreCategoryOverview({
  inspectionId,
  categoryKey,
  items,
}: {
  inspectionId: ScoreCategoryItem["inspectionId"];
  categoryKey: ScoreCategoryKey;
  items: readonly ScoreCategoryItem[];
}): ScoreCategoryOverview {
  const category = SCORE_CATEGORIES.find((entry) => entry.key === categoryKey);
  if (!category) throw new Error("Unknown score category");

  // Scope by strict inspection identity before touching any category data.
  const scopedItems = items.filter((item) => item.inspectionId === inspectionId);
  const matchedItems = scopedItems.filter((item) =>
    CATEGORY_ALIASES[categoryKey].includes(normalizeCategory(item.category)),
  );
  const counts: ScoreCategoryOverview["counts"] = {
    goed: 0,
    aandacht: 0,
    urgent: 0,
    onbekend: 0,
    nvt: 0,
  };
  for (const item of matchedItems) counts[item.answer ?? "onbekend"] += 1;

  const orderedItems = matchedItems
    .map((item, index) => ({ item, index }))
    .sort((left, right) => {
      const priorityDifference =
        ANSWER_PRIORITY[left.item.answer ?? "onbekend"] -
        ANSWER_PRIORITY[right.item.answer ?? "onbekend"];
      if (priorityDifference !== 0) return priorityDifference;
      const leftOrder = itemOrder(left.item);
      const rightOrder = itemOrder(right.item);
      return leftOrder === rightOrder ? left.index - right.index : leftOrder - rightOrder;
    });

  const findings = orderedItems.slice(0, 3).map(({ item }): ScoreCategoryFinding => ({
    id: item.id,
    inspectionId: item.inspectionId,
    category: item.category,
    subcategory: item.subcategory ?? null,
    question: item.question,
    answer: item.answer,
    notes: item.notes ?? null,
  }));

  return {
    categoryKey,
    label: category.label,
    status: matchedItems.length === 0 ? "onbekend" : "beschikbaar",
    total: matchedItems.length,
    counts,
    findings,
    moreCount: matchedItems.length - findings.length,
  };
}
