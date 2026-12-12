import mysql from "mysql2/promise";

const LOOPBACK_HOST = "127.0.0.1";
const FORBIDDEN_HOST_FRAGMENT = "tidbcloud.com";
const FORBIDDEN_PROJECT_DATABASE = "a8mtKNzoQHQb2xC9nTShme";

export type IsolatedDatabaseConfig = {
  url: string;
  database: string;
  host: typeof LOOPBACK_HOST;
};

export class IsolatedDatabaseGuardError extends Error {
  readonly code = "ISOLATED_TEST_DATABASE_REQUIRED" as const;

  constructor(message: string) {
    super(message);
    this.name = "IsolatedDatabaseGuardError";
  }
}

function fail(message: string): never {
  throw new IsolatedDatabaseGuardError(message);
}

/**
 * Validate a test DSN before importing or calling any database connection path.
 * This deliberately accepts only 127.0.0.1 and never consults DATABASE_URL or
 * DRIZZLE_DATABASE_URL. The production project database is rejected by both
 * hostname and database-name checks.
 */
export function assertIsolatedTestDatabaseUrl(url: string | undefined): IsolatedDatabaseConfig {
  if (process.env.NODE_ENV !== "test") {
    fail("Isolated test database requires NODE_ENV=test.");
  }
  if (process.env.TEST_ISOLATED !== "true") {
    fail("Isolated test database requires TEST_ISOLATED=true.");
  }
  if (process.env.DATABASE_URL || process.env.DRIZZLE_DATABASE_URL) {
    fail("Isolated tests must not inherit DATABASE_URL or DRIZZLE_DATABASE_URL.");
  }
  if (!url || !url.trim()) {
    fail("Explicit TEST_DATABASE_URL is required; no database fallback is allowed.");
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    fail("TEST_DATABASE_URL is not a valid MySQL URL.");
  }

  if (parsed.protocol !== "mysql:") {
    fail("Only the mysql: protocol is allowed for the disposable test database.");
  }
  if (parsed.hostname !== LOOPBACK_HOST) {
    fail("The isolated test database host must be exactly 127.0.0.1.");
  }
  if (parsed.hostname.toLowerCase().includes(FORBIDDEN_HOST_FRAGMENT)) {
    fail("TiDB Cloud hosts are forbidden in isolated tests.");
  }
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (!database) fail("The isolated test database name is required.");
  if (database === FORBIDDEN_PROJECT_DATABASE || database.includes(FORBIDDEN_PROJECT_DATABASE)) {
    fail("The production project database name is forbidden in isolated tests.");
  }
  if (!/^comfortabel_[a-z0-9_]+$/.test(database)) {
    fail("The isolated test database name must use the comfortabel_ synthetic namespace.");
  }

  return { url, database, host: LOOPBACK_HOST };
}

/**
 * The only connection factory permitted for an actual isolated MySQL test.
 * Guard execution is intentionally before createPool, so rejected production
 * DSNs cannot trigger even a connection attempt.
 */
export function createIsolatedTestPool(url = process.env.TEST_DATABASE_URL) {
  const config = assertIsolatedTestDatabaseUrl(url);
  return mysql.createPool({ uri: config.url, connectionLimit: 4, timezone: "Z" });
}

export function isolatedTestEnvironmentSummary(url = process.env.TEST_DATABASE_URL) {
  const config = assertIsolatedTestDatabaseUrl(url);
  return { databaseType: "mysql-loopback", host: config.host, database: config.database } as const;
}
