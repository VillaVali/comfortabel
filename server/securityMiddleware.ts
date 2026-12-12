import type { RequestHandler } from "express";

/** Security baseline that does not rely on unverified X-Forwarded-For headers. */
export const securityHeaders: RequestHandler = (req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  // The isolated HTTPS preview is embedded by Manus. Production keeps DENY.
  const isolatedPreview = process.env.NODE_ENV === "development"
    && process.env.TEST_ISOLATED === "true" && process.env.QUICK_ACTIVATE_PREVIEW === "true";
  if (!isolatedPreview) res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  if (req.path.startsWith("/api/")) res.setHeader("Cache-Control", "no-store");
  next();
};

/**
 * Small in-process limiter for exposed authentication endpoints. It is deliberately
 * described as a development boundary, not a distributed production control.
 */
export function createLocalRateLimit(options: { windowMs: number; max: number }): RequestHandler {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip || req.socket.remoteAddress || "unknown";
    const state = hits.get(key);
    if (!state || state.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }
    if (state.count >= options.max) {
      res.status(429).json({ error: "Te veel verzoeken. Probeer later opnieuw.", code: "RATE_LIMITED" });
      return;
    }
    state.count += 1;
    next();
  };
}
