import { QUICK_ACTIVATE_PILOT_COOKIE, QUICK_ACTIVATE_PILOT_ORIGIN, quickActivatePilotAvailable, verifyQuickActivatePilotCookie,
  exchangeQuickActivatePilotInvite, exchangeQuickActivatePilotConfirmation, assertQuickActivatePilotRecipient, assertQuickActivatePilotSession, checkQuickActivatePilotLedger,
  type QuickActivatePilotProof } from "./quickActivatePilot";
import { Router, json, type Request, type RequestHandler } from "express";
import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";
import { getDb } from "./db";
import { COOKIE_NAME, assertSessionConfiguration, createSessionToken, resolveActiveSessionUser, type SessionUser } from "./context";
import { sendEmailVerificationEmail } from "./email";
import { assertCapabilityOpen } from "./featureGates";
import { normalizePdokCandidate } from "./publicData";
import { REGISTRATION_PRIVACY_VERSION, REGISTRATION_TERMS_VERSION } from "../shared/registrationContract";
import { normalizeDutchPostalCode } from "./lib/passport";
import { type PassportAddress, PassportClaimError } from "./passportCreateOrClaim";
import { getAcquisitionLandingPage, getAcquisitionStaffId } from "./acquisition";
import { createBoundedIpRateLimit, createBoundedQuota, rateLimitIp } from "./quickActivateRateLimit";
import { confirmQuickActivation, QuickActivateError, quickActivateRequestSchema, requestQuickActivation,
  type QuickActivateAcquisitionEvent, type SendQuickVerification } from "./quickActivateService";

export type QuickActivateAddressInput = { postalCode: string; houseNumber: string; addition: string };
/** Trusted server adapters only. Never select these using headers, body, query or cookies. */
export type QuickActivateRouterOptions = {
  db?: any | (() => Promise<any>);
  sendVerification?: SendQuickVerification;
  lookupAddress?: (input: QuickActivateAddressInput) => Promise<Record<string, unknown>[]>;
  resolveSession?: (token: string | undefined) => Promise<SessionUser | null>;
  appOrigin?: string;
  onAcquisitionEvent?: (event: QuickActivateAcquisitionEvent) => Promise<unknown>;
};
const addressSchema = z.object({
  postalCode: z.string().trim().toUpperCase().regex(/^[1-9][0-9]{3}\s?[A-Z]{2}$/).transform(v => v.replace(/\s/g, "")),
  houseNumber: z.string().trim().regex(/^[1-9][0-9]{0,4}$/),
  addition: z.string().trim().max(20).regex(/^[a-zA-Z0-9\s-]*$/).default(""),
}).strict();
const addressPayload = z.object({ street: z.string().min(1).max(200), city: z.string().min(1).max(100),
  postalCode: z.string().min(1).max(10), houseNumber: z.string().min(1).max(20),
  addition: z.string().max(20).nullable(), houseLetter: z.string().max(5).nullable(),
  bagObjectId: z.string().min(1).max(32), bagNumberDesignationId: z.string().min(1).max(32), source: z.literal("bag") }).strict();
function signingKey() {
  const secret = process.env.QUICK_ACTIVATE_SIGNING_SECRET;
  if (!secret || secret.trim().length < 32) throw new QuickActivateError("CONFIG_UNAVAILABLE", 503, "Activatie is tijdelijk niet beschikbaar.");
  return new TextEncoder().encode(secret);
}
export function quickActivateEnabled() { return quickActivatePilotAvailable(); }
const qualifier = (value: unknown) => String(value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Reject fuzzy postcode, wrong suffix, missing provenance and ambiguous addresses. */
export function selectExactQuickActivateAddress(docs: Record<string, unknown>[], input: QuickActivateAddressInput): PassportAddress {
  const matches = docs.map(doc => {
    const normalized = normalizePdokCandidate(doc);
    const candidate = {
      street: normalized.street ?? doc.street, city: normalized.city ?? doc.city,
      postalCode: normalized.postalCode ?? doc.postalCode, houseNumber: normalized.houseNumber ?? doc.houseNumber,
      houseLetter: doc.huisletter ?? doc.houseLetter ?? null,
      addition: doc.huisnummertoevoeging ?? doc.addition ?? null,
      bagObjectId: normalized.bagObjectId ?? doc.bagObjectId,
      bagNumberDesignationId: normalized.numberDesignationId ?? doc.bagNumberDesignationId ?? doc.numberDesignationId,
    };
    if (qualifier(candidate.postalCode) !== input.postalCode || String(candidate.houseNumber) !== input.houseNumber
      || qualifier(`${candidate.houseLetter ?? ""}${candidate.addition ?? ""}`) !== qualifier(input.addition)) return null;
    const parsed = addressPayload.safeParse({ ...candidate, houseNumber: String(candidate.houseNumber),
      postalCode: normalizeDutchPostalCode(String(candidate.postalCode)), source: "bag" });
    return parsed.success ? parsed.data : null;
  }).filter((address): address is z.infer<typeof addressPayload> => address !== null);
  const unique = Array.from(new Map(matches.map(address => [address.bagNumberDesignationId, address])).values());
  if (unique.length !== 1) throw new QuickActivateError("ADDRESS_NOT_EXACT", 400, "Geen uniek adres gevonden. Controleer postcode, huisnummer en toevoeging.");
  return unique[0];
}
async function defaultLookup(input: QuickActivateAddressInput) {
  assertCapabilityOpen("public_data");
  const params = new URLSearchParams({ q: `${input.postalCode} ${input.houseNumber} ${input.addition}`, fq: "type:adres", rows: "100",
    fl: "id weergavenaam postcode huisnummer huisletter huisnummertoevoeging straatnaam woonplaatsnaam adresseerbaarobject_id nummeraanduiding_id", wt: "json" });
  const response = await fetch(`https://api.pdok.nl/bzk/locatieserver/search/v3_1/free?${params}`, {
    signal: AbortSignal.timeout(8000), headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new QuickActivateError("ADDRESS_UNAVAILABLE", 503, "De adresbron is tijdelijk niet beschikbaar.");
  const payload = await response.json() as { response?: { docs?: Record<string, unknown>[] } };
  return payload.response?.docs ?? [];
}
export async function signQuickActivateAddress(address: PassportAddress, pilot?: QuickActivatePilotProof) {
  return new SignJWT({ address, ...(pilot ? { pilotWindow: pilot.policy.policyHash, pilotRecipient: pilot.participant.emailHash } : {}) }).setProtectedHeader({ alg: "HS256" }).setIssuer("comfortabel-quick-activate")
    .setAudience("quick-activate-address").setIssuedAt().setExpirationTime("15m").sign(signingKey());
}
export async function verifyQuickActivateAddress(token: string, pilot?: QuickActivatePilotProof): Promise<PassportAddress> {
  try {
    const { payload } = await jwtVerify(token, signingKey(), { algorithms: ["HS256"], issuer: "comfortabel-quick-activate", audience: "quick-activate-address" });
    if (pilot && (payload.pilotWindow !== pilot.policy.policyHash || payload.pilotRecipient !== pilot.participant.emailHash))
      throw new QuickActivateError("PILOT_ADDRESS_MISMATCH", 403, "Controleer je adres opnieuw.");
    return addressPayload.parse(payload.address);
  } catch (error) {
    if (error instanceof QuickActivateError) throw error;
    throw new QuickActivateError("ADDRESS_TOKEN_INVALID", 400, "Controleer je adres opnieuw.");
  }
}
export function createQuickActivateRouter(options: QuickActivateRouterOptions = {}) {
  const router = Router();
  const windowMs = 15 * 60 * 1000;
  const parseBody = json({ limit: "16kb", strict: true });
  const requestActors = new WeakMap<Request, SessionUser | null>();
  const pilotProofs = new WeakMap<Request, QuickActivatePilotProof>();
  const anonymousQuota = createBoundedQuota(windowMs, 5);
  const staffQuota = createBoundedQuota(windowMs, 20);
  const anonymousRequestQuota: RequestHandler = (req, res, next) => {
    if (requestActors.get(req) || anonymousQuota(rateLimitIp(req), res)) next();
  };
  const requestQuota: RequestHandler = (req, res, next) => {
    const actor = requestActors.get(req);
    // Mode may select assisted work, but can NEVER establish staff identity.
    const allowed = !actor || (req.body?.mode === "assisted"
      ? staffQuota(String(actor.id), res) : anonymousQuota(rateLimitIp(req), res));
    if (allowed) next();
  };
  const database = async () => {
    const db = typeof options.db === "function" ? await options.db() : options.db ?? await getDb();
    if (!db) throw new QuickActivateError("DATABASE_UNAVAILABLE", 503, "Activatie is tijdelijk niet beschikbaar.");
    return db;
  };
  const run = (handler: RequestHandler): RequestHandler => async (req, res, next) => {
    res.setHeader("Cache-Control", "no-store"); res.setHeader("Referrer-Policy", "no-referrer");
    try {
      if (!quickActivateEnabled()) throw new QuickActivateError("QUICK_ACTIVATE_DISABLED", 503, "Snelle activatie is nog niet beschikbaar.");
      await handler(req, res, next);
    } catch (error) {
      if (error instanceof QuickActivateError) res.status(error.status).json({ error: error.message, code: error.code });
      else if (error instanceof PassportClaimError) res.status(409).json({ error: error.message, code: error.code });
      else if (error instanceof z.ZodError) res.status(400).json({ error: "Controleer de ingevulde gegevens.", code: "INVALID_INPUT" });
      else res.status(503).json({ error: "Activatie is tijdelijk niet beschikbaar.", code: "TEMPORARILY_UNAVAILABLE" });
    }
  };
  const pilotGate = run(async (req, _res, next) => {
    const proof = await verifyQuickActivatePilotCookie(req);
    pilotProofs.set(req, proof);
    // Wrong recipient must be rejected before session resolution (which can access DB).
    if (typeof req.body?.email === "string") assertQuickActivatePilotRecipient(proof, req.body.email);
    const actor = await (options.resolveSession ?? resolveActiveSessionUser)(req.cookies?.[COOKIE_NAME]);
    await assertQuickActivatePilotSession(proof, actor, req.body?.mode);
    requestActors.set(req, actor);
    await checkQuickActivatePilotLedger(await database(), proof);
    next();
  });
  router.post("/pilot/exchange", createBoundedIpRateLimit(windowMs, 20), parseBody, run(async (req, res) => {
    const { invite } = z.object({ invite: z.string().min(1).max(2048) }).strict().parse(req.body);
    const exchanged = await exchangeQuickActivatePilotInvite(database, req, invite, options.resolveSession ?? resolveActiveSessionUser);
    res.cookie(QUICK_ACTIVATE_PILOT_COOKIE, exchanged.cookie, { httpOnly: true, secure: true, sameSite: "strict",
      path: "/api", maxAge: exchanged.maxAge });
    res.status(200).json({ status: "authorized" });
  }));
  router.post("/pilot/confirmation-exchange", createBoundedIpRateLimit(windowMs, 20), parseBody, run(async (req, res) => {
    const { token } = z.object({ token: z.string().regex(/^[a-f0-9]{96}$/) }).strict().parse(req.body);
    const exchanged = await exchangeQuickActivatePilotConfirmation(database, req, token, options.resolveSession ?? resolveActiveSessionUser);
    if (exchanged.cookie) res.cookie(QUICK_ACTIVATE_PILOT_COOKIE, exchanged.cookie, { httpOnly: true, secure: true,
      sameSite: "strict", path: "/api", maxAge: exchanged.maxAge });
    res.status(200).json({ status: "authorized" });
  }));
  router.get("/config", async (req, res) => {
    res.setHeader("Cache-Control", "no-store"); res.setHeader("Referrer-Policy", "no-referrer");
    let enabled = false;
    try {
      const proof = await verifyQuickActivatePilotCookie(req);
      const current = await (options.resolveSession ?? resolveActiveSessionUser)(req.cookies?.[COOKIE_NAME]);
      await assertQuickActivatePilotSession(proof, current);
      await checkQuickActivatePilotLedger(await database(), proof);
      enabled = true;
    } catch { /* Public readiness never exposes credentials, identities or operator details. */ }
    res.json({ enabled, preview: false, privacyVersion: REGISTRATION_PRIVACY_VERSION,
      termsVersion: REGISTRATION_TERMS_VERSION, publicOrigin: QUICK_ACTIVATE_PILOT_ORIGIN, privatePilot: true });
  });
  router.post("/address", createBoundedIpRateLimit(windowMs, 20), parseBody, pilotGate, run(async (req, res) => {
    const input = addressSchema.parse(req.body);
    const address = selectExactQuickActivateAddress(await (options.lookupAddress ?? defaultLookup)(input), input);
    res.json({ addressToken: await signQuickActivateAddress(address, pilotProofs.get(req)), address: { ...address,
      displayName: `${address.street} ${address.houseNumber}${address.houseLetter ?? ""}${address.addition ?? ""}, ${address.postalCode} ${address.city}` } });
  }));
  // Preauth/IP cap bounds parsing and active-session lookup on a shared staff NAT.
  // Candidate capacity: 100/IP, 20/resolved assisted actor, otherwise 5/IP / 15m.
  router.post("/requests", createBoundedIpRateLimit(windowMs, 100), parseBody, pilotGate, anonymousRequestQuota, requestQuota, run(async (req, res) => {
    const input = quickActivateRequestSchema.parse(req.body);
    const page = getAcquisitionLandingPage(input.pageSlug);
    if (!page || (input.campaignId !== undefined && !page.campaignIds.includes(input.campaignId as any)))
      throw new QuickActivateError("INVALID_ACQUISITION_SOURCE", 400, "Deze activatiepagina of campagne is niet beschikbaar.");
    if (input.honeypot || (input.startedAt !== undefined && (Date.now() - input.startedAt < 800 || input.startedAt > Date.now()))) {
      res.status(202).json({ status: "requested", message: "Controleer je e-mail om je aanvraag te bevestigen." }); return;
    }
    const address = await verifyQuickActivateAddress(input.addressToken, pilotProofs.get(req));
    const actor = input.mode === "assisted" ? requestActors.get(req) ?? null : null;
    const origin = options.appOrigin ?? process.env.QUICK_ACTIVATE_APP_ORIGIN;
    if (origin !== QUICK_ACTIVATE_PILOT_ORIGIN)
      throw new QuickActivateError("CONFIG_UNAVAILABLE", 503, "Activatie is tijdelijk niet beschikbaar.");
    res.status(202).json(await requestQuickActivation(await database(), input, address, { actor, appOrigin: origin,
      sendVerification: options.sendVerification ?? sendEmailVerificationEmail, onAcquisitionEvent: options.onAcquisitionEvent, pilot: pilotProofs.get(req) }));
  }));
  router.post("/confirm", createBoundedIpRateLimit(windowMs, 20), parseBody, pilotGate, run(async (req, res) => {
    const { token } = z.object({ token: z.string().max(96) }).strict().parse(req.body);
    // Reject transport/config/session failures before the one-time mutation.
    // Only Express's transport decision AFTER application trust-proxy config.
    // Raw forwarding headers are not an independent trust source.
    const secure = req.secure || req.protocol === "https";
    const local = (req.hostname === "localhost" || req.hostname === "127.0.0.1") && process.env.NODE_ENV !== "production";
    if (!secure && !local) throw new QuickActivateError("SECURE_SESSION_REQUIRED", 503, "Open de bevestiging via een beveiligde verbinding.");
    assertSessionConfiguration();
    const current = await (options.resolveSession ?? resolveActiveSessionUser)(req.cookies?.[COOKIE_NAME]);
    const result = await confirmQuickActivation(await database(), token, { onAcquisitionEvent: options.onAcquisitionEvent, pilot: pilotProofs.get(req) });
    if (result.sessionUserId !== null) {
      // Never replace the initiator's active staff/other-account cookie.
      if (current && current.id !== result.sessionUserId) {
        result.nextPath = "/login"; result.requiresLogin = true;
      } else {
        res.cookie(COOKIE_NAME, await createSessionToken(result.sessionUserId), {
          httpOnly: true, secure, sameSite: secure ? "none" : "lax", path: "/", maxAge: 7 * 24 * 60 * 60 * 1000,
        });
      }
    }
    res.json({ status: result.status, nextPath: result.nextPath, requiresLogin: result.requiresLogin });
  }));
  // No GET token consumption: mail scanners may safely visit the frontend fragment URL.
  router.use((error: unknown, _req: Request, res: import("express").Response, next: import("express").NextFunction) => {
    const status = (error as { status?: unknown } | null)?.status;
    if (status === 400 || status === 413) {
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Referrer-Policy", "no-referrer");
      res.status(status).json({ error: "Controleer de ingevulde gegevens.", code: status === 413 ? "PAYLOAD_TOO_LARGE" : "INVALID_JSON" }); return;
    }
    next(error);
  });
  return router;
}
export const quickActivateRouter = createQuickActivateRouter();
