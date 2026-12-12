export const DUTCH_MAINLAND_PROVINCES = [
  "Drenthe",
  "Flevoland",
  "Friesland",
  "Gelderland",
  "Groningen",
  "Limburg",
  "Noord-Brabant",
  "Noord-Holland",
  "Overijssel",
  "Utrecht",
  "Zeeland",
  "Zuid-Holland",
] as const;

export type DutchMainlandProvince = (typeof DUTCH_MAINLAND_PROVINCES)[number];

export const STANDARD_SERVICE_AREA_TEXT = "Het standaardwerkgebied voor de Nulmeting en de fysieke dienstverlening binnen Basis, Plus en Premium is het Nederlandse vasteland in alle twaalf provincies van Europees Nederland. Het Caribische deel van Nederland en locaties zonder vaste wegverbinding met het Nederlandse vasteland vallen niet onder het standaardwerkgebied. Voor de in Basis, Plus en Premium inbegrepen onderhoudsbezoeken zijn de reguliere reis- en voorrijkosten binnen dit werkgebied bij de abonnementsprijs inbegrepen; er geldt geen afzonderlijke kilometergrens. Voor afzonderlijk geboekte Nulmetingen en extra werkzaamheden gelden de bij de bestelling vooraf overeengekomen tarieven. Dienstverlening buiten het standaardwerkgebied is uitsluitend mogelijk na afzonderlijke schriftelijke afspraak." as const;

export type ServiceAreaAddress = {
  postalCode?: string | null;
  countryCode?: string | null;
  province?: string | null;
  /** Alleen door een gecontroleerde bron/fixture te zetten; niet door de publieke klantinvoer. */
  hasFixedRoadConnection?: boolean;
};

export type ServiceAreaDecision = {
  inStandardArea: boolean;
  reason: "european_dutch_mainland" | "caribbean_netherlands" | "no_fixed_road_connection" | "outside_netherlands" | "unknown_address" | "written_exception";
};

const DUTCH_WADDEN_POSTAL_PREFIXES = [
  /^179[1-7]/, // Texel
  /^888[1-9]/, // Terschelling
  /^889[1-9]/, // Vlieland/Terschelling
  /^916[1-4]/, // Ameland
  /^9166/,    // Schiermonnikoog
] as const;

function normalizedPostalCode(postalCode: string | null | undefined): string {
  return String(postalCode ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function isCaribbeanNetherlands(address: ServiceAreaAddress): boolean {
  const country = String(address.countryCode ?? "NL").trim().toUpperCase();
  return ["BQ", "BES", "BONAIRE", "SABA", "SINT_EUSTATIUS", "CARIBISCH_NEDERLAND"].includes(country);
}

function hasKnownNoFixedRoadConnection(address: ServiceAreaAddress): boolean {
  if (address.hasFixedRoadConnection === true) return false;
  const postalCode = normalizedPostalCode(address.postalCode);
  return DUTCH_WADDEN_POSTAL_PREFIXES.some((prefix) => prefix.test(postalCode));
}

export function decideServiceArea(address: ServiceAreaAddress, writtenAgreementConfirmed = false): ServiceAreaDecision {
  if (writtenAgreementConfirmed) return { inStandardArea: true, reason: "written_exception" };
  if (isCaribbeanNetherlands(address)) return { inStandardArea: false, reason: "caribbean_netherlands" };
  const country = String(address.countryCode ?? "NL").trim().toUpperCase();
  if (country !== "NL") return { inStandardArea: false, reason: "outside_netherlands" };
  const postalCode = normalizedPostalCode(address.postalCode);
  if (!/^\d{4}[A-Z]{2}$/.test(postalCode)) return { inStandardArea: false, reason: "unknown_address" };
  if (hasKnownNoFixedRoadConnection(address)) return { inStandardArea: false, reason: "no_fixed_road_connection" };
  if (address.province && !DUTCH_MAINLAND_PROVINCES.includes(address.province as DutchMainlandProvince)) {
    return { inStandardArea: false, reason: "outside_netherlands" };
  }
  return { inStandardArea: true, reason: "european_dutch_mainland" };
}

export function isPhysicalServiceAreaAllowed(address: ServiceAreaAddress, writtenAgreementConfirmed = false): boolean {
  return decideServiceArea(address, writtenAgreementConfirmed).inStandardArea;
}

export function serviceAreaUserMessage(decision: ServiceAreaDecision): string {
  if (decision.inStandardArea) return "";
  if (decision.reason === "no_fixed_road_connection" || decision.reason === "caribbean_netherlands") {
    return "Dit adres valt buiten het standaardwerkgebied. Dienstverlening is alleen mogelijk na een afzonderlijke schriftelijke afspraak.";
  }
  return "Dit adres valt buiten het standaardwerkgebied. Dienstverlening is alleen mogelijk na een afzonderlijke schriftelijke afspraak.";
}
