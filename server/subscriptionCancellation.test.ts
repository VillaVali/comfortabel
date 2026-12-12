import { describe, expect, it } from "vitest";
import {
  canRequestSubscriptionCancellation,
  cancellationCorrelationKey,
  cancellationProviderActionRequired,
} from "./subscriptionCancellation";

describe("subscription cancellation request policy", () => {
  it("allows requests only for still-billable lifecycle states", () => {
    expect(canRequestSubscriptionCancellation("pending")).toBe(true);
    expect(canRequestSubscriptionCancellation("active")).toBe(true);
    expect(canRequestSubscriptionCancellation("past_due")).toBe(true);
    expect(canRequestSubscriptionCancellation("cancelled")).toBe(false);
    expect(canRequestSubscriptionCancellation("expired")).toBe(false);
  });

  it("uses one stable correlation key per subscription", () => {
    expect(cancellationCorrelationKey(42)).toBe("subscription-cancellation-requested-42");
    expect(cancellationCorrelationKey(42)).toBe(cancellationCorrelationKey(42));
  });

  it("never treats a provider-backed subscription as locally cancelled", () => {
    expect(cancellationProviderActionRequired("moneybird", "123456")).toBe(true);
    expect(cancellationProviderActionRequired("mock", null)).toBe(false);
    expect(cancellationProviderActionRequired("unknown", null)).toBe(true);
  });
});
