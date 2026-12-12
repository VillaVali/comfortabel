/**
 * Local declarative catalog only.
 *
 * These IDs are intentionally not read by the Moneybird webhook or checkout
 * adapter. They document the controlled catalog mapping for release review and
 * remain separate from sandbox credentials, URLs and feature flags.
 */
export type MoneybirdCatalogKey = "nulmeting" | "digital" | "basis" | "plus" | "premium";
export type MoneybirdCatalogFrequency = "one_time" | "monthly";

export type MoneybirdCatalogItem = {
  readonly key: MoneybirdCatalogKey;
  readonly label: string;
  readonly providerProductId: string;
  readonly priceInclVatEur: number;
  readonly frequency: MoneybirdCatalogFrequency;
};

export const MONEYBIRD_CATALOG: Readonly<Record<MoneybirdCatalogKey, MoneybirdCatalogItem>> = {
  nulmeting: {
    key: "nulmeting",
    label: "Nulmeting",
    providerProductId: "504434176676595157",
    priceInclVatEur: 99,
    frequency: "one_time",
  },
  digital: {
    key: "digital",
    label: "Digitaal Premium",
    providerProductId: "504434231476225636",
    priceInclVatEur: 9.95,
    frequency: "monthly",
  },
  basis: {
    key: "basis",
    label: "Basis",
    providerProductId: "504727822887028032",
    priceInclVatEur: 49,
    frequency: "monthly",
  },
  plus: {
    key: "plus",
    label: "Plus",
    providerProductId: "504727852087772976",
    priceInclVatEur: 89,
    frequency: "monthly",
  },
  premium: {
    key: "premium",
    label: "Premium",
    providerProductId: "504727899957364071",
    priceInclVatEur: 129,
    frequency: "monthly",
  },
} as const;

export const MONEYBIRD_CATALOG_ITEMS = Object.freeze(Object.values(MONEYBIRD_CATALOG));

/** Official public Moneybird checkout pages verified for the commercial release. */
export const MONEYBIRD_CHECKOUT_URLS = Object.freeze({
  digitalMonthly: "https://mnbrd.com/s/r5K2ADBw35wA",
  digitalOneTime: "https://mnbrd.com/p/MXb6gnkAPexx",
});

export function getMoneybirdCatalogItem(key: MoneybirdCatalogKey): MoneybirdCatalogItem {
  return MONEYBIRD_CATALOG[key];
}
