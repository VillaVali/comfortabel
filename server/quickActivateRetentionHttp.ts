import type { RequestHandler } from "express";
import { z } from "zod";
import {
  authenticateQuickActivateRetentionCallback, authorizeQuickActivateRequestToken,
  authorizeQuickActivateSubjectFromResolvedSession, quickActivateRetentionExecutionEnabled,
  runScheduledQuickActivateRetentionBatch, withdrawQuickActivation,
  type QuickActivateRetentionExecution,
} from "./quickActivateRetention";

/** Parent owns POST mount, rate limit, trusted-proxy policy and JSON/body limit.
 * No DB factory, provider, scheduler registration or request-driven test switch. */
export function createQuickActivateRetentionCallbackHandler(options: {
  db: () => Promise<any>;
  authentication?: Parameters<typeof authenticateQuickActivateRetentionCallback>[1];
  execution?: QuickActivateRetentionExecution;
  batchSize?: number;
}): RequestHandler {
  return async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (req.method !== "POST") { res.status(405).json({ code: "METHOD_NOT_ALLOWED" }); return; }
    try {
      // Authenticate even disabled calls: a callback body never chooses task/DB.
      const identity = await authenticateQuickActivateRetentionCallback(req.headers.cookie, options.authentication);
      if (!quickActivateRetentionExecutionEnabled(options.execution)) {
        res.status(200).json({ status: "disabled", policy: "PROPOSED" }); return;
      }
      // ONE finite sweep segment, committed cursor receipt rather than body.
      res.status(200).json(await runScheduledQuickActivateRetentionBatch(await options.db(), {
        ...options.execution, batchSize: options.batchSize, taskUid: identity.taskUid,
      }));
    } catch (error) {
      const code = (error as { code?: string })?.code;
      const authError = code === "QUICK_ACTIVATE_CALLBACK_UNAUTHORIZED";
      res.status(authError ? 401 : 503).json({ code: authError ? code : "QUICK_ACTIVATE_RETENTION_UNAVAILABLE" });
    }
  };
}
const withdrawalBody = z.object({
  token: z.string().regex(/^[a-f0-9]{96}$/).optional(),
  requestId: z.number().int().positive().max(2147483647).optional(),
  followup: z.boolean().optional(), analytics: z.boolean().optional(), cancelUnconfirmed: z.boolean().optional(),
}).strict();
export function createQuickActivateWithdrawalHandler(options: {
  db: () => Promise<any>;
  resolveSession: (request: Parameters<RequestHandler>[0]) => Promise<{ id: number; isActive: boolean } | null>;
  /** Fixed server configuration only; parent enforces its activeer same-origin policy. */
  appOrigin: string;
  execution?: QuickActivateRetentionExecution;
}): RequestHandler {
  return async (req, res) => {
    res.setHeader("Cache-Control", "no-store"); res.setHeader("Referrer-Policy", "no-referrer");
    if (req.method !== "POST") { res.status(405).json({ code: "METHOD_NOT_ALLOWED" }); return; }
    if (!options.appOrigin || req.headers.origin !== options.appOrigin) {
      res.status(403).json({ code: "QUICK_ACTIVATE_WITHDRAWAL_ORIGIN_REQUIRED" }); return;
    }
    try {
      const body = withdrawalBody.parse(req.body);
      // Token mode deliberately stays request-scoped even if staff is signed in.
      const authorization = body.token ? authorizeQuickActivateRequestToken(body.token) :
        authorizeQuickActivateSubjectFromResolvedSession(await options.resolveSession(req));
      const { token: _token, ...input } = body;
      if (!quickActivateRetentionExecutionEnabled(options.execution)) {
        res.status(503).json({ status: "disabled", policy: "PROPOSED" }); return;
      }
      const result = await withdrawQuickActivation(await options.db(), { ...input, authorization }, options.execution);
      res.status(result.status === "disabled" ? 503 : 200).json(result);
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (error instanceof z.ZodError) { res.status(400).json({ code: "INVALID_INPUT" }); return; }
      const unavailable = !code || ["QUICK_ACTIVATE_RETENTION_DISABLED", "QUICK_ACTIVATE_ROW_LOCK_REQUIRED"].includes(code);
      res.status(unavailable ? 503 : 403).json({ code: unavailable ? "QUICK_ACTIVATE_WITHDRAWAL_UNAVAILABLE" : "QUICK_ACTIVATE_WITHDRAWAL_NOT_ALLOWED" });
    }
  };
}
