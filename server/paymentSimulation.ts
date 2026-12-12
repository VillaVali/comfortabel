import { createHash } from "node:crypto";
import { PLAN_FEATURES, SUBSCRIPTION_PRICES, type FeatureKey, type SubscriptionTier } from "../shared/const";

export type SubscriptionStatus = "pending" | "active" | "past_due" | "cancelled" | "expired";
export type PaymentStatus = "pending" | "paid" | "failed" | "charged_back" | "refunded";
export type PaymentEventType =
  | "payment.paid"
  | "payment.failed"
  | "payment.refunded"
  | "payment.charged_back"
  | "subscription.renewed"
  | "subscription.payment_failed";
export type MembershipStatus = "pending" | "active" | "revoked";
export type MembershipRole = "pending_applicant" | "owner" | "tenant" | "partner" | "business_manager" | "comfortabel_employee" | "manager" | "admin";

export type PlanCode = SubscriptionTier;

export type PlanDefinition = {
  planCode: PlanCode;
  amountMinor: number;
  vatRateBps: number;
  vatAmountMinor: number;
  currency: "EUR";
};

export const MOCK_VAT_RATE_BPS = 2100;
export const PLAN_DEFINITIONS: Record<PlanCode, PlanDefinition> = Object.fromEntries(
  (Object.keys(SUBSCRIPTION_PRICES) as PlanCode[]).map((planCode) => {
    const amountMinor = Math.round(SUBSCRIPTION_PRICES[planCode] * 100);
    return [planCode, {
      planCode,
      amountMinor,
      vatRateBps: MOCK_VAT_RATE_BPS,
      vatAmountMinor: Math.round(amountMinor * MOCK_VAT_RATE_BPS / (10_000 + MOCK_VAT_RATE_BPS)),
      currency: "EUR" as const,
    }];
  }),
) as Record<PlanCode, PlanDefinition>;

export type SubscriptionRecord = {
  id: number;
  customerId: number;
  propertyId: number | null;
  planCode: PlanCode;
  status: SubscriptionStatus;
  currency: "EUR";
  amountMinor: number;
  vatRateBps: number;
  vatAmountMinor: number;
  provider: "mock";
  providerCustomerId: string | null;
  providerSubscriptionId: string | null;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  renewalAt: Date | null;
  cancelAt: Date | null;
  cancelledAt: Date | null;
  cancellationReason: string | null;
};

export type PaymentRecord = {
  id: number;
  subscriptionId: number;
  customerId: number;
  provider: "mollie-mock";
  providerPaymentId: string;
  mandateId: string | null;
  transactionType: "initial" | "renewal" | "refund" | "chargeback";
  status: PaymentStatus;
  currency: "EUR";
  amountMinor: number;
  idempotencyKey: string;
  failureCode: string | null;
};

export type WebhookRecord = {
  id: number;
  provider: "mollie-mock";
  providerEventId: string;
  idempotencyKey: string;
  eventType: PaymentEventType;
  resourceId: string;
  status: "received" | "processed" | "ignored" | "failed";
  payloadHash: string;
  errorMessage: string | null;
};

export type InvoiceRecord = {
  id: number;
  subscriptionId: number;
  customerId: number;
  periodKey: string;
  providerInvoiceId: string;
  amountMinor: number;
  status: "draft" | "booked" | "voided";
  idempotencyKey: string;
};

export type AuditRecord = {
  id: number;
  subscriptionId: number | null;
  customerId: number;
  action: string;
  fromStatus: SubscriptionStatus | null;
  toStatus: SubscriptionStatus | null;
  reason: string | null;
  correlationKey: string;
};

export type PropertyMembership = {
  propertyId: number;
  userId: number;
  role: MembershipRole;
  status: MembershipStatus;
};

export type PaymentScenario =
  | "initial_success"
  | "initial_failure"
  | "renewal_success"
  | "chargeback"
  | "refund"
  | "provider_outage";

export type ProcessEventResult = {
  duplicate: boolean;
  status: WebhookRecord["status"];
  subscriptionStatus: SubscriptionStatus;
  invoiceCreated: boolean;
  access: AccessDecision;
};

export type AccessDecision = {
  propertyAuthorized: boolean;
  paidEntitlement: boolean;
  featureEnabled: boolean;
  reason: string;
};

function plusMonths(date: Date, months: number): Date {
  const result = new Date(date);
  result.setUTCMonth(result.getUTCMonth() + months);
  return result;
}

function stableHash(input: unknown): string {
  return createHash("sha256").update(JSON.stringify(input)).digest("hex");
}

function periodKey(date: Date): string {
  return date.toISOString().slice(0, 7);
}

export class MockMoneybirdAdapter {
  private nextId = 1;
  private invoices: InvoiceRecord[] = [];

  createInvoice(input: Omit<InvoiceRecord, "id" | "providerInvoiceId" | "status">): InvoiceRecord {
    const existing = this.invoices.find((invoice) => invoice.idempotencyKey === input.idempotencyKey);
    if (existing) return { ...existing };
    const invoice: InvoiceRecord = {
      ...input,
      id: this.nextId++,
      providerInvoiceId: `mb-invoice-${this.nextId}`,
      status: "booked",
    };
    this.invoices.push(invoice);
    return { ...invoice };
  }

  listInvoices(): InvoiceRecord[] {
    return this.invoices.map((invoice) => ({ ...invoice }));
  }
}

export class MockMollieAdapter {
  private nextId = 1;
  private outage = false;
  private resources = new Map<string, { scenario: PaymentScenario; subscriptionId: number; paymentId: string }>();

  setProviderOutage(enabled: boolean): void {
    this.outage = enabled;
  }

  createInitialPayment(subscription: SubscriptionRecord, scenario: PaymentScenario = "initial_success") {
    return this.createPayment(subscription, "initial", scenario, `initial-${subscription.id}`);
  }

  createRenewalPayment(subscription: SubscriptionRecord, scenario: PaymentScenario = "renewal_success") {
    return this.createPayment(subscription, "renewal", scenario, `renewal-${subscription.id}-${periodKey(subscription.renewalAt ?? new Date())}`);
  }

  private createPayment(subscription: SubscriptionRecord, transactionType: "initial" | "renewal", scenario: PaymentScenario, key: string) {
    if (this.outage) throw new Error("MOCK_PROVIDER_UNAVAILABLE");
    const paymentId = `mollie-payment-${this.nextId++}`;
    const mandateId = transactionType === "initial" && scenario === "initial_success" ? `mollie-mandate-${subscription.id}` : null;
    this.resources.set(paymentId, { scenario, subscriptionId: subscription.id, paymentId });
    return {
      providerPaymentId: paymentId,
      mandateId,
      idempotencyKey: key,
      scenario,
      transactionType,
      amountMinor: subscription.amountMinor,
    };
  }

  buildWebhook(paymentId: string, eventId: string): Omit<WebhookRecord, "id" | "payloadHash" | "status" | "errorMessage"> {
    const resource = this.resources.get(paymentId);
    if (!resource) throw new Error("MOCK_PAYMENT_NOT_FOUND");
    const eventType: PaymentEventType = resource.scenario === "initial_success"
      ? "payment.paid"
      : resource.scenario === "renewal_success"
        ? "subscription.renewed"
        : resource.scenario === "refund"
          ? "payment.refunded"
          : resource.scenario === "chargeback"
            ? "payment.charged_back"
            : resource.scenario === "provider_outage"
              ? "subscription.payment_failed"
              : "payment.failed";
    return {
      provider: "mollie-mock",
      providerEventId: eventId,
      idempotencyKey: `webhook-${eventId}`,
      eventType,
      resourceId: paymentId,
    };
  }
}

export class SubscriptionEngine {
  private nextSubscriptionId = 1;
  private nextPaymentId = 1;
  private nextWebhookId = 1;
  private nextAuditId = 1;
  private subscriptions: SubscriptionRecord[] = [];
  private payments: PaymentRecord[] = [];
  private webhooks: WebhookRecord[] = [];
  private audits: AuditRecord[] = [];
  private readonly mollie = new MockMollieAdapter();
  private readonly moneybird = new MockMoneybirdAdapter();

  get mollieMock(): MockMollieAdapter { return this.mollie; }
  get moneybirdMock(): MockMoneybirdAdapter { return this.moneybird; }

  createSubscription(input: { customerId: number; propertyId?: number | null; planCode: PlanCode; now?: Date }): SubscriptionRecord {
    const definition = PLAN_DEFINITIONS[input.planCode];
    const now = input.now ? new Date(input.now) : new Date();
    const free = input.planCode === "free";
    const record: SubscriptionRecord = {
      id: this.nextSubscriptionId++,
      customerId: input.customerId,
      propertyId: input.propertyId ?? null,
      status: free ? "active" : "pending",
      ...definition,
      planCode: input.planCode,
      provider: "mock",
      providerCustomerId: `mock-customer-${input.customerId}`,
      providerSubscriptionId: null,
      currentPeriodStart: free ? now : null,
      currentPeriodEnd: free ? plusMonths(now, 1) : null,
      renewalAt: free ? plusMonths(now, 1) : null,
      cancelAt: null,
      cancelledAt: null,
      cancellationReason: null,
    };
    this.subscriptions.push(record);
    this.audit(record, "subscription_created", null, record.status, "synthetic_creation", `subscription-created-${record.id}`);
    return { ...record };
  }

  getSubscription(subscriptionId: number): SubscriptionRecord {
    const record = this.subscriptions.find((item) => item.id === subscriptionId);
    if (!record) throw new Error("SUBSCRIPTION_NOT_FOUND");
    return { ...record };
  }

  listPayments(): PaymentRecord[] { return this.payments.map((payment) => ({ ...payment })); }
  listWebhooks(): WebhookRecord[] { return this.webhooks.map((webhook) => ({ ...webhook })); }
  listAudits(): AuditRecord[] { return this.audits.map((audit) => ({ ...audit })); }

  processPaymentScenario(subscriptionId: number, scenario: PaymentScenario): ProcessEventResult {
    const subscription = this.getMutableSubscription(subscriptionId);
    if (scenario === "provider_outage") {
      this.audit(subscription, "provider_unavailable", subscription.status, subscription.status, "MOCK_PROVIDER_UNAVAILABLE", `provider-outage-${subscription.id}-${this.audits.length + 1}`);
      return { duplicate: false, status: "failed", subscriptionStatus: subscription.status, invoiceCreated: false, access: this.accessFor(subscription, [], "aiHuismeesterUitgebreid") };
    }
    let payment: ReturnType<MockMollieAdapter["createInitialPayment"]>;
    try {
      payment = scenario === "renewal_success" || scenario === "chargeback" || scenario === "refund"
        ? this.mollie.createRenewalPayment(subscription, scenario)
        : this.mollie.createInitialPayment(subscription, scenario);
    } catch (error) {
      if (error instanceof Error && error.message === "MOCK_PROVIDER_UNAVAILABLE") {
        this.audit(subscription, "provider_unavailable", subscription.status, subscription.status, error.message, `provider-outage-${subscription.id}-${this.audits.length + 1}`);
        return { duplicate: false, status: "failed", subscriptionStatus: subscription.status, invoiceCreated: false, access: this.accessFor(subscription, [], "aiHuismeesterUitgebreid") };
      }
      throw error;
    }
    const webhook = this.mollie.buildWebhook(payment.providerPaymentId, `event-${this.nextWebhookId}`);
    return this.processWebhook({
      subscriptionId,
      payment,
      webhook,
    });
  }

  processWebhook(input: {
    subscriptionId: number;
    payment: { providerPaymentId: string; mandateId: string | null; idempotencyKey: string; transactionType: "initial" | "renewal"; amountMinor: number; scenario: PaymentScenario };
    webhook: Omit<WebhookRecord, "id" | "payloadHash" | "status" | "errorMessage">;
  }): ProcessEventResult {
    const subscription = this.getMutableSubscription(input.subscriptionId);
    const existing = this.webhooks.find((event) => event.provider === input.webhook.provider && event.providerEventId === input.webhook.providerEventId);
    if (existing) return { duplicate: true, status: existing.status, subscriptionStatus: subscription.status, invoiceCreated: false, access: this.accessFor(subscription, [], "aiHuismeesterUitgebreid") };

    const webhook: WebhookRecord = {
      ...input.webhook,
      id: this.nextWebhookId++,
      status: "received",
      payloadHash: stableHash(input.webhook),
      errorMessage: null,
    };
    this.webhooks.push(webhook);
    const scenario = input.payment.scenario;
    const previousStatus = subscription.status;
    let invoiceCreated = false;
    const eventType = input.webhook.eventType;

    if (eventType === "subscription.renewed" && subscription.status !== "active") {
      webhook.status = "ignored";
      this.audit(subscription, "renewal_ignored_out_of_order", previousStatus, previousStatus, "INITIAL_PAYMENT_REQUIRED", `${webhook.providerEventId}-audit`);
      return { duplicate: false, status: webhook.status, subscriptionStatus: subscription.status, invoiceCreated: false, access: this.accessFor(subscription, [], "aiHuismeesterUitgebreid") };
    }

    if (eventType === "payment.paid" || eventType === "subscription.renewed") {
      subscription.status = "active";
      subscription.providerSubscriptionId ??= `mock-subscription-${subscription.id}`;
      subscription.currentPeriodStart = subscription.currentPeriodStart ?? new Date();
      subscription.currentPeriodEnd = plusMonths(subscription.currentPeriodStart, 1);
      subscription.renewalAt = subscription.currentPeriodEnd;
      if (eventType === "subscription.renewed") invoiceCreated = this.createInvoice(subscription, periodKey(subscription.currentPeriodStart));
      this.recordPayment(subscription, input.payment, "paid");
      this.audit(subscription, eventType === "payment.paid" ? "initial_payment_succeeded" : "renewal_succeeded", previousStatus, subscription.status, "MOCK_PAYMENT_PAID", `${webhook.providerEventId}-audit`);
    } else if (eventType === "payment.failed" || eventType === "subscription.payment_failed") {
      subscription.status = previousStatus === "active" ? "past_due" : "pending";
      this.recordPayment(subscription, input.payment, "failed", "MOCK_PAYMENT_FAILED");
      this.audit(subscription, "payment_failed", previousStatus, subscription.status, "MOCK_PAYMENT_FAILED", `${webhook.providerEventId}-audit`);
    } else if (eventType === "payment.charged_back") {
      subscription.status = "past_due";
      this.recordPayment(subscription, input.payment, "charged_back", "MOCK_CHARGEBACK");
      this.audit(subscription, "payment_charged_back", previousStatus, subscription.status, "MOCK_CHARGEBACK", `${webhook.providerEventId}-audit`);
    } else if (eventType === "payment.refunded") {
      subscription.status = "past_due";
      this.recordPayment(subscription, input.payment, "refunded", "MOCK_REFUND");
      this.audit(subscription, "payment_refunded", previousStatus, subscription.status, "MOCK_REFUND", `${webhook.providerEventId}-audit`);
    } else {
      webhook.status = "ignored";
      return { duplicate: false, status: webhook.status, subscriptionStatus: subscription.status, invoiceCreated: false, access: this.accessFor(subscription, [], "aiHuismeesterUitgebreid") };
    }
    webhook.status = "processed";
    return { duplicate: false, status: webhook.status, subscriptionStatus: subscription.status, invoiceCreated, access: this.accessFor(subscription, [], "aiHuismeesterUitgebreid") };
  }

  cancelSubscription(subscriptionId: number, reason = "customer_request"): SubscriptionRecord {
    const subscription = this.getMutableSubscription(subscriptionId);
    const previous = subscription.status;
    subscription.status = "cancelled";
    subscription.cancelAt = new Date();
    subscription.cancelledAt = new Date();
    subscription.cancellationReason = reason;
    this.audit(subscription, "subscription_cancelled", previous, "cancelled", reason, `cancel-${subscription.id}-${this.audits.length + 1}`);
    return { ...subscription };
  }

  withdrawSubscription(subscriptionId: number): SubscriptionRecord {
    return this.cancelSubscription(subscriptionId, "statutory_withdrawal");
  }

  administrativeCorrection(subscriptionId: number, status: SubscriptionStatus, reason: string): SubscriptionRecord {
    const subscription = this.getMutableSubscription(subscriptionId);
    const previous = subscription.status;
    subscription.status = status;
    this.audit(subscription, "administrative_correction", previous, status, reason, `correction-${subscription.id}-${this.audits.length + 1}`);
    return { ...subscription };
  }

  accessFor(subscription: SubscriptionRecord, memberships: PropertyMembership[], feature: FeatureKey): AccessDecision {
    const propertyAuthorized = subscription.propertyId === null || memberships.some((member) => member.propertyId === subscription.propertyId && member.status === "active" && member.role !== "pending_applicant");
    const paidEntitlement = subscription.status === "active";
    const featureEnabled = paidEntitlement && PLAN_FEATURES[subscription.planCode][feature];
    if (!propertyAuthorized) return { propertyAuthorized, paidEntitlement, featureEnabled: false, reason: "property_membership_required" };
    if (!paidEntitlement) return { propertyAuthorized, paidEntitlement, featureEnabled: false, reason: "subscription_not_active" };
    if (!featureEnabled) return { propertyAuthorized, paidEntitlement, featureEnabled, reason: "feature_not_in_plan" };
    return { propertyAuthorized, paidEntitlement, featureEnabled, reason: "entitled" };
  }

  private createInvoice(subscription: SubscriptionRecord, period: string): boolean {
    const invoice = this.moneybird.createInvoice({
      subscriptionId: subscription.id,
      customerId: subscription.customerId,
      periodKey: period,
      amountMinor: subscription.amountMinor,
      idempotencyKey: `invoice-${subscription.id}-${period}`,
    });
    return invoice.idempotencyKey === `invoice-${subscription.id}-${period}` && this.moneybird.listInvoices().filter((item) => item.idempotencyKey === invoice.idempotencyKey).length === 1;
  }

  private recordPayment(subscription: SubscriptionRecord, input: { providerPaymentId: string; mandateId: string | null; idempotencyKey: string; transactionType: "initial" | "renewal"; amountMinor: number }, status: PaymentStatus, failureCode: string | null = null): void {
    if (this.payments.some((payment) => payment.idempotencyKey === input.idempotencyKey)) return;
    this.payments.push({
      id: this.nextPaymentId++,
      subscriptionId: subscription.id,
      customerId: subscription.customerId,
      provider: "mollie-mock",
      providerPaymentId: input.providerPaymentId,
      mandateId: input.mandateId,
      transactionType: input.transactionType,
      status,
      currency: "EUR",
      amountMinor: input.amountMinor,
      idempotencyKey: input.idempotencyKey,
      failureCode,
    });
  }

  private getMutableSubscription(subscriptionId: number): SubscriptionRecord {
    const record = this.subscriptions.find((item) => item.id === subscriptionId);
    if (!record) throw new Error("SUBSCRIPTION_NOT_FOUND");
    return record;
  }

  private audit(subscription: SubscriptionRecord, action: string, fromStatus: SubscriptionStatus | null, toStatus: SubscriptionStatus | null, reason: string, correlationKey: string): void {
    if (this.audits.some((audit) => audit.correlationKey === correlationKey)) return;
    this.audits.push({ id: this.nextAuditId++, subscriptionId: subscription.id, customerId: subscription.customerId, action, fromStatus, toStatus, reason, correlationKey });
  }
}

export function buildSyntheticMembership(propertyId: number, userId = 9001, status: MembershipStatus = "active"): PropertyMembership {
  return { propertyId, userId, role: status === "active" ? "owner" : "pending_applicant", status };
}
