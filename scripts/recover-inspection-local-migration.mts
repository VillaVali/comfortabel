import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import mysql from "mysql2/promise";
import { assertLocalInspectionRuntime } from "../server/inspectionWorkflow";
const url = process.env.INSPECTION_TEST_DATABASE_URL;
if (!url) throw new Error("Explicit local test URL required");
process.env.DATABASE_URL = url; process.env.COMFORTABEL_INSPECTION_TEST_MODE = "synthetic"; process.env.NODE_ENV = "test"; assertLocalInspectionRuntime();
const c = await mysql.createConnection(url);
try {
  const journal = JSON.parse(await fs.readFile("drizzle/migrations/meta/_journal.json", "utf8"));
  const entry = journal.entries.find((e: any) => e.idx === 36); if (!entry?.tag.startsWith("0036_")) throw new Error("Expected local migration36");
  const sql = await fs.readFile(`drizzle/migrations/${entry.tag}.sql`, "utf8"), hash = createHash("sha256").update(sql).digest("hex");
  const [done] = await c.query<any[]>("SELECT * FROM __drizzle_migrations WHERE created_at=?", [entry.when]);
  if (done.length) { if (done[0].hash !== hash) throw new Error("Applied migration hash differs"); console.log("Migration already applied; no changes"); }
  else {
    const newTables = ["inspectionEvidenceLinks", "inspectionFindingDetails", "inspectionImportRuns", "inspectionMonitoringResults", "inspectionMonitoringRounds", "inspectionReportVersions"];
    for (const table of newTables) {
      const [existing] = await c.query<any[]>("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?", [table]);
      if (existing.length) { const [count] = await c.query<any[]>(`SELECT COUNT(*) n FROM \`${table}\``); if (Number(count[0].n) !== 0) throw new Error("Partial migration recovery only for empty new test tables"); }
    }
    for (const statement of sql.split("--> statement-breakpoint").map((s: string) => s.trim()).filter(Boolean)) {
      const create = /^CREATE TABLE `([^`]+)`/.exec(statement), constraint = /ALTER TABLE `([^`]+)` ADD CONSTRAINT `([^`]+)`/.exec(statement), index = /CREATE INDEX `([^`]+)` ON `([^`]+)`/.exec(statement);
      if (create) { if (!newTables.includes(create[1])) throw new Error("Unexpected table"); await c.query(statement.replace("CREATE TABLE", "CREATE TABLE IF NOT EXISTS")); }
      else if (constraint) { if (!newTables.includes(constraint[1]) || constraint[2].length > 64) throw new Error("Unsafe FK"); const [rows] = await c.query<any[]>("SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND CONSTRAINT_NAME=?", [constraint[1], constraint[2]]); if (!rows.length) await c.query(statement); }
      else if (index) { const [rows] = await c.query<any[]>("SELECT INDEX_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND INDEX_NAME=?", [index[2], index[1]]); if (!rows.length) await c.query(statement); }
      else throw new Error("Only reviewed CREATE/ADD FK/index allowed");
    }
    await c.query("INSERT INTO __drizzle_migrations(hash,created_at) VALUES (?,?)", [hash, entry.when]);
    console.log("Local migration36 completed; six empty tables, no existing rows changed; hash", hash);
  }
} finally { await c.end(); }
