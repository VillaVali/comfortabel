import { describe, expect, it } from "vitest";
import {
  SCORE_CATEGORIES,
  buildScoreCategoryOverview,
  type ScoreCategoryItem,
  type ScoreCategoryKey,
} from "../shared/inspectionScoreDetails";

function item(overrides: Partial<ScoreCategoryItem> = {}): ScoreCategoryItem {
  return {
    id: 1,
    inspectionId: 42,
    category: "Installaties",
    question: "Bronvraag over installatie",
    answer: "goed",
    ...overrides,
  };
}

function overview(items: readonly ScoreCategoryItem[], categoryKey: ScoreCategoryKey = "installaties") {
  return buildScoreCategoryOverview({ inspectionId: 42, categoryKey, items });
}

const EMPTY_COUNTS = { goed: 0, aandacht: 0, urgent: 0, onbekend: 0, nvt: 0 };

describe("inspection score category details (pure source overview)", () => {
  it("exports the five canonical keys, labels and existing score fields", () => {
    expect(SCORE_CATEGORIES).toEqual([
      { key: "installaties", label: "Installaties", scoreField: "scoreInstallaties" },
      { key: "bouwkundig", label: "Bouwkundig", scoreField: "scoreBouwkundig" },
      { key: "veiligheid", label: "Veiligheid", scoreField: "scoreVeiligheid" },
      { key: "vochtventilatie", label: "Vocht & Ventilatie", scoreField: "scoreVochtVentilatie" },
      { key: "energie", label: "Energie", scoreField: "scoreEnergie" },
    ]);
  });

  it.each(SCORE_CATEGORIES)("selects only $label from all five categories", ({ key, label }) => {
    const items = SCORE_CATEGORIES.map((category, index) => item({
      id: index + 1,
      category: category.label,
      question: `Bronvraag ${category.label}`,
    }));
    const result = overview(items, key);
    expect(result).toMatchObject({
      categoryKey: key,
      label,
      status: "beschikbaar",
      total: 1,
      counts: { ...EMPTY_COUNTS, goed: 1 },
      moreCount: 0,
    });
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].question).toBe(`Bronvraag ${label}`);
  });

  it.each([
    "Vocht & Ventilatie",
    "Vocht en Ventilatie",
    "Vocht & ventilatie",
    "Vocht",
    "vochtventilatie",
    "vocht ventilatie",
    "vocht/ventilatie",
    "vocht / ventilatie",
    "  VOCHT   en\tVentilatie  ",
  ])("accepts the explicit moisture alias %s", (category) => {
    expect(overview([item({ category })], "vochtventilatie").total).toBe(1);
  });

  it("normalizes case, surrounding whitespace and Unicode compatibility forms", () => {
    expect(overview([item({ category: "  ENERGIE \n" })], "energie").total).toBe(1);
    expect(overview([item({ category: "Ｅｎｅｒｇｉｅ" })], "energie").total).toBe(1);
  });

  it.each([
    ["installaties", "Installaties onderhoud"],
    ["bouwkundig", "Niet bouwkundig"],
    ["veiligheid", "Onveiligheid"],
    ["vochtventilatie", "Vochtproblemen"],
    ["vochtventilatie", "Ventilatieadvies"],
    ["vochtventilatie", "Vocht & Ventilatie extra"],
    ["energie", "Energiebesparing"],
    ["energie", "Niet energie"],
  ] as const)("does not substring-classify %s / %s", (categoryKey, category) => {
    expect(overview([item({ category })], categoryKey)).toMatchObject({
      status: "onbekend", total: 0, counts: EMPTY_COUNTS, findings: [], moreCount: 0,
    });
  });

  it("does not classify by subcategory, question or notes", () => {
    const result = overview([item({
      category: "Overig",
      subcategory: "Installaties",
      question: "Installaties",
      notes: "Installaties",
      answer: "urgent",
    })]);
    expect(result.total).toBe(0);
    expect(result.counts.urgent).toBe(0);
  });

  it("excludes other inspections and does not coerce string identities", () => {
    const result = overview([
      item({ id: 1, inspectionId: 43, answer: "urgent" }),
      item({ id: 2, inspectionId: "42", answer: "aandacht" }),
      item({ id: 3, inspectionId: 42, answer: "goed" }),
    ]);
    expect(result.total).toBe(1);
    expect(result.counts).toEqual({ ...EMPTY_COUNTS, goed: 1 });
    expect(result.findings.map((finding) => finding.id)).toEqual([3]);
    const stringResult = buildScoreCategoryOverview({
      inspectionId: "42",
      categoryKey: "installaties",
      items: [item({ inspectionId: "42" }), item({ id: 2, inspectionId: 42 })],
    });
    expect(stringResult.total).toBe(1);
    expect(stringResult.findings[0].inspectionId).toBe("42");
  });

  it("scopes the inspection before even reading a foreign category", () => {
    const foreign = item({ inspectionId: 99 });
    Object.defineProperty(foreign, "category", {
      get() { throw new Error("Foreign inspection category must not be accessed"); },
    });
    expect(overview([foreign, item()]).total).toBe(1);
  });

  it("counts every actual answer and groups null as unknown without changing source answers", () => {
    const answers = ["goed", "aandacht", "urgent", "onbekend", "nvt", null] as const;
    const result = overview(answers.map((answer, index) => item({ id: index, answer })));
    expect(result.total).toBe(6);
    expect(result.counts).toEqual({ goed: 1, aandacht: 1, urgent: 1, onbekend: 2, nvt: 1 });
    expect(Object.values(result.counts).reduce((sum, count) => sum + count, 0)).toBe(result.total);
    expect(result.moreCount).toBe(3);
    expect(overview([item({ answer: null })]).findings[0].answer).toBeNull();
    expect(overview([item({ answer: "onbekend" })]).findings[0].answer).toBe("onbekend");
  });

  it("does not infer deficiencies from missing or unknown observations", () => {
    const empty = overview([]);
    expect(empty).toEqual({
      categoryKey: "installaties", label: "Installaties", status: "onbekend",
      total: 0, counts: EMPTY_COUNTS, findings: [], moreCount: 0,
    });
    const unknown = overview([item({ answer: null }), item({ id: 2, answer: "onbekend" })]);
    expect(unknown.counts).toEqual({ ...EMPTY_COUNTS, onbekend: 2 });
    expect(unknown.findings.map((finding) => finding.answer)).toEqual([null, "onbekend"]);
    expect(empty).not.toHaveProperty("score");
    expect(unknown).not.toHaveProperty("score");
    expect(unknown.findings.every((finding) => !Object.hasOwn(finding, "advice"))).toBe(true);
  });

  it("prioritizes urgent, attention, unknown before good and not applicable, regardless of sortOrder", () => {
    const result = overview([
      item({ id: 1, answer: "nvt", sortOrder: -20 }),
      item({ id: 2, answer: "goed", sortOrder: -10 }),
      item({ id: 3, answer: "onbekend", sortOrder: 0 }),
      item({ id: 4, answer: "aandacht", sortOrder: 20 }),
      item({ id: 5, answer: "urgent", sortOrder: 100 }),
    ]);
    expect(result.findings.map((finding) => finding.answer)).toEqual(["urgent", "aandacht", "onbekend"]);
    expect(result.findings.map((finding) => finding.id)).toEqual([5, 4, 3]);
    expect(result.moreCount).toBe(2);
    expect(overview([
      item({ id: 1, answer: "nvt" }), item({ id: 2, answer: "goed" }), item({ id: 3, answer: null }),
    ]).findings.map((finding) => finding.answer)).toEqual([null, "goed", "nvt"]);
  });

  it("orders equal priority by sortOrder then source order, with missing order last", () => {
    const result = overview([
      item({ id: 1, answer: "urgent" }),
      item({ id: 2, answer: "urgent", sortOrder: 5 }),
      item({ id: 3, answer: "urgent", sortOrder: 1 }),
      item({ id: 4, answer: "urgent", sortOrder: 1 }),
      item({ id: 5, answer: "urgent", sortOrder: null }),
    ]);
    expect(result.findings.map((finding) => finding.id)).toEqual([3, 4, 2]);
    expect(result.moreCount).toBe(2);
    expect(overview([item({ id: 2 }), item({ id: 1 })]).findings.map((finding) => finding.id)).toEqual([2, 1]);
  });

  it.each([0, 1, 2, 3, 4, 8])("caps findings at three without losing counts for %i items", (length) => {
    const result = overview(Array.from({ length }, (_, index) => item({ id: index })));
    expect(result.total).toBe(length);
    expect(result.counts.goed).toBe(length);
    expect(result.findings).toHaveLength(Math.min(3, length));
    expect(result.moreCount).toBe(Math.max(0, length - 3));
    expect(result.findings.length + result.moreCount).toBe(result.total);
  });

  it("preserves frozen source data, source wording and returns detached findings", () => {
    const source = [
      item({ id: 1, question: "  Letterlijke bronvraag?  ", answer: "goed", notes: "\nBronnotitie\n", sortOrder: 2 }),
      item({ id: 2, question: "Urgente bronvraag", answer: "urgent", subcategory: "CV", sortOrder: 1 }),
    ];
    const before = structuredClone(source);
    source.forEach(Object.freeze);
    Object.freeze(source);
    const result = overview(source);
    expect(source).toEqual(before);
    expect(result.findings[0]).toEqual({
      id: 2, inspectionId: 42, category: "Installaties", subcategory: "CV",
      question: "Urgente bronvraag", answer: "urgent", notes: null,
    });
    expect(result.findings[1].question).toBe("  Letterlijke bronvraag?  ");
    expect(result.findings[1].notes).toBe("\nBronnotitie\n");
    result.findings[0].question = "Gewijzigde kopie";
    result.counts.urgent = 99;
    expect(source).toEqual(before);
    expect(overview(source).counts.urgent).toBe(1);
  });

  it("keeps HTML and script-looking content as literal source strings, never rendering it", () => {
    const question = '<img src=x onerror="globalThis.__scoreExecuted = true">';
    const notes = '<script>globalThis.__scoreExecuted = true</script><b>bronnotitie</b>';
    const result = overview([item({ question, notes, answer: "aandacht" })]);
    expect(result.findings[0].question).toBe(question);
    expect(result.findings[0].notes).toBe(notes);
    expect(typeof result.findings[0].question).toBe("string");
    expect(typeof result.findings[0].notes).toBe("string");
    expect(result.findings[0]).not.toHaveProperty("html");
    expect(result.findings[0]).not.toHaveProperty("dangerouslySetInnerHTML");
    expect(Object.hasOwn(globalThis, "__scoreExecuted")).toBe(false);
    expect(overview([item({ category: "<b>Installaties</b>" })]).total).toBe(0);
  });
});
