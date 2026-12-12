export type CancellableSubscriptionStatus = "pending" | "active" | "past_due";

export const CANCELLABLE_SUBSCRIPTION_STATUSES: readonly CancellableSubscriptionStatus[] = [
  "pending",
  "active",
  "past_due",
];

export function canRequestSubscriptionCancellation(status: string): boolean {
  return CANCELLABLE_SUBSCRIPTION_STATUSES.includes(status as CancellableSubscriptionStatus);
}

export function cancellationCorrelationKey(subscriptionId: number): string {
  return `subscription-cancellation-requested-${subscriptionId}`;
}

export function cancellationProviderActionRequired(provider: string, providerSubscriptionId: string | null): boolean {
  return Boolean(providerSubscriptionId) || provider !== "mock";
}
