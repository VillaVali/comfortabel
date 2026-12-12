import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { computeServerBuildInfo } from "./buildInfo";

function fixture(bundle: string, info?: string) {
  const dir = mkdtempSync(path.join(tmpdir(), "build-info-"));
  const entry = path.join(dir, "index.js");
  writeFileSync(entry, bundle);
  if (info !== undefined) writeFileSync(path.join(dir, "build-info.json"), info);
  return entry;
}

describe("server build info", () => {
  it("hashes the executing bundle and reads commit metadata", () => {
    const entry = fixture("console.log('bundle');", JSON.stringify({ commit: "a".repeat(40), worktreeClean: true, builtAt: "2026-10-20T00:00:00.000Z" }));
    const info = computeServerBuildInfo(entry, "production");
    expect(info.serverBundleSha256).toBe(createHash("sha256").update("console.log('bundle');").digest("hex"));
    expect(info).toMatchObject({ service: "mijncomfortabel", mode: "production", commit: "a".repeat(40), worktreeClean: true });
  });

  it("never fails or leaks on missing or malformed metadata", () => {
    const missing = computeServerBuildInfo(fixture("x"), "production");
    expect(missing).toMatchObject({ commit: "unknown", worktreeClean: null, builtAt: null });
    const malformed = computeServerBuildInfo(fixture("x", "{not json"), "production");
    expect(malformed.commit).toBe("unknown");
    const injected = computeServerBuildInfo(fixture("x", JSON.stringify({ commit: "<script>", secret: "s3cr3t", env: { JWT_SECRET: "x" } })), "production");
    expect(injected.commit).toBe("unknown");
    expect(Object.keys(injected).sort()).toEqual(["builtAt", "commit", "mode", "serverBundleSha256", "service", "startedAt", "worktreeClean"]);
    expect(JSON.stringify(injected)).not.toMatch(/s3cr3t|JWT_SECRET/);
  });
});
