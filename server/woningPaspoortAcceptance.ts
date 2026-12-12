import { randomBytes } from "node:crypto";

export const WONINGPASPOORT_ACCEPTANCE_RELEASE_ID = "VV7-WP-ACCEPTANCE-2026-11-27" as const;
export const WONINGPASPOORT_ACCEPTANCE_WINDOW_MS = 30 * 60 * 1000;
export const WONINGPASPOORT_ACCEPTANCE_TOKEN_MS = 15 * 60 * 1000;

export type AcceptanceAction = "invitation" | "password_reset";

type Binding = {
  email: string;
  customerId: number;
  propertyId: number;
  invitationUsed: boolean;
  passwordResetUsed: boolean;
  revoked: boolean;
};

type Reservation = {
  reservationId: string;
  email: string;
  action: AcceptanceAction;
  expiresAt: number;
};

const ALLOWED_EMAILS = new Set([
  "vadiboa@gmail.com",
  "amsterdamcakeshop@gmail.com",
]);
const bindings = new Map<string, Binding>();
const reservations = new Map<string, Reservation>();
let windowStartedAt: number | null = null;

const normalizeEmail = (value: string) => value.trim().toLowerCase();
const validId = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0;

function isLoopbackDatabase(value: string | undefined): boolean {
  if (!value) return false;
  try {
    const hostname = new URL(value).hostname.replace(/^\[|\]$/g, "");
    return hostname === "127.0.0.1" || hostname === "localhost" || hostname === "::1";
  } catch {
    return false;
  }
}

/**
 * This is deliberately separate from featureGates.ts. It never opens a generic
 * capability; it only provides a narrowly scoped exception to the two existing
 * application paths while an isolated test runtime is active.
 */
export function isWoningPaspoortAcceptanceConfigured(): boolean {
  return process.env.COMFORTABEL_LIMITED_RELEASE === WONINGPASPOORT_ACCEPTANCE_RELEASE_ID
    && process.env.NODE_ENV !== "production"
    && process.env.TEST_ISOLATED === "true"
    && isLoopbackDatabase(process.env.DATABASE_URL);
}

export function isWoningPaspoortAcceptanceActive(): boolean {
  if (!isWoningPaspoortAcceptanceConfigured()) return false;
  if (windowStartedAt === null) return true;
  return Date.now() < windowStartedAt + WONINGPASPOORT_ACCEPTANCE_WINDOW_MS;
}

export function isWoningPaspoortAcceptanceRecipient(value: string): boolean {
  return ALLOWED_EMAILS.has(normalizeEmail(value));
}

export function bindWoningPaspoortAcceptanceIdentity(input: {
  email: string;
  customerId: number;
  propertyId: number;
}): boolean {
  const email = normalizeEmail(input.email);
  if (!isWoningPaspoortAcceptanceActive() || !isWoningPaspoortAcceptanceRecipient(email)
    || !validId(input.customerId) || !validId(input.propertyId)) return false;
  const previous = bindings.get(email);
  if (previous && (previous.customerId !== input.customerId || previous.propertyId !== input.propertyId)) return false;
  bindings.set(email, previous ?? {
    email,
    customerId: input.customerId,
    propertyId: input.propertyId,
    invitationUsed: false,
    passwordResetUsed: false,
    revoked: false,
  });
  return true;
}

export function revokeWoningPaspoortAcceptanceRecipient(emailInput: string): boolean {
  const email = normalizeEmail(emailInput);
  const binding = bindings.get(email);
  if (!binding) return false;
  binding.revoked = true;
  return true;
}

export function canUseWoningPaspoortAcceptanceAction(input: {
  email: string;
  action: AcceptanceAction;
  customerId?: number;
  propertyId?: number;
}): boolean {
  if (!isWoningPaspoortAcceptanceActive()) return false;
  const email = normalizeEmail(input.email);
  const binding = bindings.get(email);
  if (!binding || binding.revoked) return false;
  if (input.customerId !== undefined && input.customerId !== binding.customerId) return false;
  if (input.propertyId !== undefined && input.propertyId !== binding.propertyId) return false;
  return input.action === "invitation" ? !binding.invitationUsed : !binding.passwordResetUsed;
}

/** Reserve one action before provider I/O; the reservation itself is never logged. */
export function reserveWoningPaspoortAcceptanceAction(input: {
  email: string;
  action: AcceptanceAction;
  customerId?: number;
  propertyId?: number;
}): string | null {
  if (!canUseWoningPaspoortAcceptanceAction(input)) return null;
  const email = normalizeEmail(input.email);
  const binding = bindings.get(email)!;
  if (input.action === "invitation") binding.invitationUsed = true;
  else binding.passwordResetUsed = true;
  windowStartedAt ??= Date.now();
  const reservationId = randomBytes(24).toString("hex");
  reservations.set(reservationId, {
    reservationId,
    email,
    action: input.action,
    expiresAt: Date.now() + WONINGPASPOORT_ACCEPTANCE_TOKEN_MS,
  });
  return reservationId;
}

export function consumeWoningPaspoortAcceptanceReservation(reservationId: string, emailInput: string, action: AcceptanceAction): boolean {
  const reservation = reservations.get(reservationId);
  if (!reservation || reservation.email !== normalizeEmail(emailInput) || reservation.action !== action
    || reservation.expiresAt <= Date.now() || !isWoningPaspoortAcceptanceActive()) return false;
  reservations.delete(reservationId);
  return true;
}

export function releaseWoningPaspoortAcceptanceReservation(reservationId: string): void {
  reservations.delete(reservationId);
}

export function resetWoningPaspoortAcceptanceForTests(): void {
  bindings.clear();
  reservations.clear();
  windowStartedAt = null;
}

export function woningPaspoortAcceptanceStatus() {
  return {
    configured: isWoningPaspoortAcceptanceConfigured(),
    active: isWoningPaspoortAcceptanceActive(),
    releaseId: isWoningPaspoortAcceptanceActive() ? WONINGPASPOORT_ACCEPTANCE_RELEASE_ID : null,
    expiresAt: windowStartedAt === null ? null : new Date(windowStartedAt + WONINGPASPOORT_ACCEPTANCE_WINDOW_MS).toISOString(),
    bindingCount: bindings.size,
  } as const;
}
