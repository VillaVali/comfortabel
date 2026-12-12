import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./context";

function contextFor(role: "user" | "comfortabel_employee" | "manager" | "admin" | null): TrpcContext {
  return {
    user: role
      ? {
          id: 999999,
          email: "synthetic-access-test@example.invalid",
          name: "Synthetic access test",
          role,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
          lastSignedIn: new Date(),
        }
      : null,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
}

describe("Invoercentrum access boundary", () => {
  it("rejects an unauthenticated direct request before any concept data is read", async () => {
    const caller = appRouter.createCaller(contextFor(null));
    await expect(caller.invoercentrum.dashboard()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(caller.invoercentrum.videoDashboard({ testBatchKey: "sprint3-video-verify-2026-10-17" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(caller.invoercentrum.sprint4Dashboard({ testBatchKey: "sprint4-batch-verify-2026-10-17", cursor: 0 })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(caller.invoercentrum.sprint5Dashboard({ testBatchKey: "sprint5-queue-verify-2026-10-17", cursor: 0 })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(caller.invoercentrum.sprint7aOnboardingDashboard({ testBatchKey: "sprint7a-historical-onboarding-verify-2026-10-17" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("rejects a customer account from the internal Invoercentrum", async () => {
    const caller = appRouter.createCaller(contextFor("user"));
    await expect(caller.invoercentrum.dashboard()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.invoercentrum.reviewEvidence({
      testBatchKey: "cto-verify-2026-10-17",
      id: 1,
      decision: "accepted",
    })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.invoercentrum.reviewVideoTimeline({
      testBatchKey: "sprint3-video-verify-2026-10-17",
      id: 1,
      decision: "accepted",
    })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.invoercentrum.runSprint4Batch({ testBatchKey: "sprint4-batch-verify-2026-10-17" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.invoercentrum.runSprint5Queue({ testBatchKey: "sprint5-queue-verify-2026-10-17" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.invoercentrum.seedSprint7aOnboarding({ testBatchKey: "sprint7a-historical-onboarding-verify-2026-10-17" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("rejects an employee account without test-administrator authority", async () => {
    const caller = appRouter.createCaller(contextFor("comfortabel_employee"));
    await expect(caller.invoercentrum.dashboard()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("allows a manager to read only the dedicated synthetic test batch", async () => {
    const caller = appRouter.createCaller(contextFor("manager"));
    const result = await caller.invoercentrum.dashboard({ testBatchKey: "cto-verify-2026-10-17" });
    expect(result.testBatchKey).toBe("cto-verify-2026-10-17");
    expect(result.safety.customerLinks).toBe("none");
    const video = await caller.invoercentrum.videoDashboard({ testBatchKey: "sprint3-video-verify-2026-10-17" });
    expect(video).toMatchObject({ syntheticOnly: true, transcript: "transcription_unavailable" });
    const sprint4 = await caller.invoercentrum.sprint4Dashboard({ testBatchKey: "sprint4-batch-verify-2026-10-17", cursor: 0 });
    expect(sprint4.syntheticOnly).toBe(true);
    const sprint5 = await caller.invoercentrum.sprint5Dashboard({ testBatchKey: "sprint5-queue-verify-2026-10-17", cursor: 0 });
    expect(sprint5.syntheticOnly).toBe(true);
    const sprint7a = await caller.invoercentrum.sprint7aOnboardingDashboard({ testBatchKey: "sprint7a-historical-onboarding-verify-2026-10-17" });
    expect(sprint7a).toMatchObject({ syntheticOnly: true, productionReleaseAvailable: false });
    await expect(caller.invoercentrum.runSprint4Batch({ testBatchKey: "sprint4-batch-verify-2026-10-17" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.invoercentrum.runSprint5Queue({ testBatchKey: "sprint5-queue-verify-2026-10-17" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.invoercentrum.resetSyntheticTestBatch()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.invoercentrum.seedSprint7aOnboarding({ testBatchKey: "sprint7a-historical-onboarding-verify-2026-10-17" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.invoercentrum.authorizeSprint7aSeparateRelease({ testBatchKey: "sprint7a-historical-onboarding-verify-2026-10-17", caseKey: "001" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
