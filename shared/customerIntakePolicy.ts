export const CUSTOMER_INTAKE_POLICY_VERSION = "customer-intake-policy-2026-10-30-v1" as const;

export type CustomerSourceCategory =
  | "historical_own_customer"
  | "current_own_customer"
  | "new_customer_request"
  | "partner_customer";

export type CustomerIntakePolicy = {
  category: CustomerSourceCategory;
  label: string;
  purpose: string;
  allowedData: readonly string[];
  excludedData: readonly string[];
  requiresSourceReview: boolean;
  requiresPartnerAgreement: boolean;
  customerAccessOnImport: false;
  accountCreatedOnImport: false;
  accountActivatedOnImport: false;
  emailSentOnImport: false;
  marketingEnabledOnImport: false;
  matiIndexedOnImport: false;
  paymentEnabledOnImport: false;
  retentionDays: number | null;
};

const COMMON_EXCLUDED_DATA = [
  "gegevens van derden zonder doelbinding",
  "bijzondere persoonsgegevens tenzij afzonderlijk noodzakelijk en beoordeeld",
  "wachtwoorden, tokens en providergeheimen",
] as const;

export const CUSTOMER_INTAKE_POLICIES: readonly CustomerIntakePolicy[] = [
  {
    category: "historical_own_customer",
    label: "Historische eigen klant",
    purpose: "Overzetten van aantoonbaar eigen klant- en woningdossier voor continuïteit van dienstverlening.",
    allowedData: ["klantidentiteit", "woningidentiteit", "relevante onderhoudshistorie", "bron- en reviewmetadata"],
    excludedData: COMMON_EXCLUDED_DATA,
    requiresSourceReview: true,
    requiresPartnerAgreement: false,
    customerAccessOnImport: false,
    accountCreatedOnImport: false,
    accountActivatedOnImport: false,
    emailSentOnImport: false,
    marketingEnabledOnImport: false,
    matiIndexedOnImport: false,
    paymentEnabledOnImport: false,
    retentionDays: 180,
  },
  {
    category: "current_own_customer",
    label: "Huidige eigen klant",
    purpose: "Bijhouden van een bestaand eigen klantdossier zonder automatische portaalactivatie.",
    allowedData: ["actuele klantidentiteit", "woningidentiteit", "relevante onderhouds- en servicegegevens", "bronmetadata"],
    excludedData: COMMON_EXCLUDED_DATA,
    requiresSourceReview: true,
    requiresPartnerAgreement: false,
    customerAccessOnImport: false,
    accountCreatedOnImport: false,
    accountActivatedOnImport: false,
    emailSentOnImport: false,
    marketingEnabledOnImport: false,
    matiIndexedOnImport: false,
    paymentEnabledOnImport: false,
    retentionDays: 180,
  },
  {
    category: "new_customer_request",
    label: "Nieuwe klant of aanvraag",
    purpose: "Registreren en beoordelen van een aanvraag; dit is geen klantactivatie.",
    allowedData: ["aanvraagidentiteit", "woonvraag", "contactkeuzes", "herkomst- en auditmetadata"],
    excludedData: ["woningdossier zonder doel en bevoegdheid", ...COMMON_EXCLUDED_DATA],
    requiresSourceReview: true,
    requiresPartnerAgreement: false,
    customerAccessOnImport: false,
    accountCreatedOnImport: false,
    accountActivatedOnImport: false,
    emailSentOnImport: false,
    marketingEnabledOnImport: false,
    matiIndexedOnImport: false,
    paymentEnabledOnImport: false,
    retentionDays: 90,
  },
  {
    category: "partner_customer",
    label: "Partnerklant",
    purpose: "Verwerken binnen een afzonderlijk partnerdoel, met afgescheiden tenant-, contract- en toegangsgrenzen.",
    allowedData: ["contractueel afgesproken klantvelden", "woningidentiteit voor afgesproken doel", "bron- en reviewmetadata"],
    excludedData: ["partnerdata buiten contractscope", ...COMMON_EXCLUDED_DATA],
    requiresSourceReview: true,
    requiresPartnerAgreement: true,
    customerAccessOnImport: false,
    accountCreatedOnImport: false,
    accountActivatedOnImport: false,
    emailSentOnImport: false,
    marketingEnabledOnImport: false,
    matiIndexedOnImport: false,
    paymentEnabledOnImport: false,
    retentionDays: null,
  },
] as const;

export function getCustomerIntakePolicy(category: CustomerSourceCategory): CustomerIntakePolicy {
  const policy = CUSTOMER_INTAKE_POLICIES.find((candidate) => candidate.category === category);
  if (!policy) throw new Error(`Onbekende klantinvoercategorie: ${category}`);
  return policy;
}

export const CUSTOMER_INTAKE_SAFETY_INVARIANTS = {
  importDoesNotGrantAccess: true,
  importDoesNotSendMessages: true,
  importDoesNotIndexMati: true,
  importDoesNotEnableMarketing: true,
  importDoesNotEnablePayment: true,
  activationIsSeparateAction: true,
  sourceCategoryRecorded: true,
  duplicateCheckRequired: true,
  deviationNeedsTargetedReview: true,
} as const;
