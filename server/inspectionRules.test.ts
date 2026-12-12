import { describe, expect, it } from "vitest";
import {
  canCreateZeroMeasurement,
  getInspectionSectionLabel,
  getInspectionTabLabel,
  hasCompletedZeroMeasurement,
} from "../shared/inspectionRules";
import { toClientInspection } from "../shared/inspectionVisibility";
import { GRADE_DESCRIPTIONS } from "../shared/scoreCopy";
import { GRADE_LABELS } from "../shared/const";

describe("inspection rules", () => {
  it("keeps the initial tab label until the zero measurement is finalized", () => {
    expect(getInspectionTabLabel([])).toBe("0-meting");
    expect(getInspectionTabLabel([{ type: "nulmeting", status: "concept" }])).toBe("0-meting");
    expect(hasCompletedZeroMeasurement([{ type: "nulmeting", status: "concept" }])).toBe(false);
  });

  it("uses the combined admin section label before completion and Inspecties afterwards", () => {
    expect(getInspectionSectionLabel([])).toBe("0-meting & Inspecties");
    expect(getInspectionSectionLabel([{ type: "nulmeting", status: "concept" }])).toBe("0-meting & Inspecties");
    expect(getInspectionSectionLabel([{ type: "nulmeting", status: "afgerond" }])).toBe("Inspecties");
  });

  it("switches to Inspecties after a finalized zero measurement", () => {
    const inspections = [{ type: "nulmeting", status: "afgerond" }];
    expect(hasCompletedZeroMeasurement(inspections)).toBe(true);
    expect(getInspectionTabLabel(inspections)).toBe("Inspecties");
    expect(canCreateZeroMeasurement(inspections)).toBe(false);
  });

  it("allows follow-up inspection types without allowing another zero measurement", () => {
    const inspections = [
      { type: "nulmeting", status: "afgerond" },
      { type: "jaarlijks", status: "concept" },
      { type: "calamiteit", status: "afgerond" },
    ];
    expect(getInspectionTabLabel(inspections)).toBe("Inspecties");
    expect(canCreateZeroMeasurement(inspections)).toBe(false);
  });

  it("removes internal inspection notes from customer-visible records", () => {
    const clientRecord = toClientInspection({
      id: 180001,
      summary: "De klant geeft aan dat alles goed is.",
      internalNotes: "Interne observatie over deelname; niet voor klant.",
    });
    expect(clientRecord.summary).toBe("De klant geeft aan dat alles goed is.");
    expect("internalNotes" in clientRecord).toBe(false);
  });

  it("does not describe an A score as proof of good maintenance", () => {
    expect(GRADE_DESCRIPTIONS.A).toBe("Hoge score in deze inspectie");
    expect(GRADE_DESCRIPTIONS.A).not.toMatch(/onderhouden/i);
    expect(GRADE_LABELS.A).toBe("Hoge score in deze inspectie");
    expect(Object.values(GRADE_LABELS).join(" ")).not.toMatch(/onderhouden|risico|achterstallig/i);
  });
});
