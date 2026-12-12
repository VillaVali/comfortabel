import { describe, expect, it } from "vitest";
import { safeLoginReturn } from "../shared/loginReturn";
import { checkoutThanksUrl, makeCheckoutReturnMarker, parseCheckoutPropertyId, readCheckoutReturnMarker } from "../client/src/lib/moneybirdReturn";

const now = 1800000000000;

describe("Moneybird return — navigation hints are not payment proof", () => {
  it.each(["1", "810001", "9007199254740991"])("accepts positive safe property ID %s", value => {
    expect(parseCheckoutPropertyId(value)).toBe(Number(value));
  });
  it.each([undefined, null, "", "0", "-1", "1.1", "1e4", "01", " 1", "1 ", "Infinity", "9007199254740992", "1&paid=true"])("rejects invalid property ID %s", value => {
    expect(parseCheckoutPropertyId(value)).toBeNull();
  });
  it("builds only an exact local thank-you URL", () => {
    expect(checkoutThanksUrl(810001)).toBe("/abonnementen/bedankt?woning=810001");
    expect(checkoutThanksUrl(NaN)).toBe("/abonnementen/bedankt");
    expect(checkoutThanksUrl(-1)).toBe("/abonnementen/bedankt");
  });
  it("accepts a fresh marker for the exact current user only", () => {
    const marker = makeCheckoutReturnMarker(11, 22, now);
    expect(readCheckoutReturnMarker(marker, 11, now + 10)).toBe(22);
    expect(readCheckoutReturnMarker(marker, 12, now + 10)).toBeNull();
    expect(readCheckoutReturnMarker(marker, 11, now - 1)).toBeNull();
    expect(readCheckoutReturnMarker(marker, 11, now + 2 * 60 * 60 * 1000 + 1)).toBeNull();
  });
  it.each([null, "broken", "{}", "[]", "true", '{"userId":11,"propertyId":22}', '{"userId":11,"propertyId":-1,"createdAt":1800000000000}'])("ignores malformed marker %s", marker => {
    expect(readCheckoutReturnMarker(marker, 11, now)).toBeNull();
  });
  it.each(["/abonnementen/bedankt", "/abonnementen/bedankt?woning=810001"])("preserves exact login return %s", path => {
    expect(safeLoginReturn(path)).toBe(path);
  });
  it.each([
    "https://evil.example/abonnementen/bedankt", "//evil.example/abonnementen/bedankt", "/\\evil.example",
    "/abonnementen/bedankt/", "/abonnementen/bedankt?paid=true", "/abonnementen/bedankt?woning=0",
    "/abonnementen/bedankt?woning=01", "/abonnementen/bedankt?woning=9007199254740992",
    "/abonnementen/bedankt?woning=1&next=https://evil.example", "/abonnementen/bedankt?woning=1#woning=2",
    "/abonnementen/bedankt\n", "/abonnementen/bedankt%0A", "/admin", "/abonnementen",
  ])("rejects unsafe or unrelated login return %s", path => {
    expect(safeLoginReturn(path)).toBeNull();
  });
  it("keeps the pre-existing inspection-dossier login allowlist", () => {
    expect(safeLoginReturn("/mijn/woning/13/inspecties/7?bevinding=V1")).toBe("/mijn/woning/13/inspecties/7?bevinding=V1");
    expect(safeLoginReturn("/mijn/woning/13/inspecties/7?next=https://evil.example")).toBeNull();
  });
});
