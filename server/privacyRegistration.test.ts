import { describe, expect, it } from "vitest";
import { CURRENT_LEGAL_CONFIGURATION, LEGAL_DOCUMENT_DRAFTS } from "../shared/legalConfig";
import { PRIVACY_V17_BODY, PRIVACY_V17_VERSION } from "../shared/privacyV17";
import {
  hasValidRegistrationConsent,
  REGISTRATION_PRIVACY_VERSION,
  REGISTRATION_TERMS_VERSION,
} from "../shared/registrationContract";

describe("privacy and registration contract", () => {
  it("exposes the approved v1.7 while keeping registration invite-only", () => {
    expect(PRIVACY_V17_VERSION).toBe("privacy-1.7-2026-11-27");
    expect(REGISTRATION_PRIVACY_VERSION).toBe(PRIVACY_V17_VERSION);
    expect(PRIVACY_V17_BODY.length).toBeGreaterThan(30);
    expect(PRIVACY_V17_BODY.join(" ")).toMatch(/YEPI.*digitale intakespecialist/i);
    expect(PRIVACY_V17_BODY.join(" ")).toMatch(/Adyen N\.V\./i);
    expect(PRIVACY_V17_BODY.join(" ")).toMatch(/Plus Five Five, Inc\./i);
    expect(PRIVACY_V17_BODY.join(" ")).toMatch(/info@comfortabel\.org/);
    expect(PRIVACY_V17_BODY.join(" ")).toMatch(/inschrijving@comfortabel\.org/);
    expect(LEGAL_DOCUMENT_DRAFTS.privacy.approvalState).toBe("approved");
    expect(LEGAL_DOCUMENT_DRAFTS.privacy.publicationState).toBe("published");
  });

  it("requires exact terms acceptance and keeps marketing separate", () => {
    expect(hasValidRegistrationConsent({
      termsAccepted: true,
      privacyVersion: REGISTRATION_PRIVACY_VERSION,
      termsVersion: REGISTRATION_TERMS_VERSION,
      marketingOptIn: false,
    })).toBe(true);
    expect(hasValidRegistrationConsent({
      termsAccepted: false,
      privacyVersion: REGISTRATION_PRIVACY_VERSION,
      termsVersion: REGISTRATION_TERMS_VERSION,
    })).toBe(false);
    expect(hasValidRegistrationConsent({
      termsAccepted: true,
      privacyVersion: "old-version",
      termsVersion: REGISTRATION_TERMS_VERSION,
    })).toBe(false);
  });

  it("keeps the legal registration gate closed until release evidence exists", () => {
    expect(CURRENT_LEGAL_CONFIGURATION.registration.enabled).toBe(false);
    expect(CURRENT_LEGAL_CONFIGURATION.registration.reason).toMatch(/gesloten|uitnodiging/i);
  });
});
