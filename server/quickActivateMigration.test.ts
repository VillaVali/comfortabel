import {describe,it,expect} from 'vitest';
import {writeFileSync} from 'node:fs';
import {drizzle} from 'drizzle-orm/mysql2';
import {getTableConfig} from 'drizzle-orm/mysql-core';
import {isTable} from 'drizzle-orm';
import * as schema from '../drizzle/schema';
import {TABLE_ALLOWLIST,loadManifest,shape,fingerprint,preflight,applyManifest,sha256} from '../scripts/quick-activate-migrate-core.mts';
import {assertReleaseNamespace,assertRetainedProcess,negativeBeforeConnect,connectOwned} from '../scripts/quick-activate-migrate.mts';

const m=loadManifest();
const tables=Object.values(schema).filter(isTable);
describe('Quick Activate controlled additive manifest',()=>{
 it('pins 14 table allowlist, source commit, 79 metadata tables and 2 original history rows',()=>{
  expect(m.sourceCommit).toBe('f9c16cebf0658ea9c9a09c8b2cb2d88307f0f722');expect(m.allowlist).toEqual(TABLE_ALLOWLIST);expect(m.baseline).toHaveLength(79);expect(m.historicalMigrationRows).toHaveLength(2);expect(new Set(m.operations.map((o:any)=>o.table)).size).toBe(14);
 });
 it('contains only explicit single CREATE TABLE operations and strips live counters',()=>{
  for(const o of m.operations){expect(o.sql).toMatch(/^CREATE TABLE `/);expect(o.sql).not.toMatch(/;|\b(?:DROP|TRUNCATE|UPDATE|DELETE|INSERT|ALTER|RENAME|REPLACE)\s+(?:TABLE|INTO|FROM|`)/i);expect(sha256(o.sql)).toBe(o.sha256)}
  expect(JSON.stringify(m.baseline)).not.toMatch(/AUTO_INCREMENT=\d+/);
 });
 it('preserves exactly eight nullable privacy columns plus nine pilot budget columns',()=>{
  const q=shape(m.operations.find((o:any)=>o.table==='quickActivateRequests').sql);
  for(const name of m.retentionNullableColumns)expect(q.columns.find((c:any)=>c.name===name)?.nullable,name).toBe(true);
  for(const name of Object.keys(m.pilotColumns))expect(q.columns.some((c:any)=>c.name===name),name).toBe(true);
  for(const name of ['privacyVersion','termsVersion','termsAcceptedAt'])expect(q.columns.find((c:any)=>c.name===name)?.nullable,name).toBe(false);
  expect(q.indexes.find((i:any)=>i.name==='quickActivateRequests_requestKey_uq')?.unique).toBe(true);
  expect(q.indexes.find((i:any)=>i.name==='quickActivateRequests_tokenHash_uq')?.unique).toBe(true);
 });
 it('matches Drizzle runtime column names/types/nullability for all 14 new tables',()=>{
  for(const o of m.operations){const table=tables.find(t=>getTableConfig(t as any).name===o.table)!;expect(table,o.table).toBeDefined();const config=getTableConfig(table as any);const contract=shape(o.sql);
   expect(config.columns.map(c=>c.name).sort(),o.table).toEqual(contract.columns.map((c:any)=>c.name).sort());
   for(const column of config.columns){const actual=contract.columns.find((c:any)=>c.name===column.name);expect(actual.nullable,o.table+'.'+column.name).toBe(!column.notNull);expect(actual.value.split(' ')[0].replace(/^boolean$/,'tinyint'),o.table+'.'+column.name).toBe(column.getSQLType().replace(/^boolean$/,'tinyint').replace(/\s+/g,''));}
  }
 });
 it('rejects six invalid DSN/env cases before any connection',()=>{expect(negativeBeforeConnect()).toEqual({status:'PASS',rejectedCases:6,connectionsAttempted:0})});
 it('rejects exact namespace mismatches and URL options, not just a broad synthetic prefix',()=>{
  const env={NODE_ENV:'test',TEST_ISOLATED:'true'};const ns='comfortabel_release3_123456abcdef';
  expect(()=>assertReleaseNamespace('mysql://u:p@127.0.0.1:3307/'+ns,ns,env)).not.toThrow();
  for(const url of ['mysql://u:p@127.0.0.1:3307/comfortabel_release3_654321abcdef','mysql://u:p@127.0.0.1:3307/'+ns+'?multipleStatements=true','mysql://u:p@localhost:3307/'+ns])expect(()=>assertReleaseNamespace(url,ns,env)).toThrow();
  expect(()=>assertReleaseNamespace('mysql://u:p@127.0.0.1:3307/'+ns,'comfortabel_quick_fe5328e661',env)).toThrow();
 });
 it('normalizes integer display width only, retaining UNSIGNED, nullability and index uniqueness',()=>{
  const base='CREATE TABLE `probe` (`id` int(11) unsigned NOT NULL, `key` varchar(64) DEFAULT NULL, UNIQUE KEY `probe_key` (`key`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
  expect(shape(base)).toEqual(shape(base.replace('int(11)','int')));
  for(const replacement of [base.replace('unsigned ',''),base.replace('NOT NULL','NULL'),base.replace('varchar(64)','varchar(32)'),base.replace('UNIQUE KEY','KEY'),base.replace('ENGINE=InnoDB','ENGINE=MyISAM'),base.replace('utf8mb4_unicode_ci','utf8mb4_bin')])expect(shape(replacement)).not.toEqual(shape(base));
 });
 it('fails closed on unknown/absent tables and column/index/engine/schema/history drift without issuing DDL',async()=>{
  const namespace='comfortabel_release3_123456abcdef';
  async function rejection(kind:string){const calls:string[]=[];const c={query:async(sql:string)=>{calls.push(sql);
   if(sql.startsWith('SELECT DATABASE'))return [[{db:namespace,version:kind==='provider'?'TiDB-v8':'10.11-MariaDB',port:3307}]];
   if(sql==='SHOW TABLES')return [[...m.baseline.filter((t:any)=>!(kind==='missing'&&t.name==='users')).map((t:any)=>({name:t.name})),...(kind==='unknown'?[{name:'unknownCustomerTable'}]:[])]];
   if(sql.startsWith('SHOW CREATE')){const table=sql.match(/`([^`]+)`/)![1];let ddl=m.baseline.find((t:any)=>t.name===table).ddl;if(table==='users'){if(kind==='column')ddl=ddl.replace('varchar(320)','varchar(30)');if(kind==='index')ddl=ddl.replace('UNIQUE KEY `users_email_unique`','KEY `users_email_unique`');if(kind==='engine')ddl=ddl.replace('ENGINE=InnoDB','ENGINE=MyISAM');if(kind==='collation')ddl=ddl.replaceAll('utf8mb4_unicode_ci','utf8mb4_bin')}return [[{'Create Table':ddl}]]}
   if(sql.startsWith('SELECT id, hash'))return [[...m.historicalMigrationRows,...(kind==='history'?[{id:3,hash:'invented',created_at:1}]:[])]];
   throw Error('UNEXPECTED_SQL '+sql);
  }};
  await expect(preflight(c as any,namespace)).rejects.toThrow();expect(calls.some(s=>/^(CREATE|ALTER|DROP|INSERT|UPDATE|DELETE)/i.test(s)),kind).toBe(false);}
  for(const kind of ['provider','missing','unknown','column','index','engine','collation','history'])await rejection(kind);
 });
 it('rejects an unapproved fingerprint before lock/connection query',async()=>{
  let calls=0;const c={query:async()=>{calls++;throw Error('MUST_NOT_QUERY')}};
  await expect(applyManifest(c as any,'comfortabel_release3_123456abcdef',{checkpointPath:'/not-used',approvedFingerprint:'wrong'})).rejects.toThrow('FINGERPRINT_APPROVAL_REQUIRED');expect(calls).toBe(0);expect(fingerprint()).toMatch(/^[a-f0-9]{64}$/);
 });
});

const isolated=process.env.TEST_ISOLATED==='true'&&!!process.env.RELEASE_NAMESPACE;
describe.runIf(isolated)('Quick Activate actual retained-MariaDB schema queries',()=>{
 it('validates retained process and full metadata preflight',async()=>{expect(assertRetainedProcess().pid).toBe(295512);const c=await connectOwned();try{const p=await preflight(c,process.env.RELEASE_NAMESPACE!);expect(p.existing).toHaveLength(14);expect(p.pending).toHaveLength(0)}finally{await c.end()}});
 it('executes Drizzle-generated SELECT for every runtime table and documents baseline differences',async()=>{
  const c=await connectOwned();const db=drizzle(c);const results:any[]=[];
  try{for(const table of tables){const name=getTableConfig(table as any).name;try{const rows=await db.select().from(table as any).limit(1);results.push({table:name,status:'PASS',rows:rows.length})}catch(e:any){results.push({table:name,status:'FAIL',code:e.cause?.code??e.code,detail:e.cause?.sqlMessage??e.message})}}
   const newFailures=results.filter(r=>TABLE_ALLOWLIST.includes(r.table)&&r.status!=='PASS');
   const baselineFailures=results.filter(r=>!TABLE_ALLOWLIST.includes(r.table)&&r.status!=='PASS');
   if(process.env.RELEASE_EVIDENCE_ROOT)writeFileSync(process.env.RELEASE_EVIDENCE_ROOT+'/release3-drizzle-queries.json',JSON.stringify({namespace:process.env.RELEASE_NAMESPACE,runtimeTables:results.length,newFailures,baselineFailures,results},null,2)+'\n');
   expect(newFailures).toEqual([]);expect(baselineFailures,'Baseline compatibility differences need explicit report, not blind db push').toEqual([]);
  }finally{await c.end()}
 });
 it('runs real product privacy scrub, retains legal/account bindings and leaves the other account unchanged',async()=>{
  const {eraseQuickActivatePrivateForSubject,verifyQuickActivatePrivateAbsentForSubject}=await import('./quickActivateRetention');
  const c=await connectOwned();const db=drizzle(c);
  try{await c.beginTransaction();
   const insert='INSERT INTO quickActivateRequests (requestKey,payloadHash,tokenHash,email,firstName,lastName,addressJson,normalizedAddressKey,privacyVersion,termsVersion,termsAcceptedAt,mode,status,expiresAt,confirmedAt,userId,propertyId,createdAt) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)';
   for(const id of [1,2])await c.query(insert,['migration-private-'+id,'synthetic-payload-'+id,'synthetic-token-'+id,'migration-private-'+id+'@example.invalid','Synthetic','Resident','{"synthetic":true}','synthetic-address-'+id,'synthetic-privacy','synthetic-terms','2026-01-02 03:04:05','self_service','confirmed','2026-01-03 03:04:05','2026-01-02 03:04:05',id,id,'2026-01-02 03:04:05']);
   const [otherBefore]:any=await c.query('SELECT * FROM quickActivateRequests WHERE userId=2');
   const result=await eraseQuickActivatePrivateForSubject(db,1,{execution:'synthetic',now:new Date('2026-12-12T12:00:00Z')});expect(result.requests).toBe(1);expect(await verifyQuickActivatePrivateAbsentForSubject(db,1)).toBe(true);
   const [own]:any=await c.query('SELECT email,addressJson,payloadHash,tokenHash,userId,propertyId,privacyVersion,termsVersion,termsAcceptedAt,status FROM quickActivateRequests WHERE userId=1');
   expect(own[0]).toMatchObject({email:null,addressJson:null,payloadHash:null,tokenHash:null,userId:1,propertyId:1,privacyVersion:'synthetic-privacy',termsVersion:'synthetic-terms',status:'confirmed'});
   const [otherAfter]:any=await c.query('SELECT * FROM quickActivateRequests WHERE userId=2');expect(otherAfter).toEqual(otherBefore);
   expect((await eraseQuickActivatePrivateForSubject(db,1,{execution:'synthetic',now:new Date('2026-12-12T12:00:00Z')})).requests).toBe(0);
  }finally{await c.rollback();await c.end()}
 });
 it('proves nullable tombstones, pilot defaults and unique/FK constraints with rolled-back synthetic request inserts',async()=>{
  const c=await connectOwned();try{await c.beginTransaction();const sql='INSERT INTO quickActivateRequests (privacyVersion,termsVersion,termsAcceptedAt,mode,expiresAt,userId,propertyId,requestKey,tokenHash) VALUES (?,?,?, ?,?,?,?, ?,?)';
   const args=['synthetic-privacy','synthetic-terms','2026-01-02 03:04:05','self_service','2027-01-02 03:04:05',1,1,'migration-contract-probe','synthetic-unusable-hash'];
   await c.query(sql,args);await expect(c.query(sql,args)).rejects.toMatchObject({code:'ER_DUP_ENTRY'});
   const [rows]:any=await c.query('SELECT email,addressJson,pilotLedger,pilotActivationCount,pilotResetCount FROM quickActivateRequests WHERE requestKey=?',['migration-contract-probe']);expect(rows[0]).toEqual({email:null,addressJson:null,pilotLedger:0,pilotActivationCount:0,pilotResetCount:0});
   await expect(c.query(sql,[...args.slice(0,5),999999,1,'migration-invalid-fk','synthetic-invalid-fk-hash'])).rejects.toMatchObject({code:'ER_NO_REFERENCED_ROW_2'});
  }finally{await c.rollback();await c.end()}
 });
});
