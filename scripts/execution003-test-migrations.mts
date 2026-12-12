import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { assertIsolatedTestDatabaseUrl, createIsolatedTestPool } from "../server/test/isolatedDatabaseGuard";

const out="/home/ubuntu/execution-003-20261210";
if(process.env.DATABASE_URL||process.env.DRIZZLE_DATABASE_URL)throw Error("INHERITED_DATABASE_FORBIDDEN");
const config=JSON.parse(fs.readFileSync(out+"/private/test-env.json","utf8"));
const receipt=JSON.parse(fs.readFileSync(out+"/integration/database.json","utf8"));
const guard=assertIsolatedTestDatabaseUrl(config.TEST_DATABASE_URL);const u=new URL(guard.url);
if(u.port!=="3307"||guard.database!==receipt.database)throw Error("EXACT_NEW_TEST_DATABASE_REQUIRED");
const pool=createIsolatedTestPool(guard.url);const evidence=[];
try {
 for(const name of ["0050_execution003_billing.sql","0051_execution003_privacy_restore.sql"]){
  const file=path.resolve(import.meta.dirname,"../drizzle",name);const sql=fs.readFileSync(file,"utf8");
  const statements=sql.replace(/--[^\n]*\n/g,"\n").split(";").map(s=>s.trim()).filter(Boolean);
  for(const s of statements){
   if(!/^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?(billing|privacyRestore)[A-Za-z0-9_]*`?\s*\(/i.test(s))throw Error("ONLY_NEW_ADDITIVE_TABLES_ALLOWED");
   await pool.query(s);
  }
  evidence.push({file:name,sha256:crypto.createHash("sha256").update(sql).digest("hex"),statements:statements.length,status:"PASS"});
 }
 const [tables]=await pool.query("SHOW TABLES");
 fs.writeFileSync(out+"/integration/migrations.json",JSON.stringify({guard:"PASS before connection",database:guard.database,migrations:evidence,tableCount:(tables as any[]).length,productionApplied:false,priorDatabaseChanged:false},null,2)+"\n");
 console.log("Applied additive migrations to own empty test database; tableCount="+(tables as any[]).length);
}finally{await pool.end();}
