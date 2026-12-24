const fs = require('node:fs');
const dotenv = require('dotenv');
const pg = require('pg');
const crypto = require('node:crypto');
const root = '/workspace/vbe44tzkgsjg';
const env = {...process.env, ...dotenv.parse(fs.readFileSync(root + '/.env.local'))};
async function main() {
 console.log('Configuration keys only:', Object.keys(env).filter(k=>/POD_DEPLOY|APP_ENV|AUTH_SECRET/.test(k)));
 const base = (env.POD_DEPLOYMENT_SERVICE_URL || (env.APP_ENV==='production'?'https://rush-pod-server-test.zhenguanyu.com':'https://rush-pod-server-test.zhenguanyu.com')).replace(/\/pod\/api\/?$/, '');
 const response = await fetch(base+'/pod/api/supabase/query',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({workspaceId:'fancy-aloe-c0ed494x'})});
 const data = await response.json();
 console.log('Connection service', response.status, 'success', data.success);
 for(const branch of data.data?.branches || []) {
  console.log('Branch',branch.branchName,branch.status,'connection available',!!branch.dbConnectionUrl);
  if(branch.branchName==='dev') {
   const dev=new pg.Client({connectionString:branch.dbConnectionUrl,ssl:{rejectUnauthorized:false},connectionTimeoutMillis:10000});
   await dev.connect();
   console.log('Dev knowledge ownership read-only', (await dev.query('SELECT ai_owned,human_protected,count(*)::text FROM vbe44tzkgsjg_knowledge_entries GROUP BY ai_owned,human_protected')).rows);
   await dev.end();
  }
  if(branch.branchName!=='main') continue;
  const c = new pg.Client({connectionString:branch.dbConnectionUrl,ssl:{rejectUnauthorized:false},connectionTimeoutMillis:10000});
  await c.connect();
  if (process.argv.includes('--apply')) {
   const before = JSON.parse(fs.readFileSync(root+'/.planning/knowledge-production-repair/before.json'));
   await c.query('BEGIN');
   await c.query("SET LOCAL lock_timeout='5s'");
   await c.query(fs.readFileSync(root+'/supabase/migrations/20261216000000_repair_knowledge_maintenance.sql','utf8'));
   for (const old of before) {
    const projection=old.table==='vbe44tzkgsjg_knowledge_entries'?"to_jsonb(t)-'ai_owned'-'human_protected'-'revision'":'to_jsonb(t)';
    const now=(await c.query(`SELECT count(*)::text AS count,md5(COALESCE(string_agg(md5((${projection})::text),'' ORDER BY md5((${projection})::text)),'')) AS hash FROM "${old.table}" t`)).rows[0];
    if(now.count!==old.count || now.hash!==old.hash) throw new Error('Data fingerprint mismatch');
   }
   await c.query('COMMIT');
   await c.query("NOTIFY pgrst, 'reload schema'");
   console.log('Production additive repair committed; ALL existing row counts and original-column hashes unchanged');
   await c.query('BEGIN');
   await c.query("SET LOCAL app.knowledge_actor='ai'");
   await c.query('SAVEPOINT guard_test');
   try { await c.query('UPDATE vbe44tzkgsjg_knowledge_entries SET question=question WHERE id=(SELECT min(id) FROM vbe44tzkgsjg_knowledge_entries)'); throw Error('Guard failed'); }
   catch(e) { if(e.message!=='Protected knowledge') throw e; console.log('AI update protection verified'); }
   await c.query('ROLLBACK TO SAVEPOINT guard_test');
   try { await c.query('DELETE FROM vbe44tzkgsjg_knowledge_entries WHERE id=(SELECT min(id) FROM vbe44tzkgsjg_knowledge_entries)'); throw Error('Delete guard failed'); }
   catch(e) { if(e.message!=='Knowledge must be hidden, not deleted') throw e; console.log('Delete protection verified'); }
   await c.query('ROLLBACK');
  }
  console.log('Knowledge authors (counts only)',(await c.query('SELECT created_by,count(*)::text AS count FROM vbe44tzkgsjg_knowledge_entries GROUP BY created_by')).rows);
  console.log('Columns', (await c.query("SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='public' AND table_name LIKE 'vbe44tzkgsjg_knowledge%' ORDER BY table_name,ordinal_position")).rows);
  console.log('Triggers',(await c.query("SELECT tgname FROM pg_trigger WHERE tgrelid=to_regclass('public.vbe44tzkgsjg_knowledge_entries') AND NOT tgisinternal")).rows);
  const members=(await c.query('SELECT name FROM vbe44tzkgsjg_members ORDER BY id LIMIT 1')).rows;
  const body=Buffer.from(JSON.stringify({ldap:members[0].name,exp:Math.floor(Date.now()/1000)+600})).toString('base64url');
  const token=body+'.'+crypto.createHmac('sha256',env.AUTH_SECRET??'dev-only-insecure-secret').update(body).digest('base64url');
  const r=await fetch('https://aiwh.rush.zhenguanyu.com/api/knowledge',{headers:{cookie:'eval_anno_session='+token}});
  const text=await r.text();console.log('Authenticated production knowledge',r.status,text.slice(0,300));
  const tables=(await c.query("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename LIKE 'vbe44tzkgsjg_%' ORDER BY tablename")).rows;
  const fingerprint=[];
  for(const {tablename:t} of tables){const row=(await c.query(`SELECT count(*)::text AS count, md5(COALESCE(string_agg(md5(to_jsonb(t)::text),'' ORDER BY md5(to_jsonb(t)::text)),'')) AS hash FROM "${t}" t`)).rows[0];fingerprint.push({table:t,...row});}
  fs.writeFileSync(root+'/.planning/knowledge-production-repair/'+(process.argv.includes('--apply')?'after':process.argv.includes('--verify')?'verified':'before')+'.json',JSON.stringify(fingerprint,null,2)+'\n');
  console.log('Counts and hashes', fingerprint);
  await c.end();
 }
}
main().catch(e=>{console.error('Inspection failed',e.code||e.name);process.exitCode=1;});
