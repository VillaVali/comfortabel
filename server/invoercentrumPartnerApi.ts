import express, { type NextFunction, type Request, type Response } from "express";
import { TRPCError } from "@trpc/server";
import { getDb } from "./db";
import {
  authenticateSyntheticPartner,
  getPartnerReceipt,
  parsePartnerCsvToEnvelope,
  submitPartnerEnvelope,
} from "./invoercentrumPartner";
import { PARTNER_MAX_REQUEST_BYTES } from "../shared/invoercentrum";
import { CURRENT_LEGAL_CONFIGURATION } from "../shared/legalConfig";
import { assertCapabilityOpen, ReleaseGateError } from "./featureGates";

export const invoercentrumPartnerApiRouter = express.Router();
const PRE_AUTH_WINDOW_MS = 60_000;
const PRE_AUTH_LIMIT = 30;
const preAuthBuckets = new Map<string, { startedAt: number; count: number }>();
const partnerLegalContext = {
  brand: CURRENT_LEGAL_CONFIGURATION.brand.displayName,
  product: CURRENT_LEGAL_CONFIGURATION.brand.productName,
  operatedBy: CURRENT_LEGAL_CONFIGURATION.legalEntity.legalName,
  chamberOfCommerceNumber: CURRENT_LEGAL_CONFIGURATION.legalEntity.chamberOfCommerceNumber,
  legalDocumentState: "concept_not_published" as const,
  futureLegalEntityTransition: "disabled" as const,
};

function preAuthBucketKey(req: Request) {
  // The key ID is intentionally truncated and never returned or logged. The
  // source IP adds a second boundary before expensive credential verification.
  const keyId = req.header("authorization")?.match(/^PartnerKey\s+([^.\s]{1,80})\./i)?.[1] ?? "unknown";
  return `${req.ip || req.socket.remoteAddress || "unknown"}:${keyId.slice(0, 32)}`;
}

function preAuthRateLimit(req: Request, res: Response, next: NextFunction) {
  const now = Date.now();
  if (preAuthBuckets.size > 10_000) {
    for (const [key, bucket] of Array.from(preAuthBuckets.entries())) if (now - bucket.startedAt >= PRE_AUTH_WINDOW_MS) preAuthBuckets.delete(key);
  }
  const key = preAuthBucketKey(req);
  const previous = preAuthBuckets.get(key);
  const bucket = !previous || now - previous.startedAt >= PRE_AUTH_WINDOW_MS ? { startedAt: now, count: 0 } : previous;
  if (bucket.count >= PRE_AUTH_LIMIT) {
    res.setHeader("Retry-After", "60");
    res.status(429).json({ type: "https://comfortabel.invalid/problems/pre_auth_rate_limited", title: "Partnerinvoer afgewezen", status: 429, detail: "Te veel aanmeldpogingen. Probeer later opnieuw." });
    return;
  }
  bucket.count += 1;
  preAuthBuckets.set(key, bucket);
  next();
}

function requirePartnerIntakeOpen(_req: Request, res: Response, next: NextFunction) {
  try {
    assertCapabilityOpen("partner_intake");
    next();
  } catch (error) {
    const detail = error instanceof ReleaseGateError ? error.message : "Partnerinvoer is tijdelijk niet beschikbaar.";
    res.status(503).json({ type: "https://comfortabel.invalid/problems/security_release_stop", title: "Partnerinvoer geblokkeerd", status: 503, detail });
  }
}

function statusFor(error: unknown) {
  if (!(error instanceof TRPCError)) return 500;
  return ({
    BAD_REQUEST: 400,
    UNAUTHORIZED: 401,
    FORBIDDEN: 403,
    NOT_FOUND: 404,
    CONFLICT: 409,
    TOO_MANY_REQUESTS: 429,
  } as Record<string, number>)[error.code] ?? 500;
}

function safeProblem(error: unknown) {
  const status = statusFor(error);
  const code = error instanceof TRPCError ? error.code.toLowerCase() : "internal_error";
  // Never return payload, secret, header or storage data in a partner response.
  const detail = status >= 500 ? "Partnerinvoer kon niet veilig worden verwerkt." : error instanceof Error ? error.message : "Partnerinvoer is afgewezen.";
  return { status, body: { type: `https://comfortabel.invalid/problems/${code}`, title: "Partnerinvoer afgewezen", status, detail } };
}

async function partnerPrincipal(req: Request) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
  return { db, principal: await authenticateSyntheticPartner(db, req.header("authorization")) };
}

// Registered before the global JSON parser so abusive requests are stopped
// before payload parsing and synchronous credential verification.
invoercentrumPartnerApiRouter.use(requirePartnerIntakeOpen);
invoercentrumPartnerApiRouter.use(preAuthRateLimit);
invoercentrumPartnerApiRouter.use(express.json({ limit: PARTNER_MAX_REQUEST_BYTES, strict: true }));
invoercentrumPartnerApiRouter.use(express.text({ type: ["text/csv", "application/csv"], limit: PARTNER_MAX_REQUEST_BYTES }));

invoercentrumPartnerApiRouter.post("/v1/submissions", async (req, res) => {
  try {
    const contentType = (req.header("content-type") ?? "").toLowerCase().split(";", 1)[0];
    if (contentType !== "application/json" && contentType !== "text/csv" && contentType !== "application/csv") {
      res.status(415).json({ type: "https://comfortabel.invalid/problems/unsupported_media_type", title: "Partnerinvoer afgewezen", status: 415, detail: "Gebruik application/json of text/csv." });
      return;
    }
    const { db, principal } = await partnerPrincipal(req);
    const idempotencyKey = req.header("idempotency-key");
    if (!idempotencyKey) {
      res.status(400).json({ type: "https://comfortabel.invalid/problems/missing_idempotency_key", title: "Partnerinvoer afgewezen", status: 400, detail: "Idempotency-Key ontbreekt." });
      return;
    }
    const correlationId = req.header("x-correlation-id")?.slice(0, 120);
    const envelope = contentType === "application/json"
      ? req.body
      : parsePartnerCsvToEnvelope(typeof req.body === "string" ? req.body : "", principal);
    const result = await submitPartnerEnvelope(db, principal, envelope, {
      channel: contentType === "application/json" ? "api_json" : "api_csv",
      idempotencyKey,
      correlationId,
    });
    res.status(result.replayed ? 200 : 202).json({ ...result, contractVersion: "comfortabel.partner-intake/v1", legalContext: partnerLegalContext });
  } catch (cause) {
    const problem = safeProblem(cause);
    if (problem.status === 429) res.setHeader("Retry-After", "60");
    res.status(problem.status).json(problem.body);
  }
});

invoercentrumPartnerApiRouter.get("/v1/submissions/:receiptKey", async (req, res) => {
  try {
    if (!/^s6r_[a-f0-9]{32}$/i.test(req.params.receiptKey)) throw new TRPCError({ code: "NOT_FOUND" });
    const { db, principal } = await partnerPrincipal(req);
    const receipt = await getPartnerReceipt(db, principal, req.params.receiptKey);
    res.status(200).json({ ...receipt, contractVersion: "comfortabel.partner-intake/v1", legalContext: partnerLegalContext });
  } catch (cause) {
    const problem = safeProblem(cause);
    res.status(problem.status).json(problem.body);
  }
});

invoercentrumPartnerApiRouter.all("/v1/*", (_req, res) => {
  res.status(405).json({ type: "https://comfortabel.invalid/problems/method_not_allowed", title: "Partnerinvoer afgewezen", status: 405, detail: "Methode of endpoint is niet beschikbaar." });
});

// Explicit error boundary for the text parser's size handling.
invoercentrumPartnerApiRouter.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const status = (error as { type?: string })?.type === "entity.too.large" ? 413 : 400;
  res.status(status).json({ type: `https://comfortabel.invalid/problems/${status === 413 ? "payload_too_large" : "invalid_request"}`, title: "Partnerinvoer afgewezen", status, detail: status === 413 ? "Partnerrequest is te groot." : "Partnerrequest is ongeldig." });
});
