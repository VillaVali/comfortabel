import { describe, expect, it } from "vitest";
import { isRetentionDue, retentionDeadline } from "./privacy";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("privacy-livegang controls", () => {
  it("calculates the 90-day deadline from account-stop time", () => {
    const stoppedAt = new Date("2026-01-01T00:00:00.000Z");
    expect(retentionDeadline(stoppedAt).toISOString()).toBe("2026-04-01T00:00:00.000Z");
    expect(isRetentionDue(stoppedAt, new Date("2026-03-31T23:59:59.000Z"))).toBe(false);
    expect(isRetentionDue(stoppedAt, new Date("2026-04-01T00:00:00.000Z"))).toBe(true);
  });

  it("keeps earlier privacy requests independent of the retention deadline", () => {
    const stoppedAt = new Date("2026-01-01T00:00:00.000Z");
    const earlierRequest = new Date("2026-01-02T00:00:00.000Z");
    expect(isRetentionDue(stoppedAt, earlierRequest)).toBe(false);
  });

  it("does not load the non-essential Umami script", () => {
    const index = readFileSync(resolve(process.cwd(), "client/index.html"), "utf8");
    expect(index).not.toContain("/umami");
    expect(index).not.toContain("VITE_ANALYTICS_ENDPOINT");
  });
});
