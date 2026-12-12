import { getLandingPage, isCampaignId, sanitizeAcquisitionUtm } from "../../../shared/landingPages";

export type ActivationMode = "self_service" | "assisted";
export type AcquisitionEvent = "landing_page_view" | "activation_started" | "address_found";
export type SafeUtm = Partial<Record<"source" | "medium" | "campaign" | "content", string>>;
export interface ActivationConfig {
  enabled: boolean;
  privacyVersion: string;
  termsVersion: string;
  preview?: boolean;
  publicOrigin?: string;
  privatePilot?: boolean;
}
export interface MetricoolConfig { enabled: boolean }
export interface ActivationAddress {
  street: string;
  city: string;
  postalCode: string;
  houseNumber: string;
  addition?: string | null;
  houseLetter?: string | null;
  displayName: string;
}
export interface AddressResult { addressToken: string; address: ActivationAddress }
export interface ActivationRequest {
  addressToken: string;
  firstName: string;
  lastName: string;
  email: string;
  termsAccepted: boolean;
  privacyVersion: string;
  termsVersion: string;
  followupConsent: boolean;
  residentConsent?: boolean;
  campaignId: string;
  pageSlug: string;
  analyticsConsent?: boolean;
  funnelId: string;
  requestKey: string;
  mode: ActivationMode;
  honeypot: string;
  startedAt: number;
}
export interface ConfirmationResult {
  status: "confirmed" | "claim_pending";
  nextPath?: string;
  requiresLogin?: boolean;
}
export interface CampaignContext { campaignId: string; pageSlug: string; utm: SafeUtm }

/** IDs are ephemeral correlation IDs, never account or resident identifiers. */
export function newAcquisitionId(): string {
  return globalThis.crypto.randomUUID();
}

/** Draft content is visible only in a development/test build, never production. */
export function getClientLandingPage(slug: string) {
  return getLandingPage(slug, import.meta.env.DEV ? { preview: true, environment: "development" } : {});
}

/** Only exact, code-approved campaign values can leave the landing page.
 * Never forward arbitrary query strings, document.referrer or location.href. */
export function getCampaignContext(pageSlug: string, search = ""): CampaignContext {
  const params = new URLSearchParams(search);
  const page = getClientLandingPage(pageSlug);
  const requestedIds = params.getAll("campaign");
  const requestedId = requestedIds.length === 1 ? requestedIds[0] : undefined;
  const utm = sanitizeAcquisitionUtm(params);
  const chosen = utm.campaign || (isCampaignId(requestedId) ? requestedId : undefined);
  const campaignId = chosen && page?.campaignIds.includes(chosen) ? chosen : page?.campaignId || "organic";
  return { campaignId, pageSlug, utm };
}

async function api<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    credentials: "include",
    headers: body === undefined ? { Accept: "application/json" } : { "Content-Type": "application/json", Accept: "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    ...(signal ? { signal } : {}),
    cache: "no-store",
  });
  const payload: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string" ? payload.error : "Dit is tijdelijk niet beschikbaar. Probeer het later opnieuw.";
    throw new Error(message);
  }
  return payload as T;
}

export const getActivationConfig = (signal?: AbortSignal) => api<ActivationConfig>("/api/quick-activate/config", undefined, signal);
export const getMetricoolConfig = (signal?: AbortSignal) => api<MetricoolConfig>("/api/acquisition/metricool-config", undefined, signal);
export const getAssistedSession = (signal?: AbortSignal) => api<{ assistedAllowed: boolean }>("/api/acquisition/session", undefined, signal);
export async function findActivationAddress(input: { postalCode: string; houseNumber: string; addition: string }): Promise<AddressResult> {
  const result = await api<AddressResult>("/api/quick-activate/address", input);
  if (!result.addressToken || !result.address?.street || !result.address.city) throw new Error("Het adres kon niet worden bevestigd. Controleer je invoer.");
  const address = result.address;
  const suffix = [address.houseLetter, address.addition].filter(Boolean).join(" ");
  return { addressToken: result.addressToken, address: { ...address, displayName: address.displayName || `${address.street} ${address.houseNumber}${suffix ? ` ${suffix}` : ""}, ${address.postalCode} ${address.city}` } };
}
export const requestActivation = (input: ActivationRequest) => api<{ status?: string; verificationRequired?: boolean }>("/api/quick-activate/requests", input);
export async function confirmActivation(token: string): Promise<ConfirmationResult> {
  // Explicit click only: email proof may establish the participant cookie in a
  // separate resident browser. This exchange never activates or sends a mail.
  const exchange = await api<{ status: string }>("/api/quick-activate/pilot/confirmation-exchange", { token });
  if (exchange.status !== "authorized") throw new Error("Deze besloten bevestiging is niet beschikbaar.");
  return api<ConfirmationResult>("/api/quick-activate/confirm", { token });
}

/** Credentials enter through a fragment only and are never persisted or measured. */
export function readPilotInviteHash(hash: string): string {
  const values = new URLSearchParams(hash.replace(/^#/, "")).getAll("invite");
  const value = values.length === 1 ? values[0] : "";
  return value.length <= 2048 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value) ? value : "";
}
export async function exchangePilotInvite(invite: string, signal?: AbortSignal): Promise<void> {
  const result = await api<{ status: string }>("/api/quick-activate/pilot/exchange", { invite }, signal);
  if (result.status !== "authorized") throw new Error("Deze besloten activatie is niet beschikbaar.");
}

/** Independent, optional consent. Disabled by default; no queue or persistence. */
export async function trackAcquisitionEvent(event: AcquisitionEvent, context: CampaignContext, funnelId: string, consent: boolean): Promise<void> {
  if (!consent || !["landing_page_view", "activation_started", "address_found"].includes(event)) return;
  const page = getClientLandingPage(context.pageSlug);
  if (!page || !isCampaignId(context.campaignId) || !page.campaignIds.includes(context.campaignId)) return;
  try {
    await api("/api/acquisition/events", { event, eventId: newAcquisitionId(), funnelId, campaignId: context.campaignId, pageSlug: context.pageSlug, utm: sanitizeAcquisitionUtm(context.utm), analyticsConsent: true });
  } catch {
    // Analytics failure never blocks an address lookup or activation.
  }
}

export function readConfirmationHash(hash: string): string {
  const values = new URLSearchParams(hash.replace(/^#/, "")).getAll("token");
  const value = values.length === 1 ? values[0] : "";
  return /^[a-f0-9]{96}$/.test(value) ? value : "";
}

/** Restrict server-provided continuation links to the private portal or login. */
export function safeActivationNextPath(path: unknown, requiresLogin = false): string {
  if (requiresLogin) return "/login";
  if (typeof path === "string" && /^\/mijn(?:\/|$)/.test(path) && !/[\\?#\r\n]/.test(path)) return path;
  return "/mijn";
}

export interface AcquisitionSummary {
  window?: { days: number; from: string; to: string };
  retention?: { maxDays: number; cleanup: string };
  pages?: Array<Record<string, unknown>>;
  campaigns?: Array<Record<string, unknown>>;
  totals?: Record<string, unknown>;
  byCampaign?: Array<Record<string, unknown>>;
  byEmployee?: Array<Record<string, unknown>>;
  metricool?: { configured?: boolean; approved?: boolean; connected?: boolean; [key: string]: unknown };
}
export const getAcquisitionSummary = (signal?: AbortSignal) => api<AcquisitionSummary>("/api/acquisition/admin/summary", undefined, signal);
