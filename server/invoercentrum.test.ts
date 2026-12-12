import { describe, expect, it } from "vitest";
import {
  CTO_SYNTHETIC_TEST_BATCH,
  isAllowedEvidenceMime,
  isSyntheticWorksiteVerified,
  moneybirdEvidenceKey,
  moneybirdSourceLineageKey,
  normalizeAddressKey,
  validatePartnerCsv,
  validateSyntheticOffer,
  type SyntheticMoneybirdOffer,
} from "../shared/invoercentrum";

const acceptedOffer: SyntheticMoneybirdOffer = {
  fixture: true,
  source: "moneybird_simulated",
  administrationId: "DEMO-ADMIN-001",
  sourceRecordId: "TEST-OFFER-0001",
  sourceVersion: "1",
  offerNumber: "TEST-2026-001",
  offerState: "accepted",
  acceptanceMethod: "simulated_customer_signature",
  acceptedAt: "2026-10-15T12:00:00+02:00",
  acceptanceEvidence: { mode: "synthetic", verifiedWithLiveProvider: false },
  workSite: {
    street: "Fictievestraat",
    houseNumber: "12",
    addition: "A",
    postalCode: "1234 AB",
    city: "Testdorp",
    isSynthetic: true,
    status: "SIMULATED_VERIFIED_FOR_TEST_ONLY",
  },
  billingAddressMatchesWorkSite: false,
  customerIdentity: null,
  personalDataEnabled: false,
  userAccessEnabled: false,
  subscriptionActive: false,
  workItems: [
    { component: "dak", scope: "Nieuwe dakbedekking op fictieve berging", scopeEvidence: "TEST-OFFER-0001", executionStatus: "NOT_CONFIRMED", completedAt: null },
  ],
  expectedResult: { conceptStatus: "DRAFT_INACTIVE", confirmedExecutionCount: 0, activeUserCount: 0, invitationCount: 0, customerFacingChanges: 0 },
};

describe("Intelligent Invoercentrum CTO-synthetische contracten", () => {
  it("accepteert uitsluitend de volledige, fictieve geaccepteerde offerte zonder uitvoeringsclaim", () => {
    expect(validateSyntheticOffer(acceptedOffer)).toEqual([]);
    expect(acceptedOffer.workItems[0].executionStatus).toBe("NOT_CONFIRMED");
    expect(acceptedOffer.expectedResult?.confirmedExecutionCount).toBe(0);
  });

  it("weigert niet-geaccepteerde offertes en iedere activering van persoonsgegevens of live-providerbewijs", () => {
    expect(validateSyntheticOffer({ ...acceptedOffer, offerState: "pending" })).toContain("alleen geaccepteerde offertes mogen als conceptbron worden verwerkt");
    expect(validateSyntheticOffer({ ...acceptedOffer, personalDataEnabled: true })).toContain("persoonsgegevens, gebruikerstoegang en abonnement moeten inactief blijven");
    expect(validateSyntheticOffer({ ...acceptedOffer, acceptanceEvidence: { mode: "synthetic", verifiedWithLiveProvider: true } })).toContain("alleen synthetisch acceptatiebewijs zonder live provider is toegestaan");
  });

  it("maakt een stabiele idempotency- en versiehistoriekoppeling inclusief administratie en bronrecord", () => {
    expect(moneybirdEvidenceKey(acceptedOffer)).toBe("moneybird_simulated:DEMO-ADMIN-001:TEST-OFFER-0001:1");
    expect(moneybirdSourceLineageKey(acceptedOffer)).toBe("moneybird_simulated:DEMO-ADMIN-001:TEST-OFFER-0001");
    expect(CTO_SYNTHETIC_TEST_BATCH).toBe("cto-verify-2026-10-17");
  });

  it("normaliseert de volledige fictieve werkadresidentiteit inclusief toevoeging en blokkeert een onbevestigd adres", () => {
    expect(normalizeAddressKey(acceptedOffer.workSite)).toBe("1234AB-12-A|FICTIEVESTRAAT");
    expect(isSyntheticWorksiteVerified(acceptedOffer.workSite)).toBe(true);
    expect(isSyntheticWorksiteVerified({ ...acceptedOffer.workSite!, status: "UNVERIFIED" })).toBe(false);
    expect(isSyntheticWorksiteVerified(undefined)).toBe(false);
  });

  it("retourneert duplicate en conflict per partnerregel zonder import", () => {
    const csv = [
      "partnerId,sourceRecordId,sourceVersion,evidenceType,propertyIdentifier,worksiteAddress,component,workStatus",
      "p1,r1,v1,manual,OBJECT-1,OBJECT-1,dak,accepted",
      "p1,r1,v1,manual,OBJECT-1,OBJECT-1,dak,accepted",
      "p1,r2,v1,photo,OBJECT-2,OBJECT-1,gevel,unknown",
    ].join("\n");
    const result = validatePartnerCsv(csv);
    expect(result.rows.map((row) => row.result)).toEqual(["accepted_for_review", "duplicate", "conflict"]);
  });

  it("weigert een onvolledige partnerbatch zonder databasewrite", () => {
    const result = validatePartnerCsv("partnerId,component\np1,dak");
    expect(result.rows[0]?.result).toBe("rejected");
    expect(result.rows[0]?.reason).toContain("Ontbrekende kolommen");
  });

  it("accepteert uitsluitend geteste foto- en documenttypen", () => {
    expect(isAllowedEvidenceMime("image/jpeg", "photo")).toBe(true);
    expect(isAllowedEvidenceMime("application/pdf", "document")).toBe(true);
    expect(isAllowedEvidenceMime("text/html", "document")).toBe(false);
    expect(isAllowedEvidenceMime("video/mp4", "photo")).toBe(false);
  });
});
