import { describe, expect, it } from "vitest";
import {
  canLookupAddress,
  isValidDutchPostalCode,
  isValidHouseNumber,
  resetAddressLookupState,
} from "../shared/addressValidation";

describe("address-first lookup validation", () => {
  it("accepts Dutch postal codes with spacing and casing differences", () => {
    expect(isValidDutchPostalCode("1507 XW")).toBe(true);
    expect(isValidDutchPostalCode("1507xw")).toBe(true);
  });

  it("rejects invalid postal codes and house numbers", () => {
    expect(isValidDutchPostalCode("0000 AA")).toBe(false);
    expect(isValidDutchPostalCode("1507 X")).toBe(false);
    expect(isValidHouseNumber("0")).toBe(false);
    expect(isValidHouseNumber("21A")).toBe(false);
  });

  it("only permits lookup with both valid address inputs", () => {
    expect(canLookupAddress("1507 XW", "21")).toBe(true);
    expect(canLookupAddress("1507 XW", "")).toBe(false);
    expect(canLookupAddress("", "21")).toBe(false);
  });

  it("clears candidates, selection and confirmation before a new attempt", () => {
    expect(resetAddressLookupState()).toEqual({
      candidates: [],
      selected: null,
      sourceConfirmed: false,
    });
  });
});
