export type InspectionWithInternalNotes = {
  internalNotes?: string | null;
  [key: string]: unknown;
};

/**
 * Return an inspection record that is safe to expose to a customer.
 * Internal operational notes are intentionally omitted, not blanked.
 */
export function toClientInspection<T extends InspectionWithInternalNotes>(inspection: T): Omit<T, "internalNotes"> {
  const { internalNotes: _internalNotes, ...clientInspection } = inspection;
  return clientInspection;
}
