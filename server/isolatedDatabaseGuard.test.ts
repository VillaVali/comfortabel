import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createPool } = vi.hoisted(() => ({ createPool: vi.fn(() => ({ end: vi.fn() })) }));
vi.mock("mysql2/promise", () => ({ default: { createPool } }));

import {
  assertIsolatedTestDatabaseUrl,
  createIsolatedTestPool,
  isolatedTestEnvironmentSummary,
  IsolatedDatabaseGuardError,
} from "./test/isolatedDatabaseGuard";

const TEST_DSN = "mysql://synthetic@127.0.0.1:3307/comfortabel_phase_b_20261124";

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("TEST_ISOLATED", "true");
  delete process.env.DATABASE_URL;
  delete process.env.DRIZZLE_DATABASE_URL;
  createPool.mockClear();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("isolated test database guard", () => {
  it("accepts only the explicit loopback synthetic namespace", () => {
    expect(assertIsolatedTestDatabaseUrl(TEST_DSN)).toEqual({
      url: TEST_DSN,
      database: "comfortabel_phase_b_20261124",
      host: "127.0.0.1",
    });
    expect(isolatedTestEnvironmentSummary(TEST_DSN)).toEqual({
      databaseType: "mysql-loopback",
      host: "127.0.0.1",
      database: "comfortabel_phase_b_20261124",
    });
  });

  it("requires test mode and TEST_ISOLATED", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(() => assertIsolatedTestDatabaseUrl(TEST_DSN)).toThrow(IsolatedDatabaseGuardError);
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("TEST_ISOLATED", "false");
    expect(() => assertIsolatedTestDatabaseUrl(TEST_DSN)).toThrow(/TEST_ISOLATED=true/);
  });

  it("rejects missing DSN and never falls back to runtime database variables", () => {
    vi.stubEnv("DATABASE_URL", TEST_DSN);
    expect(() => assertIsolatedTestDatabaseUrl(undefined)).toThrow(/must not inherit/);
    delete process.env.DATABASE_URL;
    expect(() => createIsolatedTestPool()).toThrow(/Explicit TEST_DATABASE_URL/);
    expect(createPool).not.toHaveBeenCalled();
  });

  it("rejects any inherited DATABASE_URL or DRIZZLE_DATABASE_URL before parsing", () => {
    vi.stubEnv("DATABASE_URL", "mysql://127.0.0.1:3307/comfortabel_phase_b_20261124");
    expect(() => assertIsolatedTestDatabaseUrl(TEST_DSN)).toThrow(/must not inherit/);
    delete process.env.DATABASE_URL;
    vi.stubEnv("DRIZZLE_DATABASE_URL", TEST_DSN);
    expect(() => assertIsolatedTestDatabaseUrl(TEST_DSN)).toThrow(/must not inherit/);
    expect(createPool).not.toHaveBeenCalled();
  });

  it("NEG-01 blocks the production TiDB host before any connection attempt", () => {
    const productionDsn = "mysql://synthetic@gateway06.us-east-1.prod.aws.tidbcloud.com:4000/a8mtKNzoQHQb2xC9nTShme";
    expect(() => createIsolatedTestPool(productionDsn)).toThrow(/127\.0\.0\.1|TiDB Cloud/);
    expect(createPool).not.toHaveBeenCalled();
  });

  it("rejects loopback URLs that target the production project database name", () => {
    const productionDatabaseDsn = "mysql://synthetic@127.0.0.1:3307/a8mtKNzoQHQb2xC9nTShme";
    expect(() => createIsolatedTestPool(productionDatabaseDsn)).toThrow(/production project database/);
    expect(createPool).not.toHaveBeenCalled();
  });

  it("rejects cloud hosts, non-mysql protocols and non-synthetic database names", () => {
    expect(() => assertIsolatedTestDatabaseUrl("mysql://x@example.invalid/comfortabel_phase_b_20261124")).toThrow(/127\.0\.0\.1/);
    expect(() => assertIsolatedTestDatabaseUrl("postgres://x@127.0.0.1/comfortabel_phase_b_20261124")).toThrow(/mysql/);
    expect(() => assertIsolatedTestDatabaseUrl("mysql://x@127.0.0.1/production")).toThrow(/synthetic namespace/);
  });

  it("creates a pool only after the guard accepts the explicit test DSN", () => {
    createIsolatedTestPool(TEST_DSN);
    expect(createPool).toHaveBeenCalledWith({
      uri: TEST_DSN,
      connectionLimit: 4,
      timezone: "Z",
    });
  });
});
