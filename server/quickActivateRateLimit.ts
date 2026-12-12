import type { Request, RequestHandler, Response } from "express";

/** Candidate single-process policy, not a shared/multi-replica abuse boundary.
 * Bounded keys/counters, no bodies, tokens or caller-supplied actor identifiers. */
export function createBoundedQuota(windowMs: number, max: number, maxKeys = 10_000) {
  const windows = new Map<string, { at: number; count: number }>();
  return (key: string, res: Response): boolean => {
    const now = Date.now();
    let row = windows.get(key);
    if (!row || now - row.at >= windowMs) {
      if (windows.size >= maxKeys) {
        for (const [storedKey, stored] of Array.from(windows)) if (now - stored.at >= windowMs) windows.delete(storedKey);
      }
      if (windows.size >= maxKeys && !windows.has(key)) return reject(res, windowMs);
      windows.set(key, row = { at: now, count: 0 });
    }
    if (row.count >= max) return reject(res, Math.max(1, windowMs - (now - row.at)));
    row.count += 1;
    return true;
  };
}
function reject(res: Response, remainingMs: number): false {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Retry-After", String(Math.max(1, Math.ceil(remainingMs / 1000))));
  res.status(429).json({ error: "Te veel aanvragen. Probeer het later opnieuw.", code: "RATE_LIMITED" });
  return false;
}
export function rateLimitIp(req: Request): string {
  // Express resolves req.ip using the application's trust-proxy decision.
  return req.ip || req.socket.remoteAddress || "unknown";
}
export function createBoundedIpRateLimit(windowMs: number, max: number): RequestHandler {
  const consume = createBoundedQuota(windowMs, max);
  return (req, res, next) => { if (consume(rateLimitIp(req), res)) next(); };
}
