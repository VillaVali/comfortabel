export const CREDIT_PRICES = {
  mati_standard: 2,
  mati_extended: 4,
  email_reminder: 1,
  inspection_report_download: 4,
} as const;

export type CreditActionType = keyof typeof CREDIT_PRICES;
export type CreditTransactionType = "grant" | "reserve" | "commit" | "release" | "adjustment";

/** Canonieke zichtbare maandbundel per abonnement. */
export const MONTHLY_CREDIT_ALLOWANCE_BY_TIER = {
  free: 2,
  digital: 10,
  basis: 50,
  plus: 90,
  premium: 130,
} as const;

/** Backwards-compatible default for callers that do not yet know the tier. */
export const MONTHLY_CREDIT_ALLOWANCE = MONTHLY_CREDIT_ALLOWANCE_BY_TIER.digital;
export const INTRO_CREDIT_CUTOFF = new Date("2026-12-31T23:59:59.999Z");

export function creditPeriodKey(date = new Date()): string {
  return date.toISOString().slice(0, 7);
}

export function isIntroPeriod(date = new Date()): boolean {
  return date.getTime() <= INTRO_CREDIT_CUTOFF.getTime();
}
