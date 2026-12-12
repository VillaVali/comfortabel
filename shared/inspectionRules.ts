export type InspectionStatusSummary = {
  type: string;
  status: string;
};

/** A zero measurement is complete only after the inspection itself is finalized. */
export function hasCompletedZeroMeasurement(inspections: InspectionStatusSummary[]): boolean {
  return inspections.some((inspection) => inspection.type === "nulmeting" && inspection.status === "afgerond");
}

export function getInspectionTabLabel(inspections: InspectionStatusSummary[]): "0-meting" | "Inspecties" {
  return hasCompletedZeroMeasurement(inspections) ? "Inspecties" : "0-meting";
}

export function getInspectionSectionLabel(inspections: InspectionStatusSummary[]): "0-meting & Inspecties" | "Inspecties" {
  return hasCompletedZeroMeasurement(inspections) ? "Inspecties" : "0-meting & Inspecties";
}

/** The initial measurement may be created once; follow-up inspection types remain available afterwards. */
export function canCreateZeroMeasurement(inspections: InspectionStatusSummary[]): boolean {
  return !inspections.some((inspection) => inspection.type === "nulmeting");
}
