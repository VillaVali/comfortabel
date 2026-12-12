import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { Router } from "express";

/**
 * Minimal, non-sensitive server release identity for black-box verification.
 * The bundle hash is computed from the file the running process actually
 * executes, so it does not depend on platform metadata or git availability.
 */
export type ServerBuildInfo = {
  service: "mijncomfortabel";
  mode: string;
  serverBundleSha256: string | null;
  commit: string;
  worktreeClean: boolean | null;
  builtAt: string | null;
  startedAt: string;
};

export function computeServerBuildInfo(entryFile: string, mode = process.env.NODE_ENV ?? "unknown"): ServerBuildInfo {
  let serverBundleSha256: string | null = null;
  try {
    serverBundleSha256 = createHash("sha256").update(readFileSync(entryFile)).digest("hex");
  } catch {
    serverBundleSha256 = null;
  }
  let commit = "unknown";
  let worktreeClean: boolean | null = null;
  let builtAt: string | null = null;
  const infoPath = path.join(path.dirname(entryFile), "build-info.json");
  try {
    if (existsSync(infoPath)) {
      const parsed = JSON.parse(readFileSync(infoPath, "utf8")) as Record<string, unknown>;
      if (typeof parsed.commit === "string" && /^[0-9a-f]{7,40}$/.test(parsed.commit)) commit = parsed.commit;
      if (typeof parsed.worktreeClean === "boolean") worktreeClean = parsed.worktreeClean;
      if (typeof parsed.builtAt === "string" && !Number.isNaN(Date.parse(parsed.builtAt))) builtAt = parsed.builtAt;
    }
  } catch {
    // A malformed build-info file must never prevent the server from starting.
  }
  return { service: "mijncomfortabel", mode, serverBundleSha256, commit, worktreeClean, builtAt, startedAt: new Date().toISOString() };
}

/** GET /api/build-info — computed once at start; contains no secrets, config or user data. */
export function createBuildInfoRouter(entryFile: string): Router {
  const info = computeServerBuildInfo(entryFile);
  const router = Router();
  router.get("/", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json(info);
  });
  return router;
}
