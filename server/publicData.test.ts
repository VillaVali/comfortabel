import { describe, expect, it } from "vitest";
import { normalizePdokCandidate } from "./publicData";

describe("PDOK public-data address slice", () => {
  it("normalizes only the approved address/provenance fields", () => {
    const result = normalizePdokCandidate({
      id: "adr-123",
      weergavenaam: "Voorbeeldstraat 10, 1234 AB Voorbeeldstad",
      postcode: "1234 AB",
      huisnummer: 10,
      straatnaam: "Voorbeeldstraat",
      woonplaatsnaam: "Voorbeeldstad",
      gemeentenaam: "Voorbeeldgemeente",
      adresseerbaarobject_id: "bag-456",
      nummeraanduiding_id: "num-789",
      centroide_ll: "POINT (5 52)",
      geheimeWoningData: "must not pass through",
    });

    expect(result).toEqual({
      sourceId: "adr-123",
      displayName: "Voorbeeldstraat 10, 1234 AB Voorbeeldstad",
      postalCode: "1234 AB",
      houseNumber: 10,
      street: "Voorbeeldstraat",
      city: "Voorbeeldstad",
      municipality: "Voorbeeldgemeente",
      bagObjectId: "bag-456",
      numberDesignationId: "num-789",
      centroid: "POINT (5 52)",
      source: "PDOK Locatieserver v3.1",
    });
    expect(result).not.toHaveProperty("geheimeWoningData");
  });

  it("returns null for missing upstream optional values instead of inventing data", () => {
    const result = normalizePdokCandidate({ id: "adr-unknown", huisnummer: "not-a-number" });
    expect(result.sourceId).toBe("adr-unknown");
    expect(result.displayName).toBeNull();
    expect(result.houseNumber).toBeNull();
    expect(result.source).toBe("PDOK Locatieserver v3.1");
  });
});
