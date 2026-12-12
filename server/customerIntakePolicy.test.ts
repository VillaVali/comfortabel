import { describe, expect, it } from "vitest";
import {
  CUSTOMER_INTAKE_POLICIES,
  CUSTOMER_INTAKE_POLICY_VERSION,
  CUSTOMER_INTAKE_SAFETY_INVARIANTS,
  getCustomerIntakePolicy,
} from "../shared/customerIntakePolicy";

describe("structurele klantinvoerpolicy", () => {
  it("registreert exact de vier goedgekeurde broncategorieën", () => {
    expect(CUSTOMER_INTAKE_POLICY_VERSION).toBe("customer-intake-policy-2026-10-30-v1");
    expect(CUSTOMER_INTAKE_POLICIES.map((policy) => policy.category)).toEqual([
      "historical_own_customer",
      "current_own_customer",
      "new_customer_request",
      "partner_customer",
    ]);
  });

  it("houdt invoer en activatie voor iedere categorie technisch gescheiden", () => {
    for (const policy of CUSTOMER_INTAKE_POLICIES) {
      expect(policy.customerAccessOnImport).toBe(false);
      expect(policy.accountCreatedOnImport).toBe(false);
      expect(policy.accountActivatedOnImport).toBe(false);
      expect(policy.emailSentOnImport).toBe(false);
      expect(policy.marketingEnabledOnImport).toBe(false);
      expect(policy.matiIndexedOnImport).toBe(false);
      expect(policy.paymentEnabledOnImport).toBe(false);
      expect(policy.requiresSourceReview).toBe(true);
    }
  });

  it("vereist partnerafspraken uitsluitend voor partnerklanten", () => {
    expect(getCustomerIntakePolicy("partner_customer").requiresPartnerAgreement).toBe(true);
    expect(getCustomerIntakePolicy("historical_own_customer").requiresPartnerAgreement).toBe(false);
    expect(getCustomerIntakePolicy("current_own_customer").requiresPartnerAgreement).toBe(false);
    expect(getCustomerIntakePolicy("new_customer_request").requiresPartnerAgreement).toBe(false);
  });

  it("legt de niet-onderhandelbare veiligheidsinvarianten vast", () => {
    expect(CUSTOMER_INTAKE_SAFETY_INVARIANTS).toEqual({
      importDoesNotGrantAccess: true,
      importDoesNotSendMessages: true,
      importDoesNotIndexMati: true,
      importDoesNotEnableMarketing: true,
      importDoesNotEnablePayment: true,
      activationIsSeparateAction: true,
      sourceCategoryRecorded: true,
      duplicateCheckRequired: true,
      deviationNeedsTargetedReview: true,
    });
  });
});
