import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { assertIsolatedTestDatabaseUrl } from "../server/test/isolatedDatabaseGuard";

const root = "/home/ubuntu/execution-003-20261210";
const source = JSON.parse(readFileSync(path.join(root, "private/test-env.json"), "utf8"));
const env: Record<string, string> = { PATH: source.PATH, HOME: `${root}/privacy`, NODE_ENV: "test", TEST_ISOLATED: "true",
  TEST_DATABASE_URL: source.TEST_DATABASE_URL, PRIVACY_RESTORE_MYSQL_TEST: "true" };
// No inherited provider/JWT/DB config. Guard runs before child process can connect.
for (const key of ["DATABASE_URL", "DRIZZLE_DATABASE_URL"]) delete process.env[key];
process.env.NODE_ENV = "test"; process.env.TEST_ISOLATED = "true";
const checked = assertIsolatedTestDatabaseUrl(env.TEST_DATABASE_URL);
if (checked.database !== "comfortabel_exec003_830923d0") throw Error("dedicated Execution003 DB required");
const result = spawnSync(process.execPath, ["node_modules/vitest/vitest.mjs", "run", "server/privacyRestore.mysql.test.ts",
  "--reporter=json", `--outputFile=${root}/privacy/mysql-tests.json`], { cwd: path.join(root, "candidate"), env, encoding: "utf8", timeout: 110_000 });
// Vitest outputs no DSN/secret values; only report location and test failure codes.
process.stdout.write(result.stdout ?? ""); process.stderr.write(result.stderr ?? "");
if (result.error) throw new Error("PRIVACY_RESTORE_TEST_RUNNER_FAILED");
process.exitCode = result.status ?? 1;
