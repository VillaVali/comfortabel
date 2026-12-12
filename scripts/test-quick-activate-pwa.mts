import { mkdtempSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";

// No inherited provider, DB or session credentials; Vite must not load .env files.
const root = resolve(import.meta.dirname, "..");
const safeEnv = {
  PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin",
  HOME: process.env.HOME || "/home/ubuntu",
  TMPDIR: tmpdir(),
  NODE_ENV: "production",
};
for (const key of Object.keys(process.env)) delete process.env[key];
Object.assign(process.env, safeEnv);
process.chdir(root);
const directory = mkdtempSync(resolve(tmpdir(), "comfortabel-quick-activate-pwa-"));
const publicDir = resolve(directory, "public");
const emptyEnvDir = resolve(directory, "empty-env");
mkdirSync(emptyEnvDir);
console.log(`PWA isolated build: ${publicDir}`);
console.log("Safety: envFile=false; empty envDir; sanitized environment; client-only build; no application server/DB/provider.");
const { build } = await import("vite");
await build({
  configFile: resolve(root, "vite.config.ts"),
  envFile: false,
  envDir: emptyEnvDir,
  build: { outDir: publicDir, emptyOutDir: true },
});
const suites = [
  ["server/quickActivatePwa.test.ts", "server/quickActivateBuild.test.ts",
    "server/quickActivateUi.test.ts", "server/quickActivateSecurity.test.ts"],
  // Full existing HTTP/session and brand suites: no selection skips.
  // Only external database/provider boundaries use local adapters.
  ["server/acquisition.test.ts"],
  ["server/brandLoadingUi.test.ts", "server/quickActivateLoginReturn.test.ts"],
];
let status = 0;
for (const suite of suites) {
  const result = spawnSync(process.execPath, [
    resolve(root, "node_modules/vitest/vitest.mjs"), "run", "--config", "vitest.config.ts", ...suite,
  ], {
    cwd: root,
    env: { ...safeEnv, NODE_ENV: "test", TEST_ISOLATED: "true", QUICK_ACTIVATE_PWA_BUILD_DIR: publicDir },
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) status = result.status ?? 1;
}
console.log(`PWA artifacts retained for inspection: ${directory}`);
process.exitCode = status;
