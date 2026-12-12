export interface AddressLookupState<TCandidate = unknown> {
  candidates: TCandidate[];
  selected: TCandidate | null;
  sourceConfirmed: boolean;
}

/** Valid Dutch postal code: 4 digits (first non-zero) + 2 letters, spacing/casing ignored. */
export function isValidDutchPostalCode(raw: string): boolean {
  const cleaned = String(raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return /^[1-9]\d{3}[A-Z]{2}$/.test(cleaned);
}

export function isValidHouseNumber(raw: string): boolean {
  return /^[1-9][0-9]{0,4}$/.test(String(raw ?? "").trim());
}

/** Reset provenance before every lookup, including invalid input and upstream failures. */
export function resetAddressLookupState<TCandidate>(): AddressLookupState<TCandidate> {
  return { candidates: [], selected: null, sourceConfirmed: false };
}

export function canLookupAddress(postalCode: string, houseNumber: string): boolean {
  return isValidDutchPostalCode(postalCode) && isValidHouseNumber(houseNumber);
}
