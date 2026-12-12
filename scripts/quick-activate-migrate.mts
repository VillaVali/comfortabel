import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import mysql from 'mysql2/promise';
import { pathToFileURL } from 'node:url';
import { applyManifest, fingerprint, preflight } from './quick-activate-migrate-core.mts';
export const RETAINED_PID=295512;
export const RETAINED_SOCKET='/home/ubuntu/release-final-20261210/private/mysql.sock';
export function assertReleaseNamespace(url:string|undefined,expected:string|undefined, env=process.env) {
  if (env.NODE_ENV!=='test'||env.TEST_ISOLATED!=='true'||env.DATABASE_URL||env.DRIZZLE_DATABASE_URL) throw Error('RELEASE_ISOLATION_ENV');
  if (!expected||!/^comfortabel_release3_[a-f0-9]{12}$/.test(expected)) throw Error('RELEASE_EXACT_NAMESPACE');
  if (!url) throw Error('RELEASE_EXPLICIT_DSN');
  const u=new URL(url);
  if (u.protocol!=='mysql:'||u.hostname!=='127.0.0.1'||u.port!=='3307'||decodeURIComponent(u.pathname.slice(1))!==expected||u.search||u.hash) throw Error('RELEASE_DSN_GUARD');
  return {namespace:expected,url};
}
export function assertRetainedProcess() {
  const cmd=readFileSync('/proc/'+RETAINED_PID+'/cmdline','utf8').replace(/\0/g,' ');
  if (!cmd.startsWith('/usr/sbin/mariadbd ')||!cmd.includes('--datadir=/home/ubuntu/release-final-20261210/private')) throw Error('RETAINED_PROCESS_GUARD');
  const tcp=execFileSync('ss',['-ltnp','( sport = :3307 )'],{encoding:'utf8'});
  if (!tcp.includes('127.0.0.1:3307')||!tcp.includes('pid='+RETAINED_PID+',')||tcp.includes('0.0.0.0:3307')) throw Error('RETAINED_LISTENER_GUARD');
  const sockets=execFileSync('ss',['-lxnp'],{encoding:'utf8'});
  if (!sockets.split('\n').some(s=>s.includes(RETAINED_SOCKET)&&s.includes('pid='+RETAINED_PID+','))) throw Error('RETAINED_SOCKET_GUARD');
  return {pid:RETAINED_PID,host:'127.0.0.1',port:3307,datadir:'/home/ubuntu/release-final-20261210/private',namespaceGuard:'exact-owned-release3'};
}
export function negativeBeforeConnect() {
  const env={NODE_ENV:'test',TEST_ISOLATED:'true'};
  const ns='comfortabel_release3_123456abcdef';
  const invalid=['mysql://x:y@production.tidbcloud.com:3307/'+ns,'mysql://x:y@127.0.0.1:3307/comfortabel_exec003_830923d0','mysql://x:y@127.0.0.1:3307/comfortabel_quick_fe5328e661','mysql://x:y@127.0.0.1:3307/a8mtKNzoQHQb2xC9nTShme','mysql://x:y@127.0.0.1:3306/'+ns];
  for (const u of invalid) { let refused=false;try{assertReleaseNamespace(u,ns,env)}catch{refused=true}if(!refused)throw Error('NEG01_FAILED'); }
  let refused=false;try{assertReleaseNamespace('mysql://x:y@127.0.0.1:3307/'+ns,ns,{...env,DATABASE_URL:'forbidden'})}catch{refused=true}if(!refused)throw Error('NEG01_ENV_FAILED');
  return {status:'PASS',rejectedCases:invalid.length+1,connectionsAttempted:0};
}
export async function connectOwned() {
  const config=assertReleaseNamespace(process.env.TEST_DATABASE_URL,process.env.RELEASE_NAMESPACE);
  negativeBeforeConnect();assertRetainedProcess();
  const c=await mysql.createConnection({uri:config.url,timezone:'Z',dateStrings:true});
  const [rows]:any=await c.query('SELECT DATABASE() AS db, @@port AS port');
  if(rows[0].db!==config.namespace||Number(rows[0].port)!==3307){await c.end();throw Error('CONNECTED_NAMESPACE_GUARD')}
  return c;
}
if (process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const action=process.argv[2];
  const c=await connectOwned();
  try {
    if(action==='preflight')console.log(JSON.stringify(await preflight(c,process.env.RELEASE_NAMESPACE!)));
    else if(action==='apply')console.log(JSON.stringify(await applyManifest(c,process.env.RELEASE_NAMESPACE!,{checkpointPath:process.env.RELEASE_CHECKPOINT_PATH!,approvedFingerprint:process.env.RELEASE_APPROVED_FINGERPRINT!})));
    else throw Error('EXPECTED_ACTION_PREFLIGHT_OR_APPLY');
  } finally {await c.end()}
}
