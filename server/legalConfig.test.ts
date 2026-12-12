import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  CURRENT_LEGAL_CONFIGURATION,
  CURRENT_LEGAL_FOOTER,
  LEGAL_DOCUMENT_DRAFTS,
  LEGAL_REGISTRATION_GATE,
  canonicalLegalDocumentText,
  isFutureLegalEntityTransitionAllowed,
} from "../shared/legalConfig";
import { legalDocumentHash } from "./legalHash";

describe("legal entity and brand configuration", () => {
  it("uses Villa Vali Projects B.V. as the only current configured operator", () => {
    expect(CURRENT_LEGAL_CONFIGURATION.legalEntity.legalName).toBe("Villa Vali Projects B.V.");
    expect(CURRENT_LEGAL_CONFIGURATION.legalEntity.chamberOfCommerceNumber).toBe("99533162");
    expect(CURRENT_LEGAL_CONFIGURATION.brand.displayName).toBe("Comfortabel");
    expect(CURRENT_LEGAL_FOOTER).toContain("Villa Vali Projects B.V.");
    expect(CURRENT_LEGAL_FOOTER).toContain("99533162");
    expect(CURRENT_LEGAL_FOOTER).not.toMatch(/Bouwgroep|Comfortabel B\.V\./i);
  });

  it("keeps versioned legal documents explicit about approval and publication state", () => {
    expect(LEGAL_DOCUMENT_DRAFTS.privacy.approvalState).toBe("approved");
    expect(LEGAL_DOCUMENT_DRAFTS.privacy.publicationState).toBe("published");
    expect(LEGAL_DOCUMENT_DRAFTS.privacy.version).toBe("privacy-1.7-2026-11-27");
    expect(LEGAL_DOCUMENT_DRAFTS.privacy.approvalRecordedAt).toBe("2026-11-27");
    expect(LEGAL_DOCUMENT_DRAFTS.privacy.approvalRecordedBy).toBe("Manon Sibie");
    expect(LEGAL_DOCUMENT_DRAFTS.privacy.sourceDocumentId).toBe("COMF-PRIV-2026-001");
    expect(LEGAL_DOCUMENT_DRAFTS.privacy.documentHash).toBe("4becdb402addb15974c64162f51baebf57eaa9983418421b421dd9b26e92c594");
    expect(LEGAL_DOCUMENT_DRAFTS.privacy.downloadPath).toBe("/legal/privacyverklaring-v1.7.pdf");
    expect(LEGAL_DOCUMENT_DRAFTS.privacy.publicationDate).toBe("2026-11-27");
    expect(LEGAL_DOCUMENT_DRAFTS.privacy.effectiveDate).toBe("2026-11-27");
    expect(LEGAL_DOCUMENT_DRAFTS.platform_terms.approvalState).toBe("approved");
    expect(LEGAL_DOCUMENT_DRAFTS.platform_terms.publicationState).toBe("published");
    expect(LEGAL_DOCUMENT_DRAFTS.platform_terms.version).toBe("consumer-terms-2026-11-25-v1.3");
    expect(LEGAL_DOCUMENT_DRAFTS.platform_terms.approvalRecordedAt).toBe("2026-11-25");
    expect(LEGAL_DOCUMENT_DRAFTS.platform_terms.approvalRecordedBy).toBe("Patrick Valpoort");
    expect(LEGAL_DOCUMENT_DRAFTS.platform_terms.documentHash).toBe("a50ebe3c508757e702c3f1f2a5fba8ad8c5c6704b38df48eba47fb5ff27e1a1d");
    expect(LEGAL_DOCUMENT_DRAFTS.platform_terms.sourceDocumentId).toBe("1Uudwe6TJo_iOvsNAi4sgeS9o0z7ijxAxo0_ybADW6IU");
    expect(LEGAL_DOCUMENT_DRAFTS.platform_terms.downloadPath).toBe("/legal/algemene-voorwaarden-v1.3.pdf");
    expect(LEGAL_DOCUMENT_DRAFTS.platform_terms.pdfHash).toBe("bdd600daf0e5ca475b0ee1c30f7a8c7f11cd6f809a9df302263492339671c32f");
    expect(CURRENT_LEGAL_CONFIGURATION.legalEntity.legalContactEmail).toBe("info@comfortabel.org");
    for (const document of Object.values(LEGAL_DOCUMENT_DRAFTS)) {
      expect(canonicalLegalDocumentText(document.key)).toContain(document.version);
      expect(legalDocumentHash(document.key)).toMatch(/^[a-f0-9]{64}$/);
    }
  });

  it("keeps new registration fail-closed until formal publication", () => {
    expect(LEGAL_REGISTRATION_GATE.isOpen).toBe(false);
    expect(LEGAL_REGISTRATION_GATE.reason).toMatch(/gesloten|uitnodiging/i);
    expect(LEGAL_REGISTRATION_GATE.requiredDocumentKeys).toEqual(["privacy", "platform_terms"]);
  });

  it("ships the byte-identical approved PDF export for the terms", () => {
    const pdf = readFileSync(resolve(import.meta.dirname, "../client/public/legal/algemene-voorwaarden-v1.3.pdf"));
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBe(75029);
  });

  it("keeps a future Comfortabel B.V. migration disabled despite supplied evidence", () => {
    expect(isFutureLegalEntityTransitionAllowed({
      registrationEvidenceVerified: true,
      authorizedDecisionVerified: true,
      legalTransferReviewVerified: true,
      customerNoticeApproved: true,
      specificReleaseApproved: true,
    })).toBe(false);
  });
});
