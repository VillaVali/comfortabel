export const ADMIN_FEATURES = [
  "account_registration",
  "account_approval",
  "woningpaspoort",
  "document_storage",
  "mati_standard",
  "mati_extended",
  "reminders",
  "digital_subscription",
  "payments",
  "paid_ai",
] as const;

export type AdminFeatureKey = (typeof ADMIN_FEATURES)[number];

export const ADMIN_FEATURE_LABELS: Record<AdminFeatureKey, string> = {
  account_registration: "Nieuwe accountregistratie",
  account_approval: "Goedkeuring nieuwe accounts",
  woningpaspoort: "WoningPaspoort",
  document_storage: "Documenten en foto's",
  mati_standard: "MATI standaardvraag",
  mati_extended: "MATI uitgebreide analyse",
  reminders: "Herinneringen",
  digital_subscription: "Digitale abonnementen",
  payments: "Betaalfunctionaliteit",
  paid_ai: "Betaalde AI-functionaliteit",
};

export function isAdminFeatureKey(value: string): value is AdminFeatureKey {
  return (ADMIN_FEATURES as readonly string[]).includes(value);
}
