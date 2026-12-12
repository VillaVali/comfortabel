import { describe, expect, it } from "vitest";
import { SUBSCRIPTION_PRICES } from "../shared/const";
import {
  PLAN_DEFINITIONS,
  SubscriptionEngine,
  buildSyntheticMembership,
  type PropertyMembership,
} from "./paymentSimulation";

describe("Sprint 2A — subscription & payment simulation", () => {
  it("defines all five plans with the canonical prices and activates Free without payment", () => {
    expect(Object.keys(PLAN_DEFINITIONS)).toEqual(["free", "digital", "basis", "plus", "premium"]);
    expect(PLAN_DEFINITIONS.digital.amountMinor).toBe(Math.round(SUBSCRIPTION_PRICES.digital * 100));
    expect(PLAN_DEFINITIONS.basis.amountMinor).toBe(4900);
    expect(PLAN_DEFINITIONS.plus.amountMinor).toBe(8900);
    expect(PLAN_DEFINITIONS.premium.amountMinor).toBe(12900);

    const engine = new SubscriptionEngine();
    const free = engine.createSubscription({ customerId: 1001, propertyId: 5001, planCode: "free" });
    expect(free.status).toBe("active");
    expect(engine.listPayments()).toHaveLength(0);
  });

  it("activates Digital after the first iDEAL simulation and is idempotent on a duplicate webhook", () => {
    const engine = new SubscriptionEngine();
    const subscription = engine.createSubscription({ customerId: 1002, propertyId: 5002, planCode: "digital" });
    const membership = buildSyntheticMembership(5002, 2002);

    expect(subscription.status).toBe("pending");
    const first = engine.processPaymentScenario(subscription.id, "initial_success");
    expect(first).toMatchObject({ status: "processed", subscriptionStatus: "active" });
    expect(engine.accessFor(engine.getSubscription(subscription.id), [membership], "aiHuismeesterUitgebreid")).toMatchObject({
      propertyAuthorized: true,
      paidEntitlement: true,
      featureEnabled: true,
      reason: "entitled",
    });

    const payment = engine.listPayments()[0]!;
    const duplicateWebhook = engine.listWebhooks()[0]!;
    const duplicate = engine.processWebhook({
      subscriptionId: subscription.id,
      payment: { ...payment, scenario: "initial_success", transactionType: "initial" },
      webhook: {
        provider: duplicateWebhook.provider,
        providerEventId: duplicateWebhook.providerEventId,
        idempotencyKey: duplicateWebhook.idempotencyKey,
        eventType: duplicateWebhook.eventType,
        resourceId: duplicateWebhook.resourceId,
      },
    });
    expect(duplicate.duplicate).toBe(true);
    expect(engine.listPayments()).toHaveLength(1);
    expect(engine.listWebhooks()).toHaveLength(1);
  });

  it("keeps failed initial payments pending and does not grant premium rights", () => {
    const engine = new SubscriptionEngine();
    const subscription = engine.createSubscription({ customerId: 1003, propertyId: 5003, planCode: "premium" });
    const result = engine.processPaymentScenario(subscription.id, "initial_failure");
    expect(result).toMatchObject({ status: "processed", subscriptionStatus: "pending" });
    expect(engine.accessFor(engine.getSubscription(subscription.id), [buildSyntheticMembership(5003)], "aiHuismeesterUitgebreid")).toMatchObject({
      propertyAuthorized: true,
      paidEntitlement: false,
      featureEnabled: false,
      reason: "subscription_not_active",
    });
    expect(engine.listPayments()[0]).toMatchObject({ status: "failed", failureCode: "MOCK_PAYMENT_FAILED" });
  });

  it("ignores renewal events that arrive before the initial payment", () => {
    const engine = new SubscriptionEngine();
    const subscription = engine.createSubscription({ customerId: 1004, propertyId: 5004, planCode: "basis" });
    const payment = engine.mollieMock.createRenewalPayment(subscription, "renewal_success");
    const webhook = engine.mollieMock.buildWebhook(payment.providerPaymentId, "out-of-order-1");
    const result = engine.processWebhook({ subscriptionId: subscription.id, payment, webhook });
    expect(result).toMatchObject({ status: "ignored", subscriptionStatus: "pending", invoiceCreated: false });
    expect(engine.moneybirdMock.listInvoices()).toHaveLength(0);
    expect(engine.listPayments()).toHaveLength(0);
  });

  it("books one Moneybird invoice for a renewal even when the webhook is delivered twice", () => {
    const engine = new SubscriptionEngine();
    const subscription = engine.createSubscription({ customerId: 1005, propertyId: 5005, planCode: "basis" });
    engine.processPaymentScenario(subscription.id, "initial_success");

    const payment = engine.mollieMock.createRenewalPayment(engine.getSubscription(subscription.id), "renewal_success");
    const webhook = engine.mollieMock.buildWebhook(payment.providerPaymentId, "renewal-1");
    const first = engine.processWebhook({ subscriptionId: subscription.id, payment, webhook });
    expect(first).toMatchObject({ status: "processed", subscriptionStatus: "active", invoiceCreated: true });
    expect(engine.moneybirdMock.listInvoices()).toHaveLength(1);

    const second = engine.processWebhook({ subscriptionId: subscription.id, payment, webhook });
    expect(second.duplicate).toBe(true);
    expect(engine.moneybirdMock.listInvoices()).toHaveLength(1);
  });

  it("moves an active subscription to past_due for chargeback and refund", () => {
    const engine = new SubscriptionEngine();
    const chargebackSubscription = engine.createSubscription({ customerId: 1006, propertyId: 5006, planCode: "plus" });
    engine.processPaymentScenario(chargebackSubscription.id, "initial_success");
    expect(engine.processPaymentScenario(chargebackSubscription.id, "chargeback")).toMatchObject({ subscriptionStatus: "past_due" });

    const refundSubscription = engine.createSubscription({ customerId: 1007, propertyId: 5007, planCode: "plus" });
    engine.processPaymentScenario(refundSubscription.id, "initial_success");
    expect(engine.processPaymentScenario(refundSubscription.id, "refund")).toMatchObject({ subscriptionStatus: "past_due" });
    expect(engine.listPayments().filter((payment) => payment.status === "charged_back")).toHaveLength(1);
    expect(engine.listPayments().filter((payment) => payment.status === "refunded")).toHaveLength(1);
  });

  it("keeps a provider outage fail-closed and does not create a payment", () => {
    const engine = new SubscriptionEngine();
    const subscription = engine.createSubscription({ customerId: 1008, propertyId: 5008, planCode: "premium" });
    engine.mollieMock.setProviderOutage(true);
    const result = engine.processPaymentScenario(subscription.id, "initial_success");
    expect(result).toMatchObject({ status: "failed", subscriptionStatus: "pending" });
    expect(engine.listPayments()).toHaveLength(0);
    engine.mollieMock.setProviderOutage(false);
    expect(engine.processPaymentScenario(subscription.id, "initial_success").subscriptionStatus).toBe("active");
  });

  it("separates property authorization from paid entitlement and preserves membership on cancellation", () => {
    const engine = new SubscriptionEngine();
    const subscription = engine.createSubscription({ customerId: 1009, propertyId: 5009, planCode: "digital" });
    const memberships: PropertyMembership[] = [buildSyntheticMembership(5009, 2009)];
    engine.processPaymentScenario(subscription.id, "initial_success");
    expect(engine.accessFor(engine.getSubscription(subscription.id), memberships, "aiHuismeesterUitgebreid").featureEnabled).toBe(true);

    engine.cancelSubscription(subscription.id, "customer_request");
    expect(memberships).toEqual([buildSyntheticMembership(5009, 2009)]);
    expect(engine.getSubscription(subscription.id).status).toBe("cancelled");
    expect(engine.accessFor(engine.getSubscription(subscription.id), memberships, "aiHuismeesterUitgebreid")).toMatchObject({
      propertyAuthorized: true,
      paidEntitlement: false,
      featureEnabled: false,
    });
    expect(engine.listAudits().some((audit) => audit.action === "subscription_cancelled")).toBe(true);
  });

  it("supports statutory withdrawal and administrative correction with audit records", () => {
    const engine = new SubscriptionEngine();
    const subscription = engine.createSubscription({ customerId: 1010, propertyId: null, planCode: "digital" });
    engine.withdrawSubscription(subscription.id);
    expect(engine.getSubscription(subscription.id).cancellationReason).toBe("statutory_withdrawal");
    engine.administrativeCorrection(subscription.id, "expired", "synthetic_backoffice_correction");
    expect(engine.getSubscription(subscription.id).status).toBe("expired");
    expect(engine.listAudits().map((audit) => audit.action)).toEqual(expect.arrayContaining([
      "subscription_cancelled",
      "administrative_correction",
    ]));
  });
});
