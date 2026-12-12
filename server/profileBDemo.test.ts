import { describe, expect, it } from "vitest";
import { getProfileBDemoJourney } from "./profileBDemo";

describe("Profile B internal synthetic demo", () => {
  it("contains the six fixed journey stages without a customer, property or provider side effect", () => {
    const demo = getProfileBDemoJourney();

    expect(demo.profile).toBe("B_internal_synthetic_demo");
    expect(demo.sourceData).toBe("none");
    expect(demo.accountCreated).toBe(false);
    expect(demo.activePropertyChanged).toBe(false);
    expect(demo.providerCalls).toBe(0);
    expect(demo.stages.map((stage) => stage.id)).toEqual([
      "account", "mijn_huis", "woningpaspoort", "yepi", "mati", "onderhoudsadvies",
    ]);
  });

  it("labels MATI as blocked and all required external capabilities as closed", () => {
    const demo = getProfileBDemoJourney();
    const mati = demo.stages.find((stage) => stage.id === "mati");

    expect(mati?.truth).toBe("geblokkeerd");
    expect(mati?.output).toContain("Providercall: 0");
    expect(demo.gates.length).toBeGreaterThan(0);
    expect(demo.gates.every((gate) => gate.open === false)).toBe(true);
  });
});
