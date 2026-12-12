// Writes dist/build-info.json after the server bundle is built.
// Never fails the build: missing git or files result in "unknown"/null values.
import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

function git(command) {
  try {
    return execSync(`git ${command}`, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return null;
  }
}

function archiveCommit() {
  try {
    const source = readFileSync("server/releaseCommit.ts", "utf8");
    const match = source.match(/RELEASE_COMMIT\s*=\s*"([0-9a-f]{40})"/);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

try {
  // `git archive` substitutes RELEASE_COMMIT through .gitattributes. This keeps
  // an archive-built deployment independently verifiable too.
  const commit = git("rev-parse HEAD") ?? archiveCommit() ?? "unknown";
  const status = git("status --porcelain");
  const serverBundleSha256 = existsSync("dist/index.js")
    ? createHash("sha256").update(readFileSync("dist/index.js")).digest("hex")
    : null;
  const info = {
    commit,
    worktreeClean: status === null ? null : status.length === 0,
    builtAt: new Date().toISOString(),
    serverBundleSha256,
  };
  writeFileSync("dist/build-info.json", `${JSON.stringify(info, null, 2)}\n`);
  console.log(`[build-info] commit=${commit} serverBundleSha256=${serverBundleSha256 ?? "unknown"}`);
} catch (error) {
  console.warn("[build-info] skipped:", error instanceof Error ? error.message : String(error));
}
