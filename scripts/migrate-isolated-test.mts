import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { createIsolatedTestPool, isolatedTestEnvironmentSummary } from "../server/test/isolatedDatabaseGuard";

/**
 * Disposable synthetic migrations only.
 *
 * Required environment:
 *   NODE_ENV=test
 *   TEST_ISOLATED=true
 *   TEST_DATABASE_URL=mysql://...@127.0.0.1:3307/comfortabel_<synthetic_name>
 *
 * DATABASE_URL and DRIZZLE_DATABASE_URL are deliberately rejected by the guard.
 */
const summary = isolatedTestEnvironmentSummary();
const pool = createIsolatedTestPool();
const db = drizzle(pool);

try {
  await migrate(db, { migrationsFolder: "./drizzle/migrations" });
  console.log(`Isolated synthetic migrations applied: ${summary.host}/${summary.database}`);
} finally {
  await pool.end();
}
