import { describe, expect, it } from "vitest";
import {
  getMoneybirdCatalogItem,
  MONEYBIRD_CATALOG,
  MONEYBIRD_CATALOG_ITEMS,
} from "../shared/moneybirdCatalog";

describe("local Moneybird catalog mapping", () => {
  it("contains exactly the five controlled catalog products as text IDs", () => {
    expect(MONEYBIRD_CATALOG_ITEMS.map(item => item.key)).toEqual([
      "nulmeting",
      "digital",
      "basis",
      "plus",
      "premium",
    ]);
    expect(MONEYBIRD_CATALOG_ITEMS.map(item => item.providerProductId)).toEqual([
      "504434176676595157",
      "504434231476225636",
      "504727822887028032",
      "504727852087772976",
      "504727899957364071",
    ]);
    expect(MONEYBIRD_CATALOG_ITEMS.every(item => /^\d+$/.test(item.providerProductId))).toBe(true);
  });

  it("keeps provider product IDs unique", () => {
    const ids = MONEYBIRD_CATALOG_ITEMS.map(item => item.providerProductId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("maps one-time and monthly frequencies explicitly", () => {
    expect(getMoneybirdCatalogItem("nulmeting").frequency).toBe("one_time");
    expect(MONEYBIRD_CATALOG_ITEMS.filter(item => item.frequency === "monthly").map(item => item.key)).toEqual([
      "digital",
      "basis",
      "plus",
      "premium",
    ]);
  });

  it("matches the inclusive consumer prices", () => {
    expect(Object.fromEntries(MONEYBIRD_CATALOG_ITEMS.map(item => [item.key, item.priceInclVatEur]))).toEqual({
      nulmeting: 99,
      digital: 9.95,
      basis: 49,
      plus: 89,
      premium: 129,
    });
  });

  it("does not alter the active provider route contract", () => {
    expect(MONEYBIRD_CATALOG.digital.providerProductId).toBe("504434231476225636");
    expect(MONEYBIRD_CATALOG.digital.key).toBe("digital");
    expect(MONEYBIRD_CATALOG.digital.frequency).toBe("monthly");
  });
});
