import { afterEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ row: null as any, selection: null as any }));
vi.mock("./db", () => ({ getDb: async () => ({ select: (selection: any) => { state.selection = selection; return { from: () => ({ where: () => ({ limit: async () => state.row ? [state.row] : [] }) }) }; } }) }));
import { createSessionToken, resolveActiveSessionUser } from "./context";
afterEach(() => { vi.unstubAllEnvs(); state.row = null; });
describe("active session includes onboarding metadata only", () => {
  it("retains completed onboarding for authenticated dossier return", async () => { vi.stubEnv("COMFORTABEL_SESSION_SECRET", "synthetic-session-secret-with-sufficient-length-only"); const date = new Date("2026-11-03T10:00:00Z"); state.row = { id: 1, isActive: true, onboardingCompletedAt: date }; const user = await resolveActiveSessionUser(await createSessionToken(1)); expect(user?.onboardingCompletedAt).toEqual(date); expect(state.selection).toHaveProperty("onboardingCompletedAt"); expect(state.selection).not.toHaveProperty("passwordHash"); });
  it("preserves null for genuine unfinished onboarding", async () => { vi.stubEnv("COMFORTABEL_SESSION_SECRET", "synthetic-session-secret-with-sufficient-length-only"); state.row = { id: 1, isActive: true, onboardingCompletedAt: null }; expect((await resolveActiveSessionUser(await createSessionToken(1)))?.onboardingCompletedAt).toBeNull(); });
  it("does not make inactive accounts visible", async () => { vi.stubEnv("COMFORTABEL_SESSION_SECRET", "synthetic-session-secret-with-sufficient-length-only"); state.row = { id: 1, isActive: false, onboardingCompletedAt: new Date() }; expect(await resolveActiveSessionUser(await createSessionToken(1))).toBeNull(); });
});
