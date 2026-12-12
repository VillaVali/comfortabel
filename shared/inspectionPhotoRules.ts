export type InspectionPhotoContextInput = {
  type?: string | null;
  inspectionId?: string | number | null;
  inspectionItemId?: string | number | null;
};

/**
 * A contextual inspection photo is only valid when it identifies both the
 * inspection and one checklist item. A general document remains supported.
 */
export function validateInspectionPhotoContext(input: InspectionPhotoContextInput): string | null {
  const hasInspectionId = input.inspectionId !== undefined && input.inspectionId !== null && input.inspectionId !== "";
  const hasInspectionItemId = input.inspectionItemId !== undefined && input.inspectionItemId !== null && input.inspectionItemId !== "";

  if (!hasInspectionId && !hasInspectionItemId) return null;
  if (input.type !== "foto") return "Alleen een foto kan aan een inspectieonderdeel worden gekoppeld.";
  if (!hasInspectionId || !hasInspectionItemId) return "Kies zowel de inspectie als het inspectieonderdeel voor deze foto.";

  const inspectionId = Number(input.inspectionId);
  const inspectionItemId = Number(input.inspectionItemId);
  if (!Number.isInteger(inspectionId) || inspectionId <= 0 || !Number.isInteger(inspectionItemId) || inspectionItemId <= 0) {
    return "De inspectie- en onderdeelverwijzing voor deze foto is ongeldig.";
  }
  return null;
}
