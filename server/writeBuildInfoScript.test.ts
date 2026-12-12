import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const script = path.resolve(process.cwd(), "scripts/write-build-info.mjs");

describe("write-build-info archive fallback", () => {
  it("uses the substituted Git-archive commit without Git metadata", () => {
    const directory = mkdtempSync(path.join(tmpdir(), "build-info-archive-"));
    mkdirSync(path.join(directory, "dist"));
    mkdirSync(path.join(directory, "server"));
    writeFileSync(path.join(directory, "dist", "index.js"), "console.log('server bundle');");
    writeFileSync(path.join(directory, "server", "releaseCommit.ts"), `export const RELEASE_COMMIT = "${"a".repeat(40)}";\n`);

    execFileSync(process.execPath, [script], { cwd: directory, stdio: "pipe" });

    const info = JSON.parse(readFileSync(path.join(directory, "dist", "build-info.json"), "utf8"));
    expect(info).toMatchObject({ commit: "a".repeat(40), worktreeClean: null });
    expect(info.serverBundleSha256).toMatch(/^[0-9a-f]{64}$/);
  });
});
