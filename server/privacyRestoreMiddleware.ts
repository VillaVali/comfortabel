import { Router, type Request, type RequestHandler } from "express";
import { PrivacyRestoreService, authorizeRestoreAdminFromResolvedSession, type RestoreAdminAuthorization, type RestoreMode } from "./privacyRestore";

export async function resolvePrivacyRestoreAdminAuthorization(req: Request): Promise<RestoreAdminAuthorization> {
  // Dynamic import avoids any DB path until a controlled admin operation. Uses
  // existing signed-cookie verification AND active-user lookup, never headers.
  const { COOKIE_NAME, resolveActiveSessionUser } = await import("./context");
  const user = await resolveActiveSessionUser(req.cookies?.[COOKIE_NAME]);
  return authorizeRestoreAdminFromResolvedSession(user);
}

/** Mount AFTER cookie parsing/non-sensitive build-info, BEFORE every /api route,
 * auth, uploads, tRPC batch, financial/provider webhooks included. Explicit
 * exceptions are non-PII health and a separately mounted authorized admin router.
 * Do not grant access by a prefix such as '/api/privacyRestore'; use exact paths.
 */
export function createPrivacyRestoreMiddleware(options: {
  service?: PrivacyRestoreService; mode?: RestoreMode;
  nonSensitiveHealthPaths?: readonly string[];
  restoreAdminPaths?: readonly string[];
} = {}): RequestHandler {
  const mode = options.mode ?? "normal";
  const health = new Set(options.nonSensitiveHealthPaths ?? []);
  const controlled = new Set(options.restoreAdminPaths ?? []);
  const validMode = ["normal", "restore", "quarantine"].includes(mode);
  return async (req, res, next) => {
    try {
      if (health.has(req.path) && (req.method === "GET" || req.method === "HEAD")) return next();
      if (controlled.has(req.path) && req.method === "POST") {
        await resolvePrivacyRestoreAdminAuthorization(req);
        return next(); // Admin router independently repeats auth and CSRF check.
      }
      // An explicit startup quarantine cannot be overridden by a normal-mode
      // injected service. After verification an operator restarts in normal mode.
      const decision = !validMode || mode !== "normal" ?
        { open: false, code: validMode ? "RESTORE_STARTUP_QUARANTINED" : "RESTORE_MODE_INVALID" } :
        options.service ? await options.service.accessDecision() : { open: true, code: "NORMAL_OPERATION" };
      if (decision.open) return next();
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Retry-After", "60");
      res.status(503).json({ error: "PRIVACY_RESTORE_QUARANTINE", code: decision.code });
    } catch {
      res.setHeader("Cache-Control", "no-store");
      res.status(503).json({ error: "PRIVACY_RESTORE_QUARANTINE", code: "RESTORE_ACCESS_VERIFICATION_FAILED" });
    }
  };
}

export const PRIVACY_RESTORE_ADMIN_OPERATIONS = ["validatejournal", "startrestore", "replay", "verify", "unquarantine"] as const;
/** Parent mounts at '/api/privacy-restore-admin'. allowedOrigin supplied by
 * server config, never reconstructed from request Host/X-Forwarded-* headers.
 * Keep outside public tRPC batches; empty input prevents caller-supplied roles,
 * paths, pseudonyms, journal-head or raw PII. Uses cookie-parser before mount.
 */
export function createPrivacyRestoreAdminRouter(service: PrivacyRestoreService, options: { allowedOrigin: string }) {
  const origin = new URL(options.allowedOrigin).origin;
  const router = Router();
  for (const operation of PRIVACY_RESTORE_ADMIN_OPERATIONS) router.post(`/${operation}`, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (req.headers.origin !== origin || (req.body && Object.keys(req.body).length)) {
      res.status(403).json({ error: "RESTORE_ADMIN_REQUEST_REJECTED" }); return;
    }
    try {
      const auth = await resolvePrivacyRestoreAdminAuthorization(req);
      const result = operation === "validatejournal" ? await service.validateJournal(auth) :
        operation === "startrestore" ? await service.startRestore(auth) : operation === "replay" ? await service.replay(auth) :
          operation === "verify" ? await service.verifyRestore(auth) : await service.unquarantine(auth);
      res.status(result.status === "blocked" ? 409 : 200).json(result);
    } catch (error: any) {
      const code = typeof error?.code === "string" && /^[A-Z0-9_]+$/.test(error.code) ? error.code : "RESTORE_ADMIN_OPERATION_BLOCKED";
      res.status(code === "RESTORE_ADMIN_REQUIRED" ? 403 : 409).json({ error: "RESTORE_ADMIN_OPERATION_BLOCKED", code });
    }
  });
  return router;
}
