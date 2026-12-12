import type { SubscriptionTier } from "@shared/const";

/** Visual tier accents only. Product IDs, prices, rights and provider contracts stay in shared/const. */
export const SUBSCRIPTION_DISPLAY_COLORS: Record<SubscriptionTier, string> = {
  free: "var(--color-brand-heading)",
  digital: "var(--color-brand-deep)",
  basis: "var(--color-brand-blue)",
  plus: "var(--color-brand-deep)",
  premium: "var(--color-brand-hover)",
};
