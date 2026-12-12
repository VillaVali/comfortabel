export const DRAFT_STATUSES = [
  "concept",
  "review_nodig",
  "accepted_for_concept",
  "rejected",
  "published",
  "draft_inactive",
] as const;

export type DraftStatus = (typeof DRAFT_STATUSES)[number];

export const EVIDENCE_TYPES = [
  "moneybird_offer",
  "document",
  "photo",
  "video",
  "manual",
  "partner_batch",
  "public_data",
] as const;

export type EvidenceType = (typeof EVIDENCE_TYPES)[number];
export type PartnerRowResult = "accepted_for_review" | "duplicate" | "conflict" | "rejected";

export const SYNTHETIC_WORKSITE_VERIFIED = "SIMULATED_VERIFIED_FOR_TEST_ONLY" as const;
export const CTO_SYNTHETIC_TEST_BATCH = "cto-verify-2026-10-17" as const;
export const SPRINT2_SYNTHETIC_TEST_BATCH = "sprint2-evidence-verify-2026-10-17" as const;
export const SPRINT3_SYNTHETIC_TEST_BATCH = "sprint3-video-verify-2026-10-17" as const;
export const ISOLATED_SYNTHETIC_TEST_BATCHES = [
  CTO_SYNTHETIC_TEST_BATCH,
  SPRINT2_SYNTHETIC_TEST_BATCH,
  SPRINT3_SYNTHETIC_TEST_BATCH,
] as const;
export type IsolatedSyntheticTestBatch = (typeof ISOLATED_SYNTHETIC_TEST_BATCHES)[number];

export function isIsolatedSyntheticTestBatch(value: string): value is IsolatedSyntheticTestBatch {
  return (ISOLATED_SYNTHETIC_TEST_BATCHES as readonly string[]).includes(value);
}

export type SyntheticWorkSite = {
  street: string;
  houseNumber: string;
  addition?: string;
  houseLetter?: string;
  postalCode: string;
  city: string;
  isSynthetic: boolean;
  status: string;
};

export type SyntheticMoneybirdLine = {
  component: string;
  scope: string;
  scopeEvidence: string;
  executionStatus: "NOT_CONFIRMED" | "CONFIRMED";
  completedAt: string | null;
};

export type SyntheticMoneybirdOffer = {
  fixture: true;
  source: "moneybird_simulated";
  administrationId: string;
  sourceRecordId: string;
  sourceVersion: string;
  offerNumber: string;
  offerState: "accepted" | "pending" | "rejected";
  acceptanceMethod: string;
  acceptedAt: string;
  acceptanceEvidence: {
    mode: "synthetic";
    verifiedWithLiveProvider: boolean;
  };
  workSite?: SyntheticWorkSite;
  billingAddressMatchesWorkSite: boolean;
  customerIdentity: null;
  personalDataEnabled: boolean;
  userAccessEnabled: boolean;
  subscriptionActive: boolean;
  workItems: SyntheticMoneybirdLine[];
  expectedResult?: {
    conceptStatus: "DRAFT_INACTIVE";
    confirmedExecutionCount: number;
    activeUserCount: number;
    invitationCount: number;
    customerFacingChanges: number;
  };
};

export type NormalizedPartnerRow = {
  partnerId: string;
  sourceRecordId: string;
  sourceVersion: string;
  evidenceType: EvidenceType;
  externalProjectId?: string;
  propertyIdentifier?: string;
  worksiteAddress?: string;
  component: string;
  eventDate?: string;
  workStatus: "offered" | "accepted" | "scheduled" | "in_progress" | "completed_verified" | "unknown" | "disputed";
  observation?: string;
  checksum?: string;
  submittedBy?: string;
};

export function normalizePostalCode(value: string): string {
  return value.replace(/\s+/g, "").toUpperCase();
}

export function normalizeAddressKey(address?: SyntheticWorkSite): string | null {
  if (!address) return null;
  const postal = normalizePostalCode(address.postalCode);
  const street = address.street.trim().toUpperCase().replace(/\s+/g, "-");
  const number = address.houseNumber.trim().toUpperCase();
  const addition = address.addition?.trim().toUpperCase().replace(/\s+/g, "-");
  const letter = address.houseLetter?.trim().toUpperCase();
  return [postal, number, addition, letter].filter(Boolean).join("-") + `|${street}`;
}

export function moneybirdEvidenceKey(offer: Pick<SyntheticMoneybirdOffer, "administrationId" | "sourceRecordId" | "sourceVersion">): string {
  return `moneybird_simulated:${offer.administrationId}:${offer.sourceRecordId}:${offer.sourceVersion}`;
}

export function moneybirdSourceLineageKey(offer: Pick<SyntheticMoneybirdOffer, "administrationId" | "sourceRecordId">): string {
  return `moneybird_simulated:${offer.administrationId}:${offer.sourceRecordId}`;
}

export function isSyntheticWorksiteVerified(workSite?: SyntheticWorkSite): boolean {
  return Boolean(
    workSite
      && workSite.isSynthetic === true
      && workSite.status === SYNTHETIC_WORKSITE_VERIFIED
      && normalizeAddressKey(workSite),
  );
}

export function validateSyntheticOffer(offer: SyntheticMoneybirdOffer): string[] {
  const errors: string[] = [];
  if (offer.fixture !== true) errors.push("alleen expliciete synthetische fixtures zijn toegestaan");
  if (offer.source !== "moneybird_simulated") errors.push("bron moet moneybird_simulated zijn");
  if (!offer.administrationId.trim()) errors.push("administrationId ontbreekt");
  if (!offer.sourceRecordId.trim()) errors.push("sourceRecordId ontbreekt");
  if (!offer.sourceVersion.trim()) errors.push("sourceVersion ontbreekt");
  if (!offer.offerNumber.trim()) errors.push("offerNumber ontbreekt");
  if (offer.offerState !== "accepted") errors.push("alleen geaccepteerde offertes mogen als conceptbron worden verwerkt");
  if (!offer.acceptanceMethod.trim()) errors.push("acceptanceMethod ontbreekt");
  if (Number.isNaN(Date.parse(offer.acceptedAt))) errors.push("acceptedAt is ongeldig");
  if (offer.acceptanceEvidence.mode !== "synthetic" || offer.acceptanceEvidence.verifiedWithLiveProvider) {
    errors.push("alleen synthetisch acceptatiebewijs zonder live provider is toegestaan");
  }
  if (offer.customerIdentity !== null || offer.personalDataEnabled || offer.userAccessEnabled || offer.subscriptionActive) {
    errors.push("persoonsgegevens, gebruikerstoegang en abonnement moeten inactief blijven");
  }
  if (!Array.isArray(offer.workItems) || offer.workItems.length === 0) errors.push("minimaal één offerte-regel vereist");
  for (const line of offer.workItems ?? []) {
    if (!line.component.trim() || !line.scope.trim() || !line.scopeEvidence.trim()) {
      errors.push("iedere offerte-regel heeft component, scope en bronverwijzing nodig");
    }
    if (line.executionStatus !== "NOT_CONFIRMED" || line.completedAt !== null) {
      errors.push("een offerte zonder opleverbewijs mag geen uitvoering bevestigen");
    }
  }
  if (offer.workSite && (!offer.workSite.street.trim() || !offer.workSite.houseNumber.trim() || !offer.workSite.postalCode.trim() || !offer.workSite.city.trim())) {
    errors.push("een opgegeven werkadres moet volledig zijn");
  }
  return Array.from(new Set(errors));
}

export function parseSimpleCsv(csv: string): string[][] {
  return csv
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const cells: string[] = [];
      let cell = "";
      let quoted = false;
      for (let index = 0; index < line.length; index += 1) {
        const char = line[index];
        if (char === '"') {
          if (quoted && line[index + 1] === '"') {
            cell += '"';
            index += 1;
          } else {
            quoted = !quoted;
          }
        } else if (char === "," && !quoted) {
          cells.push(cell.trim());
          cell = "";
        } else {
          cell += char;
        }
      }
      cells.push(cell.trim());
      return cells;
    });
}

export function validatePartnerCsv(csv: string): {
  headers: string[];
  rows: Array<{ result: PartnerRowResult; rowNumber: number; data: Partial<NormalizedPartnerRow>; reason?: string }>;
} {
  const records = parseSimpleCsv(csv);
  if (records.length === 0) return { headers: [], rows: [] };
  const headers = records[0].map((header) => header.trim());
  const required = ["partnerId", "sourceRecordId", "sourceVersion", "evidenceType", "component", "workStatus"];
  const missing = required.filter((header) => !headers.includes(header));
  if (missing.length > 0) {
    return { headers, rows: [{ result: "rejected", rowNumber: 1, data: {}, reason: `Ontbrekende kolommen: ${missing.join(", ")}` }] };
  }
  const seen = new Set<string>();
  const rows = records.slice(1).map((cells, index) => {
    const rowNumber = index + 2;
    const data = Object.fromEntries(headers.map((header, cellIndex) => [header, cells[cellIndex] ?? ""])) as Partial<NormalizedPartnerRow>;
    const key = `${data.partnerId}:${data.sourceRecordId}:${data.sourceVersion}`;
    if (!data.partnerId || !data.sourceRecordId || !data.sourceVersion || !data.component) {
      return { result: "rejected" as const, rowNumber, data, reason: "partnerId, sourceRecordId, sourceVersion en component zijn verplicht" };
    }
    if (!EVIDENCE_TYPES.includes(data.evidenceType as EvidenceType)) {
      return { result: "rejected" as const, rowNumber, data, reason: "evidenceType is ongeldig" };
    }
    if (seen.has(key)) return { result: "duplicate" as const, rowNumber, data, reason: "dubbele sleutel binnen batch" };
    seen.add(key);
    if (data.propertyIdentifier && data.worksiteAddress && data.propertyIdentifier !== data.worksiteAddress) {
      return { result: "conflict" as const, rowNumber, data, reason: "objectidentiteit en werkadres spreken elkaar tegen" };
    }
    return { result: "accepted_for_review" as const, rowNumber, data };
  });
  return { headers, rows };
}

export function isAllowedEvidenceMime(mimeType: string, evidenceType: EvidenceType): boolean {
  const normalized = mimeType.toLowerCase().split(";")[0];
  if (evidenceType === "photo") return ["image/jpeg", "image/png", "image/webp"].includes(normalized);
  // Sprint 2 supports PDF evidence only; Word parsing stays out until a separate sanitisation gate.
  if (evidenceType === "document") return normalized === "application/pdf";
  return false;
}

export const MAX_CONCEPT_DOCUMENT_BYTES = 20 * 1024 * 1024;
// Sprint 3 keeps memory bounded per request; the whole video never passes the server at once.
export const MAX_SYNTHETIC_VIDEO_BYTES = 32 * 1024 * 1024;
export const MAX_VIDEO_CHUNK_BYTES = 2 * 1024 * 1024;
export const MAX_VIDEO_CHUNKS = 32;
export const SYNTHETIC_VIDEO_MARKER = "COMFORTABEL_SYNTHETIC_VIDEO_V1" as const;
export const SYNTHETIC_VIDEO_FIXTURE_IDS = ["video-fixture-3chunk-v1", "video-fixture-4chunk-v1"] as const;
export type SyntheticVideoFixtureId = (typeof SYNTHETIC_VIDEO_FIXTURE_IDS)[number];

export function isSyntheticVideoFixtureId(value: string): value is SyntheticVideoFixtureId {
  return (SYNTHETIC_VIDEO_FIXTURE_IDS as readonly string[]).includes(value);
}


// ─── Sprint 4 — fixed 100-record synthetic verification corpus ───────────────
export const SPRINT4_SYNTHETIC_TEST_BATCH = "sprint4-batch-verify-2026-10-17" as const;
export const SPRINT4_EXPECTED_RECORD_COUNT = 100 as const;
export const SPRINT4_BATCH_PAGE_SIZE = 25 as const;

export type Sprint4SourceKind =
  | "moneybird_offer"
  | "photo_report"
  | "pdf_report"
  | "inspection_result"
  | "video_observation"
  | "video_transcript_unavailable"
  | "address_conflict"
  | "missing_address"
  | "invalid_source"
  | "technical_retry";

export type Sprint4Disposition = "process" | "duplicate" | "review" | "reject" | "retry_then_process";

export type Sprint4ManifestRecord = {
  ordinal: number;
  recordKey: string;
  sourceReference: string;
  sourceVersion: string;
  sourceKind: Sprint4SourceKind;
  expectedDisposition: Sprint4Disposition;
  payloadHash: string;
  offer?: SyntheticMoneybirdOffer;
  reason?: string;
};

export type Sprint4ExpectedCounts = {
  offered: number;
  processed: number;
  duplicates: number;
  reviewRequired: number;
  rejected: number;
  technicalRetriesResolved: number;
  finalTechnicalErrors: number;
};

export const SPRINT4_EXPECTED_COUNTS: Sprint4ExpectedCounts = {
  offered: 100,
  processed: 65,
  duplicates: 10,
  reviewRequired: 13,
  rejected: 12,
  technicalRetriesResolved: 5,
  finalTechnicalErrors: 0,
};

/** Stable recursive JSON rendering prevents key-order from creating a false conflict. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const object = value as Record<string, unknown>;
  return `{${Object.keys(object).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(object[key])}`).join(",")}}`;
}

export function sprint4Sha256(value: unknown): string {
  // Client-side-compatible deterministic hash surrogate; server performs the
  // cryptographic SHA-256 for persisted audit/record data.
  let hash = 2166136261;
  for (const char of canonicalJson(value)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return `fixture-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

function sprint4Worksite(sequence: number): SyntheticWorkSite {
  return {
    street: `Proefstraat ${String(sequence).padStart(2, "0")}`,
    houseNumber: String((sequence % 80) + 1),
    addition: "S",
    postalCode: `${String(1000 + sequence).slice(-4)} AB`,
    city: "Synthetica",
    isSynthetic: true,
    status: SYNTHETIC_WORKSITE_VERIFIED,
  };
}

const SPRINT4_PROCESS_KINDS: readonly Sprint4SourceKind[] = [
  "moneybird_offer", "photo_report", "pdf_report", "inspection_result", "video_observation", "video_transcript_unavailable",
] as const;

function sprint4Offer(sourceReference: string, sourceVersion: string, sequence: number, workSite: SyntheticWorkSite | undefined, variant = "basis"): SyntheticMoneybirdOffer {
  return {
    fixture: true,
    source: "moneybird_simulated",
    administrationId: "SPRINT4-SYNTHETIC-ADMIN",
    sourceRecordId: sourceReference,
    sourceVersion,
    offerNumber: `S4-${sourceReference}-${sourceVersion}`,
    offerState: "accepted",
    acceptanceMethod: "synthetic_batch_acceptance",
    acceptedAt: "2026-10-17T12:00:00+02:00",
    acceptanceEvidence: { mode: "synthetic", verifiedWithLiveProvider: false },
    workSite,
    billingAddressMatchesWorkSite: false,
    customerIdentity: null,
    personalDataEnabled: false,
    userAccessEnabled: false,
    subscriptionActive: false,
    workItems: [{
      component: ["dak", "gevel", "installatie", "badkamer", "vloer", "kozijnen"][sequence % 6],
      scope: `Synthetische scope ${variant} voor bron ${sourceReference}`,
      scopeEvidence: `${sourceReference}:${sourceVersion}`,
      executionStatus: "NOT_CONFIRMED",
      completedAt: null,
    }],
    expectedResult: { conceptStatus: "DRAFT_INACTIVE", confirmedExecutionCount: 0, activeUserCount: 0, invitationCount: 0, customerFacingChanges: 0 },
  };
}

/**
 * Returns exactly 100 deterministic source records:
 * 65 terminally processed (five with a resolved retry; five retained v2 versions),
 * 10 exact replays, 13 review cases and 12 rejected incomplete cases.
 */
export function createSprint4SyntheticManifest(): Sprint4ManifestRecord[] {
  const records: Sprint4ManifestRecord[] = [];
  const processedOffers = new Map<string, SyntheticMoneybirdOffer>();
  const add = (input: Omit<Sprint4ManifestRecord, "ordinal" | "recordKey" | "payloadHash">) => {
    const ordinal = records.length + 1;
    const payloadHash = sprint4Sha256({ sourceReference: input.sourceReference, sourceVersion: input.sourceVersion, sourceKind: input.sourceKind, offer: input.offer, reason: input.reason });
    records.push({ ...input, ordinal, recordKey: `S4-${String(ordinal).padStart(3, "0")}`, payloadHash });
  };

  for (let index = 1; index <= 60; index += 1) {
    const sourceReference = `S4-SOURCE-${String(index).padStart(3, "0")}`;
    const offer = sprint4Offer(sourceReference, "1", index, sprint4Worksite(index));
    processedOffers.set(`${sourceReference}:1`, offer);
    add({ sourceReference, sourceVersion: "1", sourceKind: SPRINT4_PROCESS_KINDS[(index - 1) % SPRINT4_PROCESS_KINDS.length]!, expectedDisposition: index <= 5 ? "retry_then_process" : "process", offer });
  }
  for (let index = 1; index <= 5; index += 1) {
    const sourceReference = `S4-SOURCE-${String(index).padStart(3, "0")}`;
    const offer = sprint4Offer(sourceReference, "2", index, sprint4Worksite(index), "versie-2");
    processedOffers.set(`${sourceReference}:2`, offer);
    add({ sourceReference, sourceVersion: "2", sourceKind: SPRINT4_PROCESS_KINDS[(index + 1) % SPRINT4_PROCESS_KINDS.length]!, expectedDisposition: "process", offer });
  }
  for (let index = 1; index <= 10; index += 1) {
    const sourceReference = `S4-SOURCE-${String(index).padStart(3, "0")}`;
    add({ sourceReference, sourceVersion: "1", sourceKind: "moneybird_offer", expectedDisposition: "duplicate", offer: processedOffers.get(`${sourceReference}:1`)! });
  }
  for (let index = 11; index <= 14; index += 1) {
    const sourceReference = `S4-SOURCE-${String(index).padStart(3, "0")}`;
    add({ sourceReference, sourceVersion: "1", sourceKind: "address_conflict", expectedDisposition: "review", offer: sprint4Offer(sourceReference, "1", index, sprint4Worksite(index), "tegenstrijdige-versie"), reason: "Dezelfde bronversie bevat een afwijkende canonieke inhoud." });
  }
  for (let index = 1; index <= 4; index += 1) {
    const sourceReference = `S4-ADDRESS-CONFLICT-${String(index).padStart(3, "0")}`;
    add({ sourceReference, sourceVersion: "1", sourceKind: "address_conflict", expectedDisposition: "review", reason: "Synthetische objectidentiteit en werkadres spreken elkaar tegen." });
  }
  for (let index = 1; index <= 12; index += 1) {
    const sourceReference = `S4-INCOMPLETE-${String(index).padStart(3, "0")}`;
    add({ sourceReference, sourceVersion: "1", sourceKind: "invalid_source", expectedDisposition: "reject", reason: "Verplichte synthetische bronvelden ontbreken of zijn ongeldig." });
  }
  for (let index = 1; index <= 5; index += 1) {
    const sourceReference = `S4-UNBOUND-${String(index).padStart(3, "0")}`;
    add({ sourceReference, sourceVersion: "1", sourceKind: "missing_address", expectedDisposition: "review", offer: sprint4Offer(sourceReference, "1", index, undefined), reason: "Geldige bron zonder expliciet geverifieerd synthetisch werkadres." });
  }

  if (records.length !== SPRINT4_EXPECTED_RECORD_COUNT) throw new Error("Sprint 4-manifest bevat niet exact 100 records.");
  return records;
}


// ─── Sprint 5 — durable 5,000-source synthetic queue corpus ──────────────────
// Server-side generated only; contains no customer identities, real addresses,
// files, provider calls or active-passport mutations.
export const SPRINT5_SYNTHETIC_TEST_BATCH = "sprint5-queue-verify-2026-10-17" as const;
export const SPRINT5_SYNTHETIC_TENANT_KEY = "synthetic-isolated-tenant-v1" as const;
export const SPRINT5_FIXTURE_SET_VERSION = "sprint5-corpus-v1" as const;
export const SPRINT5_EXPECTED_RECORD_COUNT = 5_000 as const;
export const SPRINT5_DEFAULT_CONCURRENCY = 4 as const;
export const SPRINT5_MAX_CONCURRENCY = 8 as const;
export const SPRINT5_MAX_ATTEMPTS = 3 as const;
export const SPRINT5_LEASE_MS = 30_000 as const;
export const SPRINT5_BACKOFF_BASE_MS = 25 as const;
export const SPRINT5_BACKOFF_CAP_MS = 500 as const;

export type Sprint5SourceKind =
  | "moneybird_offer" | "photo_evidence" | "pdf_evidence" | "inspection_result"
  | "video_observation" | "document_revision" | "replayed_source"
  | "missing_worksite" | "object_conflict" | "invalid_file_metadata"
  | "invalid_source" | "transient_database_fault" | "persistent_processing_fault";
export type Sprint5Disposition = "process" | "duplicate" | "review" | "reject" | "retry_then_process" | "dead_letter";
export type Sprint5ManifestRecord = {
  ordinal: number; recordKey: string; sourceReference: string; sourceVersion: string;
  sourceKind: Sprint5SourceKind; expectedDisposition: Sprint5Disposition; payloadHash: string;
  offer?: SyntheticMoneybirdOffer; reasonCode?: string;
};
export type Sprint5ExpectedCounts = {
  offered: number; processed: number; duplicates: number; reviewRequired: number;
  rejected: number; deadLetter: number; retriesResolved: number; technicalFailures: number;
  uniqueSyntheticWorksites: number; draftPassports: number;
};
export const SPRINT5_EXPECTED_COUNTS: Sprint5ExpectedCounts = {
  offered: 5_000, processed: 3_600, duplicates: 500, reviewRequired: 500,
  rejected: 300, deadLetter: 100, retriesResolved: 100, technicalFailures: 100,
  uniqueSyntheticWorksites: 3_500, draftPassports: 3_600,
};

function sprint5Worksite(sequence: number): SyntheticWorkSite {
  return {
    street: `Synthetische Proeflaan ${String(sequence).padStart(4, "0")}`,
    houseNumber: String((sequence % 90) + 1), addition: "Q",
    postalCode: `${String(1000 + (sequence % 8_000)).padStart(4, "0")} ZZ`, city: "Teststad",
    isSynthetic: true, status: SYNTHETIC_WORKSITE_VERIFIED,
  };
}
function sprint5Offer(sourceReference: string, sourceVersion: string, sequence: number, workSite: SyntheticWorkSite | undefined, sourceKind: Sprint5SourceKind): SyntheticMoneybirdOffer {
  return {
    fixture: true, source: "moneybird_simulated", administrationId: "SPRINT5-SYNTHETIC-ADMIN",
    sourceRecordId: sourceReference, sourceVersion, offerNumber: `S5-${sourceReference}-${sourceVersion}`,
    offerState: "accepted", acceptanceMethod: "synthetic_queue_acceptance", acceptedAt: "2026-10-17T12:00:00+02:00",
    acceptanceEvidence: { mode: "synthetic", verifiedWithLiveProvider: false }, workSite, billingAddressMatchesWorkSite: false,
    customerIdentity: null, personalDataEnabled: false, userAccessEnabled: false, subscriptionActive: false,
    workItems: [{
      component: ["dak", "gevel", "installatie", "badkamer", "vloer", "kozijnen"][sequence % 6]!,
      scope: `Synthetische ${sourceKind}-registratie voor bron ${sourceReference}`,
      scopeEvidence: `${sourceReference}:${sourceVersion}:synthetic-only`, executionStatus: "NOT_CONFIRMED", completedAt: null,
    }],
    expectedResult: { conceptStatus: "DRAFT_INACTIVE", confirmedExecutionCount: 0, activeUserCount: 0, invitationCount: 0, customerFacingChanges: 0 },
  };
}

/** Exactly 5,000 deterministic source envelopes. */
export function createSprint5SyntheticManifest(): Sprint5ManifestRecord[] {
  const records: Sprint5ManifestRecord[] = [];
  const sourceKinds: readonly Sprint5SourceKind[] = ["moneybird_offer", "photo_evidence", "pdf_evidence", "inspection_result", "video_observation", "document_revision"];
  const add = (input: Omit<Sprint5ManifestRecord, "ordinal" | "recordKey" | "payloadHash">) => {
    const ordinal = records.length + 1;
    records.push({ ...input, ordinal, recordKey: `S5-${String(ordinal).padStart(5, "0")}`, payloadHash: sprint4Sha256({ fixtureSet: SPRINT5_FIXTURE_SET_VERSION, ...input }) });
  };
  for (let index = 1; index <= 3_500; index += 1) {
    const sourceReference = `S5-SOURCE-${String(index).padStart(5, "0")}`;
    const sourceKind = sourceKinds[(index - 1) % sourceKinds.length]!;
    add({ sourceReference, sourceVersion: "1", sourceKind: index <= 100 ? "transient_database_fault" : sourceKind, expectedDisposition: index <= 100 ? "retry_then_process" : "process", offer: sprint5Offer(sourceReference, "1", index, sprint5Worksite(index), sourceKind), reasonCode: index <= 100 ? "synthetic_temporary_database_unavailable" : undefined });
  }
  for (let index = 1; index <= 100; index += 1) {
    const sourceReference = `S5-SOURCE-${String(index).padStart(5, "0")}`;
    add({ sourceReference, sourceVersion: "2", sourceKind: "document_revision", expectedDisposition: "process", offer: sprint5Offer(sourceReference, "2", index, sprint5Worksite(index), "document_revision") });
  }
  for (let index = 101; index <= 600; index += 1) {
    const sourceReference = `S5-SOURCE-${String(index).padStart(5, "0")}`;
    const sourceKind = sourceKinds[(index - 1) % sourceKinds.length]!;
    add({ sourceReference, sourceVersion: "1", sourceKind: "replayed_source", expectedDisposition: "duplicate", offer: sprint5Offer(sourceReference, "1", index, sprint5Worksite(index), sourceKind) });
  }
  for (let index = 1; index <= 250; index += 1) {
    const sourceReference = `S5-UNBOUND-${String(index).padStart(4, "0")}`;
    add({ sourceReference, sourceVersion: "1", sourceKind: "missing_worksite", expectedDisposition: "review", offer: sprint5Offer(sourceReference, "1", index, undefined, "missing_worksite"), reasonCode: "synthetic_worksite_missing" });
  }
  for (let index = 1; index <= 250; index += 1) add({ sourceReference: `S5-CONFLICT-${String(index).padStart(4, "0")}`, sourceVersion: "1", sourceKind: "object_conflict", expectedDisposition: "review", reasonCode: "synthetic_object_identity_conflict" });
  for (let index = 1; index <= 300; index += 1) add({ sourceReference: `S5-INVALID-${String(index).padStart(4, "0")}`, sourceVersion: "1", sourceKind: index <= 150 ? "invalid_file_metadata" : "invalid_source", expectedDisposition: "reject", reasonCode: "synthetic_invalid_metadata_or_source" });
  for (let index = 1; index <= 100; index += 1) add({ sourceReference: `S5-DLQ-${String(index).padStart(4, "0")}`, sourceVersion: "1", sourceKind: "persistent_processing_fault", expectedDisposition: "dead_letter", reasonCode: "synthetic_persistent_processing_fault" });
  if (records.length !== SPRINT5_EXPECTED_RECORD_COUNT) throw new Error("Sprint 5-manifest bevat niet exact 5.000 records.");
  return records;
}


// ─── Sprint 6 — versioned synthetic partner intake contract ─────────────────
export const SPRINT6_SYNTHETIC_TEST_BATCH = "sprint6-partner-intake-verify-2026-10-17" as const;
export const PARTNER_CONTRACT_VERSION = "comfortabel.partner-intake/v1" as const;
export const PARTNER_PURPOSE = "concept_intake_review" as const;
export const PARTNER_ALLOWED_FIELDS = [
  "source_ids",
  "object_ref",
  "work_address",
  "work_items",
  "evidence_metadata",
] as const;
export const PARTNER_FORBIDDEN_FIELDS = [
  "propertyId", "customerId", "ownerId", "memberId", "userId", "email", "phone", "name", "billingAddress", "paymentData",
] as const;
export const PARTNER_MAX_REQUEST_BYTES = 256 * 1024;
export const PARTNER_MAX_CSV_ROWS = 100;
export const PARTNER_MAX_FIELD_LENGTH = 1_000;

export type PartnerChannel = "csv" | "json" | "api_json" | "api_csv";
export type PartnerScope = "submit:csv" | "submit:json" | "submit:api" | "receipt:read";
// A factuur may evidence invoicing but can never independently evidence work completion.
export type PartnerDocumentType = "offer" | "invoice" | "acceptance" | "completion_report" | "inspection_report" | "other";
export type PartnerOfferState = "offered" | "not_offered" | "unknown";
export type PartnerAcceptanceState = "accepted" | "not_accepted" | "unknown";
export type PartnerCompletionState = "not_completed" | "completed_claimed" | "completed_verified" | "unknown" | "disputed";
export type PartnerEvidenceRole = "offer" | "invoice" | "acceptance" | "completion" | "supporting";

export type PartnerEvidenceReference = {
  evidenceId: string;
  evidenceVersion: string;
  role: PartnerEvidenceRole;
  sha256: string;
  mimeType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
};

export type PartnerWorkItem = {
  sourceLineId: string;
  component: { code: string; label: string };
  scope: string;
  offerState: PartnerOfferState;
  acceptanceState: PartnerAcceptanceState;
  completionState: PartnerCompletionState;
  reliability: { score: number; basis: string };
  evidenceRefs: PartnerEvidenceReference[];
};

export type PartnerIntakeEnvelope = {
  contractVersion: typeof PARTNER_CONTRACT_VERSION;
  tenantId: string;
  partnerOrganizationId: string;
  submissionId: string;
  purpose: typeof PARTNER_PURPOSE;
  allowedFields: Array<(typeof PARTNER_ALLOWED_FIELDS)[number]>;
  retention: { class: "partner_concept_standard"; requestedUntil: string };
  source: {
    system: string;
    accountId: string;
    documentId: string;
    documentVersion: string;
    documentType: PartnerDocumentType;
    issuedAt: string;
    dataAt?: string;
  };
  object: {
    objectRef: { scheme: string; value: string };
    workAddress?: { street: string; houseNumber: string; addition?: string; postalCode: string; city: string; countryCode: "NL" };
  };
  workItems: PartnerWorkItem[];
};

export type Sprint6PartnerProfile = {
  tenantId: string;
  organizationId: string;
  displayName: string;
  channels: PartnerChannel[];
  scopes: PartnerScope[];
  requestLimitPerMinute: number;
  rowLimitPerDay: number;
};

export const SPRINT6_PARTNER_PROFILES: readonly Sprint6PartnerProfile[] = [
  { tenantId: "s6-tenant-delta", organizationId: "S6-CSV-Delta", displayName: "Delta Bouwdata (synthetisch)", channels: ["csv"], scopes: ["submit:csv"], requestLimitPerMinute: 20, rowLimitPerDay: 100 },
  { tenantId: "s6-tenant-echo", organizationId: "S6-JSON-Echo", displayName: "Echo Onderhoudsdata (synthetisch)", channels: ["json"], scopes: ["submit:json", "receipt:read"], requestLimitPerMinute: 20, rowLimitPerDay: 100 },
  { tenantId: "s6-tenant-foxtrot", organizationId: "S6-API-Foxtrot", displayName: "Foxtrot Inspectie-API (synthetisch)", channels: ["api_json", "api_csv"], scopes: ["submit:api", "receipt:read"], requestLimitPerMinute: 4, rowLimitPerDay: 100 },
] as const;

export function isSprint6SyntheticBatch(value: string): value is typeof SPRINT6_SYNTHETIC_TEST_BATCH {
  return value === SPRINT6_SYNTHETIC_TEST_BATCH;
}

export function syntheticPartnerRetentionUntil(): string {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + 7);
  return date.toISOString();
}

export function createSprint6SyntheticEnvelope(profile: Sprint6PartnerProfile, options?: {
  documentId?: string;
  documentVersion?: string;
  documentType?: PartnerDocumentType;
  workAddress?: PartnerIntakeEnvelope["object"]["workAddress"];
  offerState?: PartnerOfferState;
  acceptanceState?: PartnerAcceptanceState;
  completionState?: PartnerCompletionState;
}): PartnerIntakeEnvelope {
  const documentId = options?.documentId ?? `${profile.organizationId}-DOC-001`;
  const version = options?.documentVersion ?? "1";
  // Keep synthetic fixtures inside the existing 30-day partner policy.
  // The former fixed historical date expired as the test suite lived on.
  const requestedUntil = syntheticPartnerRetentionUntil();
  const hasWorkAddressOverride = Boolean(options && Object.prototype.hasOwnProperty.call(options, "workAddress"));
  const workAddress = hasWorkAddressOverride
    ? options?.workAddress
    : { street: "Synthetische Partnerstraat", houseNumber: "6", postalCode: "1234 SP", city: "Teststad", countryCode: "NL" as const };
  return {
    contractVersion: PARTNER_CONTRACT_VERSION,
    tenantId: profile.tenantId,
    partnerOrganizationId: profile.organizationId,
    submissionId: `${profile.organizationId}-SUB-${version}`,
    purpose: PARTNER_PURPOSE,
    allowedFields: [...PARTNER_ALLOWED_FIELDS],
    retention: { class: "partner_concept_standard", requestedUntil },
    source: {
      system: "synthetic_partner_system",
      accountId: `${profile.organizationId}-ACCOUNT`,
      documentId,
      documentVersion: version,
      documentType: options?.documentType ?? "offer",
      issuedAt: "2026-10-17T12:00:00.000Z",
      dataAt: "2026-10-17",
    },
    object: {
      objectRef: { scheme: "synthetic_partner_project", value: `${profile.organizationId}-PROJECT-001` },
      ...(workAddress ? { workAddress } : {}),
    },
    workItems: [{
      sourceLineId: "1",
      component: { code: "roof.covering", label: "Dakbedekking" },
      scope: "Synthetische partnerregistratie — geen actief woningdossier",
      offerState: options?.offerState ?? "offered",
      acceptanceState: options?.acceptanceState ?? "unknown",
      completionState: options?.completionState ?? "not_completed",
      reliability: { score: 70, basis: "synthetic_partner_document" },
      evidenceRefs: [{
        evidenceId: `${profile.organizationId}-EVIDENCE-001`, evidenceVersion: "1", role: "offer",
        sha256: "a".repeat(64), mimeType: "application/pdf",
      }],
    }],
  };
}


// ─── Sprint 7A — controlled historical-onboarding rehearsal ─────────────────
// The manifest is server-side only. It contains neither names, addresses nor
// external provider identifiers and cannot be supplied by a browser or partner.
export const SPRINT7A_SYNTHETIC_TEST_BATCH = "sprint7a-historical-onboarding-verify-2026-10-17" as const;
export const SPRINT7A_CASE_KEYS = ["001", "002", "003", "004", "005"] as const;
export type Sprint7aCaseKey = (typeof SPRINT7A_CASE_KEYS)[number];
export type Sprint7aSourceStatus = "registered" | "rejected";
export type Sprint7aObjectStatus = "verified" | "missing" | "conflict";
export type Sprint7aEvidenceStatus = "complete" | "missing";

export type Sprint7aFixture = {
  fixture: true;
  caseKey: Sprint7aCaseKey;
  label: string;
  sourceReference: string;
  sourceStatus: Sprint7aSourceStatus;
  objectVerificationStatus: Sprint7aObjectStatus;
  evidenceStatus: Sprint7aEvidenceStatus;
  redactedReason?: string;
};

export const SPRINT7A_SYNTHETIC_FIXTURES: readonly Sprint7aFixture[] = [
  { fixture: true, caseKey: "001", label: "Historisch testdossier 001", sourceReference: "S7A-FIXTURE-001", sourceStatus: "registered", objectVerificationStatus: "verified", evidenceStatus: "complete" },
  { fixture: true, caseKey: "002", label: "Historisch testdossier 002", sourceReference: "S7A-FIXTURE-002", sourceStatus: "registered", objectVerificationStatus: "missing", evidenceStatus: "missing", redactedReason: "Synthetisch werkobject en bewijsset zijn onvolledig." },
  { fixture: true, caseKey: "003", label: "Historisch testdossier 003", sourceReference: "S7A-FIXTURE-003", sourceStatus: "registered", objectVerificationStatus: "conflict", evidenceStatus: "complete", redactedReason: "Synthetische objectreferenties spreken elkaar tegen." },
  { fixture: true, caseKey: "004", label: "Historisch testdossier 004", sourceReference: "S7A-FIXTURE-004", sourceStatus: "rejected", objectVerificationStatus: "verified", evidenceStatus: "complete", redactedReason: "Synthetische bronregistratie is afgewezen." },
  { fixture: true, caseKey: "005", label: "Historisch testdossier 005", sourceReference: "S7A-FIXTURE-005", sourceStatus: "registered", objectVerificationStatus: "verified", evidenceStatus: "complete" },
] as const;

export function isSprint7aSyntheticBatch(value: string): value is typeof SPRINT7A_SYNTHETIC_TEST_BATCH {
  return value === SPRINT7A_SYNTHETIC_TEST_BATCH;
}

export function assertSprint7aFixture(input: Sprint7aFixture): void {
  if (input.fixture !== true || !SPRINT7A_CASE_KEYS.includes(input.caseKey) || !input.sourceReference.startsWith("S7A-FIXTURE-")) {
    throw new Error("Alleen de vaste synthetische Sprint 7A-fixtures zijn toegestaan.");
  }
  const serialized = JSON.stringify(input).toLowerCase();
  const forbidden = ["moneybird", "email", "phone", "customer", "property", "user", "member", "invitation", "address", "http", "token", "secret"];
  if (forbidden.some((term) => serialized.includes(term))) throw new Error("Sprint 7A-fixture bevat een niet-toegestaan veld of bronlabel.");
}

export function createSprint7aFixtures(): Sprint7aFixture[] {
  return SPRINT7A_SYNTHETIC_FIXTURES.map((fixture) => ({ ...fixture }));
}
