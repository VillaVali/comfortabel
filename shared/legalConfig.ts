import {
  PLATFORM_TERMS_V13_BODY,
  PLATFORM_TERMS_V13_VERSION,
} from "./platformTermsV13";
import { PRIVACY_V17_BODY, PRIVACY_V17_VERSION } from "./privacyV17";

/**
 * Canonical current legal and brand configuration.
 *
 * This file deliberately contains only facts confirmed for the current
 * configuration. It does not declare Comfortabel as a legal entity, a
 * registered trade name, controller for all purposes, or a published legal
 * document. The matching DB registry retains versioned history for review.
 */
export const CURRENT_LEGAL_ENTITY_ID =
  "villa-vali-projects-bv-kvk-99533162" as const;
export const CURRENT_BRAND_ID = "comfortabel" as const;
export const COMFORTABEL_TENANT_SCOPE = "comfortabel-platform-nl" as const;

export const CURRENT_LEGAL_CONFIGURATION = {
  version: "legal-brand-config-2026-10-29-v2",
  effectiveFrom: "2026-10-29T00:00:00.000Z",
  legalEntity: {
    id: CURRENT_LEGAL_ENTITY_ID,
    legalName: "Villa Vali Projects B.V.",
    chamberOfCommerceNumber: "99533162",
    verificationState: "confirmed_by_human_ceo" as const,
    registeredAddress: "Cor Bruijnweg 94, 1521 MC Wormerveer" as string | null,
    legalContactEmail: "info@comfortabel.org" as string | null,
  },
  brand: {
    id: CURRENT_BRAND_ID,
    displayName: "Comfortabel",
    productName: "MijnComfortabel",
    tenantScope: COMFORTABEL_TENANT_SCOPE,
    relationship: "operated_under_current_entity" as const,
  },
  futureEntityTransition: {
    status: "disabled" as const,
    proposedEntity: "Comfortabel B.V. (alleen na aantoonbare oprichting)",
    requiredEvidence: [
      "inschrijving_en_identiteit_nieuwe_rechtspersoon",
      "bevoegd_besluit",
      "toets_rechtsgronden_en_overdrachtsafspraken",
      "klantinformatie_en_goedgekeurde_release",
    ],
  },
  registration: {
    enabled: false,
    reason:
      "Nieuwe accountregistratie blijft gesloten; toegang verloopt uitsluitend via een goedgekeurde uitnodiging.",
  },
} as const;

export type LegalDocumentKey = "privacy" | "platform_terms";

export const LEGAL_DOCUMENT_DRAFTS: Record<
  LegalDocumentKey,
  {
    key: LegalDocumentKey;
    version: string;
    title: string;
    route: "/privacy" | "/algemene-voorwaarden";
    approvalState: "approved" | "concept_pending_clo_manon";
    publicationState: "published" | "not_published";
    body: readonly string[];
    approvalRecordedAt?: string;
    approvalRecordedBy?: string;
    documentHash?: string;
    sourceDocumentId?: string;
    downloadPath?: string;
    pdfHash?: string;
    publicationDate?: string;
    effectiveDate?: string;
  }
> = {
  privacy: {
    key: "privacy",
    version: PRIVACY_V17_VERSION,
    title: "Privacyverklaring Comfortabel®",
    route: "/privacy",
    approvalState: "approved",
    publicationState: "published",
    body: PRIVACY_V17_BODY,
    approvalRecordedAt: "2026-11-27",
    approvalRecordedBy: "Manon Sibie",
    documentHash: "4becdb402addb15974c64162f51baebf57eaa9983418421b421dd9b26e92c594",
    sourceDocumentId: "COMF-PRIV-2026-001",
    downloadPath: "/legal/privacyverklaring-v1.7.pdf",
    publicationDate: "2026-11-27",
    effectiveDate: "2026-11-27",
  },
  platform_terms: {
    key: "platform_terms",
    version: PLATFORM_TERMS_V13_VERSION,
    title:
      "Algemene voorwaarden Comfortabel® | Zorgeloos Wonen | MijnComfortabel™",
    route: "/algemene-voorwaarden",
    approvalState: "approved",
    publicationState: "published",
    body: PLATFORM_TERMS_V13_BODY,
    approvalRecordedAt: "2026-11-25",
    approvalRecordedBy: "Patrick Valpoort",
    documentHash:
      "a50ebe3c508757e702c3f1f2a5fba8ad8c5c6704b38df48eba47fb5ff27e1a1d",
    sourceDocumentId: "1Uudwe6TJo_iOvsNAi4sgeS9o0z7ijxAxo0_ybADW6IU",
    downloadPath: "/legal/algemene-voorwaarden-v1.3.pdf",
    pdfHash: "bdd600daf0e5ca475b0ee1c30f7a8c7f11cd6f809a9df302263492339671c32f",
  },
};

export function canonicalLegalDocumentText(key: LegalDocumentKey): string {
  const document = LEGAL_DOCUMENT_DRAFTS[key];
  return [document.title, document.version, ...document.body].join("\n");
}

export const CURRENT_LEGAL_FOOTER = `© ${CURRENT_LEGAL_CONFIGURATION.brand.displayName} — ${CURRENT_LEGAL_CONFIGURATION.legalEntity.legalName} (KvK ${CURRENT_LEGAL_CONFIGURATION.legalEntity.chamberOfCommerceNumber})`;

export const LEGAL_REGISTRATION_GATE = {
  isOpen: CURRENT_LEGAL_CONFIGURATION.registration.enabled,
  reason: CURRENT_LEGAL_CONFIGURATION.registration.reason,
  requiredDocumentKeys: ["privacy", "platform_terms"] as const,
  requiredApproval: "formal_publication_after_manon_clo_review" as const,
};

/** Public registration remains closed; only approved invitations may activate. */
export const INVITATION_ACTIVATION_GATE = {
  enabled: true,
  scope: "approved_customer_invitation_only" as const,
};

export function isFutureLegalEntityTransitionAllowed(input: {
  registrationEvidenceVerified: boolean;
  authorizedDecisionVerified: boolean;
  legalTransferReviewVerified: boolean;
  customerNoticeApproved: boolean;
  specificReleaseApproved: boolean;
}): boolean {
  // Sprint 7A deliberately keeps the transition feature disabled even if all
  // evidence is supplied. A separate product release must replace this gate.
  void input;
  return false;
}
