import { describe, expect, it } from "vitest";
import { SUBSCRIPTION_PRICES } from "../shared/const";
import { DUTCH_MAINLAND_PROVINCES, decideServiceArea, isPhysicalServiceAreaAllowed } from "../shared/serviceArea";
import { PLATFORM_TERMS_V13_BODY, PLATFORM_TERMS_V13_VERSION } from "../shared/platformTermsV13";

describe("consumentenvoorwaarden v1.3 servicegebied", () => {
  it("accepts synthetic mainland addresses in all twelve provinces", () => {
    for (const [index, province] of DUTCH_MAINLAND_PROVINCES.entries()) {
      const decision = decideServiceArea({
        province,
        postalCode: `${1000 + index} AA`,
        countryCode: "NL",
      });
      expect(decision, province).toEqual({ inStandardArea: true, reason: "european_dutch_mainland" });
    }
  });

  it("accepts a synthetic island location only when a fixed road connection is explicitly known", () => {
    expect(decideServiceArea({ postalCode: "1791 AA", countryCode: "NL" })).toMatchObject({
      inStandardArea: false,
      reason: "no_fixed_road_connection",
    });
    expect(decideServiceArea({ postalCode: "1791 AA", countryCode: "NL", hasFixedRoadConnection: true })).toMatchObject({
      inStandardArea: true,
      reason: "european_dutch_mainland",
    });
  });

  it("rejects Caribbean Netherlands and outside-area addresses without a written agreement", () => {
    expect(isPhysicalServiceAreaAllowed({ postalCode: "0000 AA", countryCode: "BQ" })).toBe(false);
    expect(isPhysicalServiceAreaAllowed({ postalCode: "1791 AA", countryCode: "NL" })).toBe(false);
  });

  it("allows an explicitly confirmed written exception without changing the standard area", () => {
    expect(decideServiceArea({ postalCode: "1791 AA", countryCode: "NL" }, true)).toEqual({
      inStandardArea: true,
      reason: "written_exception",
    });
  });

  it("has no separate 25 km rule and keeps Digitaal pricing unchanged", () => {
    expect(SUBSCRIPTION_PRICES).toMatchObject({ digital: 9.95, basis: 49, plus: 89, premium: 129 });
    expect(PLATFORM_TERMS_V13_VERSION).toBe("consumer-terms-2026-11-25-v1.3");
    const source = PLATFORM_TERMS_V13_BODY.join("\n");
    expect(source).toContain("€ 99 eenmalig");
    expect(source).toContain("€ 9,95 / maand");
    expect(source).toContain("€ 49 / maand");
    expect(source).toContain("€ 89 / maand");
    expect(source).toContain("€ 129 / maand");
    expect(source).toContain("in alle twaalf provincies van Europees Nederland");
    expect(source).toContain("er geldt geen afzonderlijke kilometergrens");
    expect(source).toContain("reguliere reis- en voorrijkosten binnen dit werkgebied bij de abonnementsprijs inbegrepen");
    expect(source).toContain("uitsluitend mogelijk na afzonderlijke schriftelijke afspraak");
    expect(source).not.toMatch(/25\s*km/i);
  });
});
