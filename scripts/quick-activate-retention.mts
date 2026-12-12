#!/usr/bin/env node
import { QUICK_ACTIVATE_RETENTION_POLICY, runQuickActivateRetentionBatch } from "../server/quickActivateRetention";

/** No implicit project/provider env, connection, schedule or production mutation.
 * For production use the reviewed authenticated native callback after approval.
 * Local execution MUST use the parent's credential-private isolated env-i runner. */
const args = new Set(process.argv.slice(2));
if (!args.size || args.has("--policy")) {
  console.log(JSON.stringify({ ...QUICK_ACTIVATE_RETENTION_POLICY, executionDefault: "OFF", route: "/api/scheduled/quick-activate-retention" }));
} else {
  if (![...args].every(arg => ["--synthetic", "--dry-run"].includes(arg)) ||
      process.env.NODE_ENV !== "test" || process.env.TEST_ISOLATED !== "true" ||
      process.env.DATABASE_URL || process.env.DRIZZLE_DATABASE_URL || process.env.RESEND_API_KEY)
    throw Error("Only explicit isolated synthetic execution or dry-run is supported by this CLI");
  const { assertIsolatedTestDatabaseUrl, createIsolatedTestPool } = await import("../server/test/isolatedDatabaseGuard");
  const config = assertIsolatedTestDatabaseUrl(process.env.TEST_DATABASE_URL);
  if (config.database !== process.env.RELEASE_NAMESPACE || !/^comfortabel_release3_[a-f0-9]{12}$/.test(config.database))
    throw Error("Explicit parent-owned release3 namespace required");
  const { drizzle } = await import("drizzle-orm/mysql2");
  const pool = createIsolatedTestPool(config.url);
  try {
    const result = await runQuickActivateRetentionBatch(drizzle(pool), {
      execution: args.has("--synthetic") ? "synthetic" : undefined,
      dryRun: args.has("--dry-run"), batchSize: 50,
    });
    console.log(JSON.stringify(result));
  } finally { await pool.end(); }
}
