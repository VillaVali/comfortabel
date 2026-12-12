import { describe, expect, it } from "vitest";
import { validateInspectionPhotoContext } from "../shared/inspectionPhotoRules";

describe("inspectiegebonden fotocontext", () => {
  it("staat een algemeen document zonder inspectiecontext toe", () => {
    expect(validateInspectionPhotoContext({ type: "foto" })).toBeNull();
  });

  it("vereist inspectie én inspectieonderdeel voor een contextuele foto", () => {
    expect(validateInspectionPhotoContext({ type: "foto", inspectionId: 12 })).toContain("inspectie als het inspectieonderdeel");
    expect(validateInspectionPhotoContext({ type: "foto", inspectionItemId: 34 })).toContain("inspectie als het inspectieonderdeel");
  });

  it("weigert een niet-foto of ongeldige identifiers als inspectiecontext", () => {
    expect(validateInspectionPhotoContext({ type: "rapport", inspectionId: 12, inspectionItemId: 34 })).toContain("Alleen een foto");
    expect(validateInspectionPhotoContext({ type: "foto", inspectionId: "x", inspectionItemId: 34 })).toContain("ongeldig");
  });

  it("accepteert een geldige fotoverwijzing; de server controleert vervolgens de woningrelatie", () => {
    expect(validateInspectionPhotoContext({ type: "foto", inspectionId: 12, inspectionItemId: 34 })).toBeNull();
  });
});
