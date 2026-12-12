import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./context";

function contextFor(role: "user" | "manager" | "admin" | null): TrpcContext {
  return {
    user: role ? {
      id: 920001,
      email: "profile-b-access@example.invalid",
      name: "Profile B access test",
      role,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    } : null,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
}

describe("Profile B internal demo access boundary", () => {
  it("rejects unauthenticated, customer and manager calls before the snapshot is exposed", async () => {
    await expect(appRouter.createCaller(contextFor(null)).profileBDemo.journey()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(appRouter.createCaller(contextFor("user")).profileBDemo.journey()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(appRouter.createCaller(contextFor("manager")).profileBDemo.journey()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("returns the fixture to an admin without customer or provider effects", async () => {
    const result = await appRouter.createCaller(contextFor("admin")).profileBDemo.journey();
    expect(result.accountCreated).toBe(false);
    expect(result.activePropertyChanged).toBe(false);
    expect(result.providerCalls).toBe(0);
    expect(result.stages).toHaveLength(6);
    expect(result.stages.find((stage) => stage.id === "yepi")?.truth).toBe("gesimuleerd");
    expect(result.stages.find((stage) => stage.id === "mati")?.truth).toBe("geblokkeerd");
  });
});
