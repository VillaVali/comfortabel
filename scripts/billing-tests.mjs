import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
const privateEnv = JSON.parse(readFileSync("/home/ubuntu/execution-003-20261210/private/test-env.json", "utf8"));
const env = { PATH: process.env.PATH, HOME: "/home/ubuntu", NODE_ENV: "test", TEST_ISOLATED: "true", TEST_DATABASE_URL: privateEnv.TEST_DATABASE_URL, BILLING_DB_TEST: "true" };
const ddl = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
import {readFileSync} from 'node:fs';
import {assertIsolatedTestDatabaseUrl,createIsolatedTestPool} from './server/test/isolatedDatabaseGuard.ts';
const c=assertIsolatedTestDatabaseUrl(process.env.TEST_DATABASE_URL);
if(new URL(c.url).port!=='3307'||!/^comfortabel_exec003_/.test(c.database))throw Error('WRONG_TEST_TARGET');
const pool=createIsolatedTestPool(c.url);
try { for(const statement of readFileSync('drizzle/0050_execution003_billing.sql','utf8').split(';').map(s=>s.trim()).filter(Boolean)) await pool.query(statement); console.log('Guarded additive billing DDL applied, no backfill.'); } finally {await pool.end();}
`], { env, stdio: "inherit", timeout: 30000 });
if (ddl.status !== 0) process.exit(ddl.status ?? 1);
const result = spawnSync(process.execPath, ["node_modules/vitest/vitest.mjs", "run", "--config", "vitest.config.ts", "server/billingDatabase.test.ts", "--reporter=default", "--reporter=json", "--outputFile=/home/ubuntu/execution-003-20261210/billing/db-result.json"], { env, stdio: "inherit", timeout: 90000 });
process.exit(result.status ?? 1);
