import { describe, expect, it } from "vitest";
import { getTs4PropertyRoutes } from "../shared/ts4Dashboard";

describe("TS4 dashboard routes", () => {
  it("routes a single-property resident to the existing maintenance and Mati flows", () => {
    expect(getTs4PropertyRoutes(42)).toEqual({
      ahead: "/mijn/woning/42?tab=onderhoud",
      mati: "/mijn/woning/42/huismeester",
      passport: "/mijn/woning/42",
      arrange: "mailto:info@mijncomfortabel.nl?subject=Vervolgstap%20voor%20mijn%20woning",
      needsPropertySelection: false,
    });
  });

  it("requires property selection instead of guessing when no unique property is available", () => {
    const routes = getTs4PropertyRoutes();

    expect(routes.needsPropertySelection).toBe(true);
    expect(routes.ahead).toBe("#mijn-woningen");
    expect(routes.mati).toBe("#mijn-woningen");
    expect(routes.passport).toBe("#mijn-woningen");
  });
});
