// Read-only production catalog inspection for migration audit.
// Credentials stay in memory; never printed or persisted.
const fs=require('node:fs');
const pg=require('pg');
const root='/workspace/vbe44tzkgsjg';
const out=root+'/.planning/database-migration-audit/';
const env={...process.env,...require('dotenv').parse(fs.readFileSync(root+'/.env.local'))};
async function main(){
 const base=(env.POD_DEPLOYMENT_SERVICE_URL||'https://rush-pod-server-test.zhenguanyu.com').replace(/\/pod\/api\/?$/,'');
 const data=await (await fetch(base+'/pod/api/supabase/query',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({workspaceId:'fancy-aloe-c0ed494x'})})).json();
 const branch=data.data?.branches?.find(b=>b.branchName==='main');
 if(!branch?.dbConnectionUrl)throw Error('Main branch unavailable');
 const c=new pg.Client({connectionString:branch.dbConnectionUrl,ssl:{rejectUnauthorized:false},connectionTimeoutMillis:10000,statement_timeout:60000});
 await c.connect();
 try{
  const report={capturedAt:new Date().toISOString()};
  // Full public table list
  report.tables=(await c.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY table_name")).rows.map(r=>r.table_name);
  // Full column list
  report.columns=(await c.query("SELECT table_name,column_name,ordinal_position,data_type,udt_name,is_nullable,column_default,character_maximum_length FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name,ordinal_position")).rows;
  // Full index list
  report.indexes=(await c.query("SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public' ORDER BY tablename,indexname")).rows;
  // Full constraint list
  report.constraints=(await c.query("SELECT conrelid::regclass::text AS table_name,conname,contype,pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE connamespace='public'::regnamespace ORDER BY conrelid::regclass::text,conname")).rows;
  // Triggers
  report.triggers=(await c.query("SELECT event_object_table AS table_name,trigger_name,action_timing,event_manipulation FROM information_schema.triggers WHERE trigger_schema='public' ORDER BY event_object_table,trigger_name")).rows;
  // Views
  report.views=(await c.query("SELECT table_name FROM information_schema.views WHERE table_schema='public' ORDER BY table_name")).rows.map(r=>r.table_name);
  // Row counts + data hash for every app-prefixed table (before-migration baseline)
  report.counts={};report.hashes={};
  for(const t of report.tables.filter(t=>t.startsWith('vbe44tzkgsjg_'))){
   try{
    report.counts[t]=(await c.query(`SELECT count(*)::int FROM "${t}"`)).rows[0].count;
   }catch(e){report.counts[t]='ERR:'+e.code;}
   try{
    report.hashes[t]=(await c.query(`SELECT md5(COALESCE(string_agg(md5(to_jsonb(t)::text),'' ORDER BY id),'')) hash FROM "${t}" t`)).rows[0].hash;
   }catch(e){report.hashes[t]='ERR:'+e.code;}
  }
  fs.mkdirSync(out,{recursive:true});
  fs.writeFileSync(out+'production-catalog-before.json',JSON.stringify(report,null,2));
  console.log('tables:',report.tables.length);
  console.log('app tables:',Object.keys(report.counts).length);
  console.log('columns:',report.columns.length,'indexes:',report.indexes.length,'constraints:',report.constraints.length,'triggers:',report.triggers.length,'views:',report.views.length);
  console.log('counts:',JSON.stringify(report.counts));
 }finally{await c.end();}
}
main().catch(e=>{console.error('Inspect failed',e.code||e.name,String(e.message||'').slice(0,200));process.exitCode=1;});
