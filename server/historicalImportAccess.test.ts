import { beforeEach, describe, expect, it, vi } from "vitest";

// Access boundary for historicalImport.run / revert. The DB is a minimal stub:
// the closed gate must stop the call before any parsing, read or write.

const state = vi.hoisted(() => ({ audits: [] as Array<Record<string, unknown>>, dbCalls: 0 }));

vi.mock("./db", () => ({
  getDb: async () => new Proxy({}, {
    get: (_target, prop) => {
      if (prop === "then") return undefined; // not a thenable; awaiting getDb() must not count as access
      state.dbCalls += 1;
      throw new Error("unexpected database access");
    },
  }),
}));
vi.mock("./lib/audit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lib/audit")>();
  return { ...actual, writeAudit: async (_db: unknown, entry: Record<string, unknown>) => { state.audits.push(entry); } };
});

import { appRouter } from "./routers";
import type { TrpcContext } from "./context";

function contextFor(role: "user" | "manager" | "comfortabel_employee" | "admin" | null): TrpcContext {
  return {
    user: role ? {
      id: 930001, email: "historical-import-access@example.invalid", name: "Access test", role, isActive: true,
      createdAt: new Date(), updatedAt: new Date(), lastSignedIn: new Date(),
    } : null,
    req: { protocol: "https", headers: {}, ip: "127.0.0.1" } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  } as TrpcContext;
}

const csv = "sourceSystem,sourceAccountId\nvv7_synthetic_history,SYN-001";

beforeEach(() => {
  state.audits = [];
  state.dbCalls = 0;
});

describe("historicalImport router access boundary", () => {
  it("rejects anonymous, customer, employee and manager callers", async () => {
    await expect(appRouter.createCaller(contextFor(null)).historicalImport.run({ csv })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    for (const role of ["user", "comfortabel_employee", "manager"] as const) {
      await expect(appRouter.createCaller(contextFor(role)).historicalImport.run({ csv })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(appRouter.createCaller(contextFor(role)).historicalImport.revert({ runId: 1 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    expect(state.audits).toHaveLength(0);
  });

  it("blocks an admin at the closed historical_import gate, audits the attempt and touches no data", async () => {
    const admin = appRouter.createCaller(contextFor("admin"));
    await expect(admin.historicalImport.run({ csv })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    await expect(admin.historicalImport.revert({ runId: 7 })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(state.audits.map((entry) => entry.action)).toEqual([
      "historical_import.run_blocked_security_stop",
      "historical_import.revert_blocked_security_stop",
    ]);
    expect(JSON.stringify(state.audits)).not.toContain("SYN-001");
    expect(state.dbCalls).toBe(0);
  });
});
