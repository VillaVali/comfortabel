export type ProtectedCapability =
  | "email"
  | "ai"
  | "public_data"
  | "partner_intake"
  | "document_storage"
  | "customer_activation"
  | "historical_import";

/**
 * VV-2026-007 emergency release boundary.
 *
 * These capabilities stay closed until a separately reviewed, explicitly
 * authorised release implements operational provider evidence, legal approval
 * and the corresponding production controls. This is deliberately not an
 * environment toggle: a configuration mistake must never reopen the surface.
 */
const CLOSED_CAPABILITIES: ReadonlySet<ProtectedCapability> = new Set<ProtectedCapability>([
  "email",
  "public_data",
  "partner_intake",
  "document_storage",
  "customer_activation",
  "historical_import",
]);

const PUBLIC_MESSAGES: Record<ProtectedCapability, string> = {
  email: "E-mailverzending is tijdelijk niet beschikbaar tijdens de beveiligingscontrole.",
  ai: "Mati kan momenteel geen antwoord geven. Probeer het later opnieuw.",
  public_data: "Openbare bronverrijking is tijdelijk niet beschikbaar tijdens de beveiligingscontrole.",
  partner_intake: "Partnerinvoer is tijdelijk niet beschikbaar tijdens de beveiligingscontrole.",
  document_storage: "Documentopslag is tijdelijk niet beschikbaar tijdens de beveiligingscontrole.",
  customer_activation: "Klantactivatie en uitnodigingen zijn tijdelijk niet beschikbaar tijdens de beveiligingscontrole.",
  historical_import: "Import van echte historische klantgegevens is nog niet vrijgegeven.",
};

export class ReleaseGateError extends Error {
  readonly code = "SECURITY_RELEASE_STOP" as const;
  readonly capability: ProtectedCapability;

  constructor(capability: ProtectedCapability) {
    super(PUBLIC_MESSAGES[capability]);
    this.name = "ReleaseGateError";
    this.capability = capability;
  }
}

// ─── VV-2026-007 limited synthetic test releases ──────────────────────────────
//
// A limited release is NOT a gate opening. The gate set above stays unchanged.
// A limited release lets exactly one code-defined, fictitious test pass one
// capability, and only when ALL of these conditions hold:
//   1. COMFORTABEL_LIMITED_RELEASE equals one of the IDs below (one at a time);
//   2. NODE_ENV is not "production" (a published build can never use it);
//   3. DATABASE_URL points to a loopback database (the isolated synthetic test
//      database), so the project database and its existing accounts are never
//      written during a limited release;
//   4. the release window has not expired and its use budget is not exhausted;
//   5. the concrete scope (recipient, synthetic account, route) matches.
// Every other call, including any call without a scope, stays closed.
// Activating a release requires the separately recorded human decision in
// docs/VV-2026-007-BEPERKTE-TESTVRIJGAVEN-2026-10-30.md.

export type LimitedReleaseId =
  | "VV7-LR-01-EMAIL-PROOF"
  | "VV7-LR-02-ACTIVATION-TEST"
  | "VV7-LR-03-MATI-TEXT-TEST";

/** Fictitious accounts only: RFC 2606 reserved `.invalid` TLD, never deliverable. */
export const SYNTHETIC_ACCOUNT_EMAIL = /^vv7-lr-[a-z0-9-]{1,40}@synthetisch\.invalid$/;

/** The only recipient of the controlled delivery proof (internal notification and confirmation copy). */
export const LR01_RECIPIENT = "inschrijving@comfortabel.org";

export type EmailPurpose = "application_internal" | "application_confirmation" | "revocation_confirmation" | "invitation" | "password_reset" | "email_verification";

export type LimitedReleaseScope =
  | { capability: "email"; purpose: EmailPurpose; recipient: string }
  | { capability: "customer_activation"; customerEmail: string }
  | { capability: "ai"; route: "mati_text"; userEmail: string; userRole: string };

type LimitedReleaseDefinition = {
  id: LimitedReleaseId;
  capability: ProtectedCapability;
  notAfter: Date;
  maxUses: number;
  allows: (scope: LimitedReleaseScope) => boolean;
};

const normalizeEmail = (value: string) => value.trim().toLowerCase();

const LIMITED_RELEASES: Record<LimitedReleaseId, LimitedReleaseDefinition> = {
  "VV7-LR-01-EMAIL-PROOF": {
    id: "VV7-LR-01-EMAIL-PROOF",
    capability: "email",
    notAfter: new Date("2026-11-27T23:59:59+01:00"),
    // One proof = internal notification + confirmation copy; one retry.
    maxUses: 4,
    allows: (scope) =>
      scope.capability === "email" &&
      (scope.purpose === "application_internal" || scope.purpose === "application_confirmation") &&
      normalizeEmail(scope.recipient) === LR01_RECIPIENT,
  },
  "VV7-LR-02-ACTIVATION-TEST": {
    id: "VV7-LR-02-ACTIVATION-TEST",
    capability: "customer_activation",
    notAfter: new Date("2026-11-27T23:59:59+01:00"),
    // Two synthetic customers: two invitations + two registrations; two retries.
    maxUses: 6,
    allows: (scope) =>
      scope.capability === "customer_activation" && SYNTHETIC_ACCOUNT_EMAIL.test(normalizeEmail(scope.customerEmail)),
  },
  "VV7-LR-03-MATI-TEXT-TEST": {
    id: "VV7-LR-03-MATI-TEXT-TEST",
    capability: "ai",
    notAfter: new Date("2026-11-27T23:59:59+01:00"),
    // Text route only: two synthetic customers, one retry. Photo analysis and PDF stay closed.
    maxUses: 3,
    allows: (scope) =>
      scope.capability === "ai" &&
      scope.route === "mati_text" &&
      scope.userRole === "user" &&
      SYNTHETIC_ACCOUNT_EMAIL.test(normalizeEmail(scope.userEmail)),
  },
};

const limitedReleaseUses = new Map<LimitedReleaseId, number>();

function isLoopbackDatabase(databaseUrl: string | undefined): boolean {
  if (!databaseUrl) return false;
  try {
    const host = new URL(databaseUrl).hostname.replace(/^\[|\]$/g, "");
    return host === "127.0.0.1" || host === "localhost" || host === "::1";
  } catch {
    return false;
  }
}

function activeLimitedRelease(): LimitedReleaseDefinition | null {
  const requested = process.env.COMFORTABEL_LIMITED_RELEASE?.trim();
  if (!requested) return null;
  const release = (LIMITED_RELEASES as Record<string, LimitedReleaseDefinition | undefined>)[requested];
  if (!release) return null;
  if (process.env.NODE_ENV === "production") return null;
  if (!isLoopbackDatabase(process.env.DATABASE_URL)) return null;
  if (Date.now() > release.notAfter.getTime()) return null;
  if ((limitedReleaseUses.get(release.id) ?? 0) >= release.maxUses) return null;
  return release;
}

/** Controlled release for the free WoningPaspoort customer journey only. */
export function isFreeActivationReleaseActive(): boolean {
  return process.env.COMFORTABEL_FREE_ACTIVATION_RELEASE === "true";
}

/** Whether a limited test release for this capability is active (no scope check, no use claimed). */
export function isLimitedReleaseActiveFor(capability: ProtectedCapability): boolean {
  return activeLimitedRelease()?.capability === capability;
}

/** Scope check without consuming a use; for early rejection before any data access. */
export function limitedReleaseAllows(scope: LimitedReleaseScope): LimitedReleaseId | null {
  const release = activeLimitedRelease();
  if (!release || release.capability !== scope.capability || !release.allows(scope)) return null;
  return release.id;
}

function claimLimitedRelease(scope: LimitedReleaseScope): LimitedReleaseId | null {
  const releaseId = limitedReleaseAllows(scope);
  if (!releaseId) return null;
  const used = (limitedReleaseUses.get(releaseId) ?? 0) + 1;
  limitedReleaseUses.set(releaseId, used);
  // Metadata only: never log recipients, account identifiers or content.
  console.warn(`[limited-release] ${releaseId} used for ${scope.capability} (${used}/${LIMITED_RELEASES[releaseId].maxUses})`);
  return releaseId;
}

/** Test helper: resets the in-memory use budget. */
export function resetLimitedReleaseUsageForTests(): void {
  limitedReleaseUses.clear();
}

export function isCapabilityOpen(capability: ProtectedCapability): boolean {
  return !CLOSED_CAPABILITIES.has(capability);
}

/**
 * Throws unless the capability is open. A scope is only honoured by an active,
 * matching limited test release; a successful scoped call consumes one use and
 * returns that release ID. A call without a scope can never pass a closed gate.
 */
export function assertCapabilityOpen(
  capability: ProtectedCapability,
  scope?: LimitedReleaseScope,
): LimitedReleaseId | null {
  if (isCapabilityOpen(capability)) return null;
  if (isFreeActivationReleaseActive()) {
    if (capability === "customer_activation" && scope?.capability === "customer_activation") return null;
    if (capability === "email" && scope?.capability === "email" && (scope.purpose === "invitation" || scope.purpose === "password_reset" || scope.purpose === "email_verification")) return null;
  }
  if (scope && scope.capability === capability) {
    const releaseId = claimLimitedRelease(scope);
    if (releaseId) return releaseId;
  }
  throw new ReleaseGateError(capability);
}

export function releaseGateStatus() {
  return {
    state: "security_stop_active" as const,
    closedCapabilities: Array.from(CLOSED_CAPABILITIES),
    activeLimitedRelease: activeLimitedRelease()?.id ?? null,
  };
}

export function publicGateMessage(capability: ProtectedCapability): string {
  return PUBLIC_MESSAGES[capability];
}
