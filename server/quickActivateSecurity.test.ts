import { afterEach, describe, it, expect, vi } from "vitest";
import { securityHeaders } from "./securityMiddleware";
afterEach(() => vi.unstubAllEnvs());
function headers() { const result = new Map<string, string>(); let called = false; securityHeaders({ path: "/api/quick-activate/config" } as any, { setHeader: (k: string, v: string) => result.set(k, v) } as any, (() => { called = true; }) as any); expect(called).toBe(true); return result; }
describe("Quick Activate preview header boundary", () => {
  it("preserves production DENY regardless of misleading preview flags", () => { vi.stubEnv("NODE_ENV", "production"); vi.stubEnv("TEST_ISOLATED", "true"); vi.stubEnv("QUICK_ACTIVATE_PREVIEW", "true"); const h = headers(); expect(h.get("X-Frame-Options")).toBe("DENY"); expect(h.get("X-Content-Type-Options")).toBe("nosniff"); expect(h.get("Cache-Control")).toBe("no-store"); });
  it("only allows managed embedding in the explicit isolated development preview", () => { vi.stubEnv("NODE_ENV", "development"); vi.stubEnv("TEST_ISOLATED", "true"); vi.stubEnv("QUICK_ACTIVATE_PREVIEW", "true"); expect(headers().has("X-Frame-Options")).toBe(false); });
  it("retains protection for ordinary development and tests", () => { vi.stubEnv("NODE_ENV", "development"); vi.stubEnv("TEST_ISOLATED", "false"); vi.stubEnv("QUICK_ACTIVATE_PREVIEW", "true"); expect(headers().get("X-Frame-Options")).toBe("DENY"); vi.stubEnv("NODE_ENV", "test"); vi.stubEnv("TEST_ISOLATED", "true"); expect(headers().get("X-Frame-Options")).toBe("DENY"); });
});
