import { createHash } from 'node:crypto';
import { readFileSync, appendFileSync } from 'node:fs';
import type { Connection } from 'mysql2/promise';

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const TABLE_ALLOWLIST = ['billingBindings','billingEntitlements','billingEvents','billingInvoices','privacyRestoreEpochs','privacyRestoreJobs','acquisitionEvents','quickActivateRequests','inspectionImportRuns','inspectionFindingDetails','inspectionEvidenceLinks','inspectionReportVersions','inspectionMonitoringRounds','inspectionMonitoringResults'] as const;
export const manifestPath = new URL('../drizzle/release-quick-activate/manifest.json', import.meta.url);
export function loadManifest() {
  const m = JSON.parse(readFileSync(manifestPath, 'utf8'));
  if (JSON.stringify(m.allowlist) !== JSON.stringify(TABLE_ALLOWLIST) || m.operations.length !== 14 || m.baseline.length !== 79) throw Error('MANIFEST_ALLOWLIST');
  const file = readFileSync(new URL('../drizzle/release-quick-activate/additive.sql', import.meta.url), 'utf8');
  if (sha256(file) !== m.sqlFileSha256) throw Error('MANIFEST_SQL_CHECKSUM');
  m.operations.forEach((o: any, i: number) => {
    if (o.table !== TABLE_ALLOWLIST[i] || sha256(o.sql) !== o.sha256 || !o.sql.startsWith('CREATE TABLE `'+o.table+'` (') || /;|\b(DROP|TRUNCATE|UPDATE|DELETE|INSERT|ALTER|RENAME|REPLACE)\s+(?:TABLE|INTO|FROM|`)/i.test(o.sql)) throw Error('MANIFEST_OPERATION');
  });
  return m;
}

/** Split SHOW CREATE bodies without damaging enum/decimal/index lists or quoted commas. */
export function splitBody(s: string) {
  let depth = 0, quote = '', start = 0; const out: string[] = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) { if (c === quote && s[i-1] !== '\\') { if (s[i+1] === quote) i++; else quote = ''; } continue; }
    if (c === "'" || c === '`' || c === '"') { quote = c; continue; }
    if (c === '(') depth++; if (c === ')') depth--;
    if (c === ',' && depth === 0) { out.push(s.slice(start, i).trim()); start = i+1; }
  }
  out.push(s.slice(start).trim()); return out;
}
function norm(s: string) {
  return s.trim().replace(/\s+/g,' ').replace(/\s*\(\s*/g,'(').replace(/\s*\)/g,')').replace(/\s*,\s*/g,',').replace(/\b(int|bigint|tinyint|smallint|mediumint)\(\d+\)/gi,'$1').replace(/\bboolean\b/gi,'tinyint').replace(/\bcurrent_timestamp(?:\(\))?/gi,'current_timestamp').replace(/\bnow\(\)/gi,'current_timestamp').replace(/DEFAULT\s*\(current_timestamp\)/gi,'DEFAULT current_timestamp').replace(/DEFAULT '(-?\d+)'/gi,'DEFAULT $1').replace(/DEFAULT (false|true)\b/gi, (_, x) => 'DEFAULT '+(x.toLowerCase()==='true'?'1':'0')).replace(/\b(NULL|NOT NULL|DEFAULT|AUTO_INCREMENT|CURRENT_TIMESTAMP|ON UPDATE|UNSIGNED)\b/gi, x=>x.toLowerCase());
}
export function shape(ddl: string) {
  ddl = ddl.replace(/\/\*[^]*?\*\//g,'');
  const start = ddl.indexOf('('), end = ddl.lastIndexOf(')');
  const entries = splitBody(ddl.slice(start+1,end));
  const columns: any[] = [], indexes: any[] = [], fks: any[] = [], checks: string[] = [];
  for (let entry of entries) {
    if (entry.startsWith('`')) {
      const [, name, rest] = entry.match(/^`([^`]+)`\s+([^]+)$/)!;
      let value = norm(rest.replace(/ COLLATE \w+/gi,''));
      const primary = /\bPRIMARY KEY\b/i.test(value); value = value.replace(/\s+PRIMARY KEY/i,'');
      if (/\bauto_increment\b/.test(value)) value=value.replace(/\s+auto_increment\b/,'')+' auto_increment';
      if (!/\bnot null\b/.test(value)) { value = value.replace(/(?<!default)\s+null\b/,''); if (!/\bdefault\b/.test(value)) value += ' default null'; }
      columns.push({ name, value, nullable: !/\bnot null\b/.test(value), collation: / COLLATE (\w+)/i.exec(rest)?.[1] ?? (/^(?:varchar|text|longtext|enum|char)/i.test(rest) ? /COLLATE=(\w+)/i.exec(ddl)?.[1] ?? 'utf8mb4_unicode_ci' : null) });
      if (primary) indexes.push({name:'PRIMARY',unique:true,cols:'`'+name+'`'});
    } else if (/FOREIGN KEY/i.test(entry)) {
      const match = entry.match(/(?:CONSTRAINT `([^`]+)`\s+)?FOREIGN KEY\s*\(([^)]+)\)\s+REFERENCES `([^`]+)`\s*\(([^)]+)\)([^]*)/i)!;
      fks.push({name:match[1]??'',cols:norm(match[2]),table:match[3],references:norm(match[4]),delete:/ON DELETE (CASCADE|SET NULL|RESTRICT|NO ACTION)/i.exec(match[5])?.[1]?.toUpperCase().replace('RESTRICT','NO ACTION')??'NO ACTION',update:/ON UPDATE (CASCADE|SET NULL|RESTRICT|NO ACTION)/i.exec(match[5])?.[1]?.toUpperCase().replace('RESTRICT','NO ACTION')??'NO ACTION'});
    } else if (/PRIMARY KEY/i.test(entry)) {
      indexes.push({name:'PRIMARY',unique:true,cols:norm(entry.slice(entry.indexOf('(')+1,entry.lastIndexOf(')')))});
    } else if (/^(?:UNIQUE KEY|KEY|CONSTRAINT .* UNIQUE)/i.test(entry)) {
      const match = entry.match(/(?:UNIQUE KEY|KEY|CONSTRAINT) `([^`]+)`(?: UNIQUE)?\s*\(([^]*)\)$/i)!;
      if (!match) throw Error('UNPARSED_INDEX '+entry);
      indexes.push({name:match[1],unique:/^(?:UNIQUE KEY|CONSTRAINT `[^`]+` UNIQUE)/i.test(entry),cols:norm(match[2])});
    } else if (/CHECK/i.test(entry)) checks.push(norm(entry));
    else throw Error('UNPARSED_DDL '+entry);
  }
  // MariaDB JSON is LONGTEXT + json_valid check, unlike MySQL/TiDB native JSON.
  for (const column of columns) {
    const inlineJSON=' CHECK(json_valid(`'+column.name+'`))';
    if (column.value.includes(inlineJSON)&&/^longtext\b/.test(column.value)) {
      column.value=column.value.replace(inlineJSON,'').replace(/^longtext CHARACTER SET utf8mb4/,'json'); column.collation=null;
    }
    const check = checks.find(c=>c.includes('json_valid(`'+column.name+'`)'));
    if (check && /^longtext\b/.test(column.value)) {
      column.value = column.value.replace(/^longtext/,'json'); column.collation = null; checks.splice(checks.indexOf(check),1);
    }
    if (/^json\b/.test(column.value)) column.collation = null;
  }
  return {columns,indexes:indexes.sort((a,b)=>a.name.localeCompare(b.name)),fks:fks.sort((a,b)=>a.name.localeCompare(b.name)),checks:checks.sort(),engine:/ENGINE=(\w+)/i.exec(ddl)?.[1]?.toUpperCase()??'INNODB',collation:/COLLATE=(\w+)/i.exec(ddl)?.[1]??'utf8mb4_unicode_ci'};
}
export function fingerprint(m = loadManifest()) { return sha256(JSON.stringify(m.baseline.map((t:any)=>({name:t.name,shape:shape(t.ddl)})).sort((a:any,b:any)=>a.name.localeCompare(b.name)))); }
export async function actualShape(c: Connection, table: string) {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(table)) throw Error('IDENTIFIER');
  const [rows]:any = await c.query('SHOW CREATE TABLE `'+table+'`'); return shape(rows[0]['Create Table']);
}
export async function preflight(c: Connection, namespace: string, m = loadManifest()) {
  const [identity]:any = await c.query('SELECT DATABASE() AS db, VERSION() AS version, @@port AS port');
  if (identity[0].db !== namespace || identity[0].port !== 3307 || !identity[0].version.includes('MariaDB')) throw Error('ENGINE_NAMESPACE_GUARD');
  const [rows]:any = await c.query('SHOW TABLES'); const names:string[] = rows.map((r:any)=>String(Object.values(r)[0]));
  const baseline:string[] = m.baseline.map((t:any)=>t.name);
  if (names.some(t=>!baseline.includes(t)&&!m.allowlist.includes(t)) || baseline.some(t=>!names.includes(t))) throw Error('SCHEMA_TABLE_ALLOWLIST');
  const diffs:string[]=[];
  for (const table of [...m.baseline,...m.operations.map((o:any)=>({name:o.table,ddl:o.sql}))]) {
    if (!names.includes(table.name)) continue;
    const expected=JSON.stringify(shape(table.ddl)), actual=JSON.stringify(await actualShape(c,table.name));
    if (actual!==expected) diffs.push(table.name);
  }
  if (diffs.length) throw Error('SCHEMA_SHAPE_MISMATCH '+diffs.join(','));
  const [history]:any = await c.query('SELECT id, hash, created_at FROM `__drizzle_migrations` ORDER BY id');
  if (JSON.stringify(history.map((r:any)=>({id:Number(r.id),hash:r.hash,created_at:Number(r.created_at)})))!==JSON.stringify(m.historicalMigrationRows)) throw Error('HISTORICAL_METADATA_MISMATCH');
  return {version:identity[0].version,namespace,fingerprint:fingerprint(m),existing:names.filter(t=>m.allowlist.includes(t)),pending:m.allowlist.filter((t:string)=>!names.includes(t))};
}
export async function applyManifest(c: Connection, namespace: string, options: {checkpointPath:string; approvedFingerprint:string; stopAfter?:number} ) {
  const m=loadManifest(); if (options.approvedFingerprint!==fingerprint(m)) throw Error('FINGERPRINT_APPROVAL_REQUIRED');
  const lockName='qa-release:'+namespace;
  const [locks]:any = await c.query('SELECT GET_LOCK(?,0) AS acquired',[lockName]);
  if (Number(locks[0].acquired)!==1) throw Error('MANIFEST_LOCK_BUSY');
  const log=(event:object)=>appendFileSync(options.checkpointPath,JSON.stringify({at:new Date().toISOString(),manifest:m.id,manifestSha256:sha256(JSON.stringify(m)),namespace,...event})+'\n',{mode:0o600});
  let applied=0;
  try {
    const before=await preflight(c,namespace,m); log({phase:'preflight',...before,transactionalDDL:false});
    for (const o of m.operations) {
      if (before.existing.includes(o.table)) { log({phase:'already_verified',operation:o.id,sqlSha256:o.sha256}); continue; }
      log({phase:'ddl_started',operation:o.id,sqlSha256:o.sha256});
      await c.query(o.sql);
      if (JSON.stringify(await actualShape(c,o.table))!==JSON.stringify(shape(o.sql))) throw Error('POST_DDL_SHAPE '+o.table);
      applied++; log({phase:'ddl_verified',operation:o.id,sqlSha256:o.sha256});
      if (options.stopAfter===applied) throw Error('INJECTED_STOP_AFTER_COMMITTED_DDL');
    }
    const after=await preflight(c,namespace,m);log({phase:'complete',applied,remaining:after.pending.length});return {applied,...after};
  } catch(e:any) {log({phase:'halted',code:e.code??e.message,applied,rollbackPerformed:false,resumeRequiresMetadataRevalidation:true});throw e;}
  finally { await c.query('SELECT RELEASE_LOCK(?)',[lockName]); }
}
