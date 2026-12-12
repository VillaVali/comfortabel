import { describe, expect, it } from "vitest";
import { CREDIT_PRICES, MONTHLY_CREDIT_ALLOWANCE, MONTHLY_CREDIT_ALLOWANCE_BY_TIER, creditPeriodKey, isIntroPeriod } from "../shared/credits";

describe("MATI credit policy", () => {
  it("uses the agreed credit prices", () => {
    expect(CREDIT_PRICES.mati_standard).toBe(2);
    expect(CREDIT_PRICES.mati_extended).toBe(4);
    expect(CREDIT_PRICES.email_reminder).toBe(1);
  });

  it("publishes the agreed monthly allowance per tier", () => {
    expect(MONTHLY_CREDIT_ALLOWANCE_BY_TIER).toEqual({ free: 2, digital: 10, basis: 50, plus: 90, premium: 130 });
    expect(MONTHLY_CREDIT_ALLOWANCE).toBe(10);
    expect(creditPeriodKey(new Date("2027-01-15T12:00:00Z"))).toBe("2027-01");
  });

  it("recognises the temporary introductory period without changing production gates", () => {
    expect(isIntroPeriod(new Date("2026-12-31T23:59:59Z"))).toBe(true);
    expect(isIntroPeriod(new Date("2027-01-01T00:00:00Z"))).toBe(false);
  });
});
