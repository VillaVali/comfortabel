import { PLATFORM_TERMS_V13_VERSION } from "./platformTermsV13";
import { PRIVACY_V17_VERSION } from "./privacyV17";

export const REGISTRATION_PRIVACY_VERSION = PRIVACY_V17_VERSION;
export const REGISTRATION_TERMS_VERSION = PLATFORM_TERMS_V13_VERSION;

export type RegistrationConsentInput = {
  termsAccepted?: boolean;
  privacyVersion?: string;
  termsVersion?: string;
  marketingOptIn?: boolean;
};

export function hasValidRegistrationConsent(
  input: RegistrationConsentInput
): boolean {
  return (
    input.termsAccepted === true &&
    input.privacyVersion === REGISTRATION_PRIVACY_VERSION &&
    input.termsVersion === REGISTRATION_TERMS_VERSION
  );
}

export function freeRegistrationReleaseActive(): boolean {
  return process.env.COMFORTABEL_FREE_REGISTRATION_RELEASE === "true";
}
