import { describe, expect, it } from "vitest";
import { buildCustomerErasureVerification } from "./accountErasure";

describe("customer erasure verification", () => {
  it("passes only when the customer and unexpected relations are absent and the audit exists", () => {
    expect(buildCustomerErasureVerification({ customerFound: false, propertyCount: 0, invitationCount: 0, auditPresent: true })).toEqual({
      status: "PASSED",
      customerAbsent: true,
      unexpectedProperties: 0,
      unexpectedInvitations: 0,
      auditPresent: true,
    });
  });

  it("fails closed when any post-delete invariant is not met", () => {
    expect(buildCustomerErasureVerification({ customerFound: false, propertyCount: 1, invitationCount: 0, auditPresent: true }).status).toBe("FAILED");
    expect(buildCustomerErasureVerification({ customerFound: false, propertyCount: 0, invitationCount: 0, auditPresent: false }).status).toBe("FAILED");
  });
});
