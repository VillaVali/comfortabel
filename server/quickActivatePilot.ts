import { createHash, randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";
import type { Request } from "express";
import { quickActivateRequests } from "../drizzle/quickActivateSchema";
import { users } from "../drizzle/schema";
import { COOKIE_NAME, resolveActiveSessionUser, type SessionUser } from "./context";
import { QuickActivateError, retryQuickActivateTransaction } from "./quickActivateService";

export const QUICK_ACTIVATE_PILOT_COOKIE = "__Secure-qa_pilot";
export const QUICK_ACTIVATE_PILOT_ORIGIN = "https://mijncomfortabel.nl";
export const hashPilotIdentity = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const participantSchema = z.object({ emailHash: hash, inviteHash: hash, account: z.enum(["new", "existing"]),
  userId: z.number().int().positive().max(2147483647).optional() }).strict();
const policySchema = z.object({ windowId: z.string().regex(/^[a-zA-Z0-9_-]{1,48}$/),
  startsAt: z.string().datetime(), endsAt: z.string().datetime(), maxParticipants: z.number().int().min(2).max(5),
  operatorId: z.number().int().positive().max(2147483647), participants: z.array(participantSchema).length(2),
}).strict();
export type QuickActivatePilotPolicy = z.infer<typeof policySchema> & { policyHash: string; start: number; end: number };
export type QuickActivatePilotProof = { policy: QuickActivatePilotPolicy; participant: z.infer<typeof participantSchema>; capabilityHash: string };
function deny(code = "PILOT_ACCESS_REQUIRED", status = 403): never { throw new QuickActivateError(code, status, "Deze besloten activatie is niet beschikbaar."); }
function key() {
  const value = process.env.QUICK_ACTIVATE_PILOT_SECRET;
  // A separate high-entropy bootstrap secret, never an address/session signing key.
  if (!value || !/^[A-Za-z0-9_-]{43,128}$/.test(value)) deny("PILOT_CONFIG_UNAVAILABLE", 503);
  return new TextEncoder().encode(value);
}
export function readQuickActivatePilotPolicy(now = Date.now()): QuickActivatePilotPolicy {
  if (process.env.QUICK_ACTIVATE_ENABLED !== "true" || process.env.QUICK_ACTIVATE_PILOT_AUTHORIZED !== "true"
    || process.env.QUICK_ACTIVATE_PILOT_MAIL_CONTRACT_ACCEPTED !== "true"
    || process.env.QUICK_ACTIVATE_PILOT_ADDRESS_CONTRACT_ACCEPTED !== "true"
    || process.env.QUICK_ACTIVATE_APP_ORIGIN !== QUICK_ACTIVATE_PILOT_ORIGIN
    || process.env.QUICK_ACTIVATE_PILOT_REVOKED === "true") deny("PILOT_CLOSED", 503);
  key();
  let raw: unknown; try { raw = JSON.parse(process.env.QUICK_ACTIVATE_PILOT_POLICY ?? ""); } catch { deny("PILOT_CONFIG_UNAVAILABLE", 503); }
  const parsed = policySchema.safeParse(raw);
  if (!parsed.success) deny("PILOT_CONFIG_UNAVAILABLE", 503);
  const value = parsed.data;
  const start = Date.parse(value.startsAt), end = Date.parse(value.endsAt);
  if (end <= start || end - start > 60 * 60 * 1000 || now < start || now >= end
    || new Set(value.participants.map(p => p.emailHash)).size !== 2
    || new Set(value.participants.map(p => p.inviteHash)).size !== 2
    || value.participants.filter(p => p.account === "new" && p.userId === undefined).length !== 1
    || value.participants.filter(p => p.account === "existing" && p.userId !== undefined && p.userId !== value.operatorId).length !== 1)
    deny("PILOT_CLOSED", 503);
  return { ...value, policyHash: digest(JSON.stringify(value)), start, end };
}
export function quickActivatePilotAvailable(): boolean { try { readQuickActivatePilotPolicy(); return true; } catch { return false; } }
export function assertQuickActivatePilotTransport(req: Request) {
  if (!(req.secure || req.protocol === "https") || req.hostname !== "mijncomfortabel.nl"
    || (req.headers.origin !== QUICK_ACTIVATE_PILOT_ORIGIN && !(req.method === "GET" && req.headers.origin === undefined))
    || Object.keys(req.query ?? {}).length !== 0) deny();
}
const claimsSchema = z.object({ windowId: z.string(), policyHash: hash, emailHash: hash, jti: z.string().regex(/^[a-f0-9]{64}$/),
  iat: z.number().int(), nbf: z.number().int(), exp: z.number().int() }).passthrough();
async function verify(token: unknown, purpose: "invite" | "capability", now = Date.now()) {
  const policy = readQuickActivatePilotPolicy(now);
  if (typeof token !== "string" || token.length > 2048) deny();
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"], issuer: "comfortabel-private-pilot",
      audience: `quick-activate-pilot-${purpose}`, currentDate: new Date(now), requiredClaims: ["iat", "nbf", "exp", "jti"] });
    const claims = claimsSchema.parse(payload);
    const participant = policy.participants.find(p => p.emailHash === claims.emailHash);
    if (!participant || claims.windowId !== policy.windowId || claims.policyHash !== policy.policyHash
      || claims.iat > Math.floor(now / 1000) || claims.nbf < Math.floor(policy.start / 1000)
      || claims.exp > Math.floor(policy.end / 1000) || claims.exp <= claims.iat || claims.nbf > claims.iat
      || (purpose === "invite" && (claims.exp - claims.iat > 10 * 60 || digest(claims.jti) !== participant.inviteHash))) deny();
    return { policy, participant, claims };
  } catch (error) { if (error instanceof QuickActivateError) throw error; deny(); }
}
export async function verifyQuickActivatePilotCookie(req: Request): Promise<QuickActivatePilotProof> {
  assertQuickActivatePilotTransport(req);
  const result = await verify(req.cookies?.[QUICK_ACTIVATE_PILOT_COOKIE], "capability");
  return { policy: result.policy, participant: result.participant, capabilityHash: digest(result.claims.jti) };
}
export function assertQuickActivatePilotRecipient(proof: QuickActivatePilotProof, email: string) {
  if (hashPilotIdentity(email) !== proof.participant.emailHash) deny("PILOT_RECIPIENT_MISMATCH");
}
function fresh(proof: QuickActivatePilotProof) {
  const current = readQuickActivatePilotPolicy();
  if (current.policyHash !== proof.policy.policyHash) deny();
}
const columns = () => quickActivateRequests as any;
const ledgerKey = (proof: Pick<QuickActivatePilotProof, "policy" | "participant">) => `pilot:${proof.policy.windowId}:${proof.participant.emailHash}`;
async function locked(query: any) {
  // Production adapter MUST support row locks. Never fall back to a process Map.
  if (typeof query.for !== "function") deny("PILOT_DURABLE_STORE_REQUIRED", 503);
  return (await query.for("update").limit(1))[0];
}
export async function assertQuickActivatePilotOperator(tx: any, proof: QuickActivatePilotProof) {
  fresh(proof);
  const actor = await locked(tx.select().from(users).where(eq(users.id, proof.policy.operatorId)));
  if (!actor?.isActive || !["comfortabel_employee", "manager", "admin"].includes(actor.role)) deny("PILOT_OPERATOR_REVOKED");
}
export async function assertQuickActivatePilotSession(proof: QuickActivatePilotProof, actor: SessionUser | null, mode?: string) {
  if (!actor) { if (mode === "assisted") deny("STAFF_SESSION_REQUIRED"); return; }
  if (!actor.isActive) deny();
  if (actor.id === proof.policy.operatorId && ["comfortabel_employee", "manager", "admin"].includes(actor.role)) {
    if (mode === "self_service") deny("PILOT_SESSION_MISMATCH");
    return;
  }
  if (actor.role !== "user" || hashPilotIdentity(actor.email) !== proof.participant.emailHash
    || (proof.participant.account === "existing" && actor.id !== proof.participant.userId)
    || mode === "assisted") deny("PILOT_SESSION_MISMATCH");
}
export async function assertQuickActivatePilotLedger(tx: any, proof: QuickActivatePilotProof) {
  await assertQuickActivatePilotOperator(tx, proof);
  const c = columns();
  const row = await locked(tx.select().from(quickActivateRequests).where(eq(quickActivateRequests.requestKey, ledgerKey(proof))));
  if (!row?.pilotLedger || row.pilotWindowId !== proof.policy.windowId || row.pilotParticipantHash !== proof.participant.emailHash
    || !row.pilotRedeemedAt || row.pilotCapabilityHash !== proof.capabilityHash) deny();
  // Require the migrated schema, not undefined counters interpreted as zero.
  if (![row.pilotActivationCount, row.pilotResetCount].every(n => Number.isInteger(n) && n >= 0 && n <= 1)
    || !c.pilotActivationCount || !c.pilotResetCount) deny("PILOT_DURABLE_STORE_REQUIRED", 503);
  return row;
}
export async function checkQuickActivatePilotLedger(db: any, proof: QuickActivatePilotProof) {
  return db.transaction((tx: any) => assertQuickActivatePilotLedger(tx, proof));
}
export async function exchangeQuickActivatePilotInvite(database: any | (() => Promise<any>), req: Request, invite: unknown,
  resolveSession: (token: string | undefined) => Promise<SessionUser | null> = resolveActiveSessionUser) {
  assertQuickActivatePilotTransport(req);
  const result = await verify(invite, "invite"); // Invalid proof rejected BEFORE DB/session/provider access.
  const jti = randomBytes(32).toString("hex");
  const proof = { policy: result.policy, participant: result.participant, capabilityHash: digest(jti) };
  await assertQuickActivatePilotSession(proof, await resolveSession(req.cookies?.[COOKIE_NAME]));
  const db = typeof database === "function" ? await database() : database;
  if (!db) deny("PILOT_DURABLE_STORE_REQUIRED", 503);
  await retryQuickActivateTransaction(() => db.transaction(async (tx: any) => {
    await assertQuickActivatePilotOperator(tx, proof);
    const c = columns();
    if (!c.pilotLedger || !c.pilotCapabilityHash) deny("PILOT_DURABLE_STORE_REQUIRED", 503);
    const prior = await locked(tx.select().from(quickActivateRequests).where(eq(quickActivateRequests.requestKey, ledgerKey(proof))));
    if (prior) deny("PILOT_INVITE_REPLAY", 409);
    const now = new Date();
    await tx.insert(quickActivateRequests).values({ requestKey: ledgerKey(proof),
      tokenHash: null, payloadHash: null, email: null, firstName: null, lastName: null,
      addressJson: null, normalizedAddressKey: null, privacyVersion: "pilot-ledger-not-consent", termsVersion: "pilot-ledger-not-consent", termsAcceptedAt: now,
      followupConsent: false, analyticsConsent: false, mode: "self_service", status: "requested", deliveryStatus: "failed",
      expiresAt: new Date(proof.policy.end), pilotLedger: true, pilotWindowId: proof.policy.windowId,
      pilotParticipantHash: proof.participant.emailHash, pilotInviteHash: proof.participant.inviteHash,
      pilotCapabilityHash: proof.capabilityHash, pilotRedeemedAt: now, pilotActivationCount: 0, pilotResetCount: 0 });
  }));
  return issueQuickActivatePilotCookie(proof, jti);
}
async function issueQuickActivatePilotCookie(proof: QuickActivatePilotProof, jti: string) {
  const issued = Math.floor(Date.now() / 1000), expires = Math.floor(proof.policy.end / 1000);
  fresh(proof);
  const cookie = await new SignJWT({ windowId: proof.policy.windowId, policyHash: proof.policy.policyHash, emailHash: proof.participant.emailHash })
    .setProtectedHeader({ alg: "HS256" }).setIssuer("comfortabel-private-pilot").setAudience("quick-activate-pilot-capability")
    .setJti(jti).setIssuedAt(issued).setNotBefore(issued).setExpirationTime(expires).sign(key());
  return { cookie, maxAge: Math.max(0, proof.policy.end - Date.now()) };
}
/** Explicit recipient action only: the actual sent mail token can bootstrap a separate browser once.
 * Ledger deliveryStatus=sent marks this exchange consumed; initial ledger status is failed.
 * It does NOT represent email delivery or legal consent and does NOT change activation/reset counters. */
export async function exchangeQuickActivatePilotConfirmation(database: any | (() => Promise<any>), req: Request, token: unknown,
  resolveSession: (token: string | undefined) => Promise<SessionUser | null> = resolveActiveSessionUser) {
  assertQuickActivatePilotTransport(req);
  const policy = readQuickActivatePilotPolicy();
  if (typeof token !== "string" || !/^[a-f0-9]{96}$/.test(token)) deny();
  const db = typeof database === "function" ? await database() : database;
  if (!db) deny("PILOT_DURABLE_STORE_REQUIRED", 503);
  const jti = randomBytes(32).toString("hex");
  const exchanged = await retryQuickActivateTransaction<{ proof: QuickActivatePilotProof; unchanged: boolean }>(() => db.transaction(async (tx: any) => {
    const row = await locked(tx.select().from(quickActivateRequests).where(eq(quickActivateRequests.tokenHash, digest(token))));
    if (!row || row.pilotLedger || !row.email || row.pilotWindowId !== policy.windowId || row.confirmedAt
      || row.deliveryStatus !== "sent" || row.expiresAt.getTime() <= Date.now()) deny();
    const participant = policy.participants.find(p => p.emailHash === hashPilotIdentity(row.email));
    if (!participant || row.pilotParticipantHash !== participant.emailHash) deny();
    const ledger = await locked(tx.select().from(quickActivateRequests).where(eq(quickActivateRequests.requestKey, ledgerKey({ policy, participant }))));
    if (!ledger?.pilotCapabilityHash) deny();
    const proof: QuickActivatePilotProof = { policy, participant, capabilityHash: ledger.pilotCapabilityHash };
    await assertQuickActivatePilotRequest(tx, proof, row);
    await assertQuickActivatePilotSession(proof, await resolveSession(req.cookies?.[COOKIE_NAME]));
    // A current same-recipient cookie does not need rotation (normal same-browser flow).
    let current: QuickActivatePilotProof | null = null;
    try { current = await verifyQuickActivatePilotCookie(req); } catch { /* Actual mailed token remains the only fallback authority. */ }
    if (current && current.participant.emailHash === participant.emailHash && current.capabilityHash === ledger.pilotCapabilityHash)
      return { proof, unchanged: true };
    if (ledger.deliveryStatus === "sent") deny("PILOT_CONFIRMATION_EXCHANGE_REPLAY", 409);
    if (req.cookies?.[QUICK_ACTIVATE_PILOT_COOKIE]) deny("PILOT_SESSION_MISMATCH");
    const rotated = { ...proof, capabilityHash: digest(jti) };
    await tx.update(quickActivateRequests).set({ pilotCapabilityHash: rotated.capabilityHash, deliveryStatus: "sent" } as any)
      .where(eq(quickActivateRequests.id, ledger.id));
    return { proof: rotated, unchanged: false };
  }));
  if (exchanged.unchanged) return { cookie: null, maxAge: 0 };
  return issueQuickActivatePilotCookie(exchanged.proof, jti);
}
export async function reserveQuickActivatePilotActivation(tx: any, proof: QuickActivatePilotProof, email: string, requestKey: string) {
  assertQuickActivatePilotRecipient(proof, email);
  const row = await assertQuickActivatePilotLedger(tx, proof);
  if (row.pilotActivationCount !== 0) deny("PILOT_ACTIVATION_BUDGET_EXHAUSTED", 429);
  const account = await locked(tx.select().from(users).where(eq(users.email, email)));
  if (proof.participant.account === "new" ? !!account : !account?.isActive || account.id !== proof.participant.userId || account.role !== "user")
    deny("PILOT_ACCOUNT_MISMATCH");
  await tx.update(quickActivateRequests).set({ pilotActivationCount: 1, pilotRequestKey: requestKey } as any).where(eq(quickActivateRequests.id, row.id));
}
export async function assertQuickActivatePilotRequest(tx: any, proof: QuickActivatePilotProof, row: any) {
  const ledger = await assertQuickActivatePilotLedger(tx, proof);
  if (row.pilotLedger || row.pilotWindowId !== proof.policy.windowId || row.pilotParticipantHash !== proof.participant.emailHash
    || ledger.pilotRequestKey !== row.requestKey || ledger.pilotActivationCount !== 1) deny();
  assertQuickActivatePilotRecipient(proof, row.email);
}
/** Only configured pilot recipients are affected. All other existing platform users keep the legacy route. */
export function isQuickActivatePilotAddress(email: string): boolean {
  try {
    const raw = JSON.parse(process.env.QUICK_ACTIVATE_PILOT_POLICY ?? "");
    return Array.isArray(raw?.participants) && raw.participants.some((p: any) => p?.emailHash === hashPilotIdentity(email));
  } catch { return false; }
}
/** Parent must call BEFORE account/token lookups and BEFORE provider, and must NEVER refund/retry this reservation.
 * false = not a pilot recipient: existing reset behavior unchanged. true = one durable pilot reset attempt reserved. */
export async function authorizeQuickActivatePilotReset(req: Request, email: string, options: {
  db: () => Promise<any>; resolveSession?: (token: string | undefined) => Promise<SessionUser | null>;
}): Promise<boolean> {
  if (!isQuickActivatePilotAddress(email)) return false;
  const proof = await verifyQuickActivatePilotCookie(req);
  assertQuickActivatePilotRecipient(proof, email);
  await assertQuickActivatePilotSession(proof, await (options.resolveSession ?? resolveActiveSessionUser)(req.cookies?.[COOKIE_NAME]));
  const db = await options.db();
  if (!db) deny("PILOT_DURABLE_STORE_REQUIRED", 503);
  await retryQuickActivateTransaction(() => db.transaction(async (tx: any) => {
    const ledger = await assertQuickActivatePilotLedger(tx, proof);
    if (ledger.pilotResetCount !== 0) deny("PILOT_RESET_BUDGET_EXHAUSTED", 429);
    const account = await locked(tx.select().from(users).where(eq(users.email, email.trim().toLowerCase())));
    if (!account?.isActive || account.role !== "user" || (proof.participant.account === "existing" && account.id !== proof.participant.userId)) deny("PILOT_ACCOUNT_MISMATCH");
    if (proof.participant.account === "new") {
      if (!ledger.pilotRequestKey) deny("PILOT_ACCOUNT_MISMATCH");
      const activated = await locked(tx.select().from(quickActivateRequests).where(eq(quickActivateRequests.requestKey, ledger.pilotRequestKey)));
      await assertQuickActivatePilotRequest(tx, proof, activated ?? {});
      if (!activated.confirmedAt || !activated.createdNewUser || activated.userId !== account.id) deny("PILOT_ACCOUNT_MISMATCH");
    }
    await tx.update(quickActivateRequests).set({ pilotResetCount: 1 } as any).where(and(eq(quickActivateRequests.id, ledger.id), eq(columns().pilotResetCount, 0)));
  }));
  return true;
}
/** Test-only issuance. There is deliberately no runtime invite creation endpoint or production signer. */
export async function signQuickActivatePilotTestInvite(email: string, jti: string, overrides: Record<string, unknown> = {}) {
  if (process.env.NODE_ENV !== "test" || process.env.TEST_ISOLATED !== "true" || process.env.QUICK_ACTIVATE_PILOT_TEST_SIGNING !== "true") deny();
  const policy = readQuickActivatePilotPolicy();
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ windowId: policy.windowId, policyHash: policy.policyHash, emailHash: hashPilotIdentity(email),
    iat: now, nbf: now, exp: Math.min(now + 600, Math.floor(policy.end / 1000)), jti, ...overrides })
    .setProtectedHeader({ alg: "HS256" }).setIssuer("comfortabel-private-pilot").setAudience("quick-activate-pilot-invite").sign(key());
}
