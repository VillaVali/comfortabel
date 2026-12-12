import fs from "node:fs";
import crypto from "node:crypto";
import { assertIsolatedTestDatabaseUrl, createIsolatedTestPool } from "../server/test/isolatedDatabaseGuard";

const out = "/home/ubuntu/execution-003-20261210";
if (process.env.DATABASE_URL || process.env.DRIZZLE_DATABASE_URL) throw Error("INHERITED_DATABASE_FORBIDDEN");
const config = JSON.parse(fs.readFileSync("/home/ubuntu/release-final-20261210/private/runtime-env.json", "utf8"));
const guard = assertIsolatedTestDatabaseUrl(config.TEST_DATABASE_URL);
const url = new URL(guard.url);
if (url.port !== "3307" || guard.database !== "comfortabel_final_fa663924fbf9") throw Error("EXACT_LOCAL_DATABASE_REQUIRED");
const pool = createIsolatedTestPool(guard.url);
const statePath = out + "/private/preexisting-rows.json";
try {
  if (process.argv.includes("--verify")) {
    const before: Record<string,string[]> = JSON.parse(fs.readFileSync(statePath,"utf8"));
    const results=[];
    for (const [table, expected] of Object.entries(before)) {
      if (!/^[a-zA-Z0-9_]+$/.test(table)) throw Error("BAD_TABLE");
      const [rows] = await pool.query(`SELECT * FROM \`${table}\``);
      const current = new Set((rows as any[]).map(row => crypto.createHash("sha256").update(JSON.stringify(row)).digest("hex")));
      results.push({table, priorRows:expected.length, preserved:expected.every(hash=>current.has(hash))});
    }
    fs.writeFileSync(out+"/integration/preservation-after.json",JSON.stringify({allPreserved:results.every(r=>r.preserved),tables:results},null,2)+"\n");
    console.log("Existing synthetic dossier rows preserved="+results.every(r=>r.preserved));
    if (!results.every(r=>r.preserved)) process.exitCode=1;
  } else {
    const [tables] = await pool.query("SHOW TABLES");
    const before:Record<string,string[]>={};
    for(const row of tables as any[]) {
      const table=String(Object.values(row)[0]);if(!/^[a-zA-Z0-9_]+$/.test(table))throw Error("BAD_TABLE");
      const [rows] = await pool.query(`SELECT * FROM \`${table}\``);
      before[table]=(rows as any[]).map(row=>crypto.createHash("sha256").update(JSON.stringify(row)).digest("hex"));
    }
    fs.writeFileSync(statePath,JSON.stringify(before),{mode:0o600});
    fs.writeFileSync(out+"/integration/preservation-before.json",JSON.stringify({guard:"exact127.0.0.1:3307 synthetic database",tables:Object.entries(before).map(([table,rows])=>({table,rows:rows.length}))},null,2)+"\n");
    console.log("Registered existing synthetic rows in "+Object.keys(before).length+" tables; values not exported");
  }
} finally { await pool.end(); }
