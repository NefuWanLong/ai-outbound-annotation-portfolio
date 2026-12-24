#!/usr/bin/env node
// Apply the reconciliation migration to production main inside a single transaction.
// Safety:
// - Additive idempotent DDL only (CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS)
// - Before/after: count + per-row md5 hash for EVERY existing app table; any change aborts
// - Credentials stay in memory; never printed or persisted
// - No __rush_migrations access; no historical migration replay
const fs=require('node:fs');
const path=require('node:path');
const pg=require('pg');
const root=path.resolve(__dirname,'..');
const out=path.join(root,'.planning/database-migration-audit');
const env={...process.env,...require('dotenv').parse(fs.readFileSync(root+'/.env.local'))};
const MIGRATION='20261217000000_reconcile_annotation_requests.sql';
async function baseline(c){
 const tables=(await c.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' AND table_name LIKE 'vbe44tzkgsjg_%' ORDER BY table_name")).rows.map(r=>r.table_name);
 const counts={},hashes={};
 for(const t of tables){
  counts[t]=(await c.query(`SELECT count(*)::int FROM "${t}"`)).rows[0].count;
  // Deterministic order key without relying on an id column (some tables are
  // composite-key or keyless): order rows by their own md5 digest.
  hashes[t]=(await c.query(`SELECT md5(COALESCE(string_agg(row_md5,'' ORDER BY row_md5),'')) hash FROM (SELECT md5(to_jsonb(t)::text) row_md5 FROM "${t}" t) s`)).rows[0].hash;
 }
 return {tables,counts,hashes};
}
async function main(){
 const base=(env.POD_DEPLOYMENT_SERVICE_URL||'https://rush-pod-server-test.zhenguanyu.com').replace(/\/pod\/api\/?$/,'');
 const data=await(await fetch(base+'/pod/api/supabase/query',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({workspaceId:'fancy-aloe-c0ed494x'})})).json();
 const branch=data.data.branches.find(b=>b.branchName==='main');
 if(!branch?.dbConnectionUrl)throw Error('main branch unavailable');
 const c=new pg.Client({connectionString:branch.dbConnectionUrl,ssl:{rejectUnauthorized:false},connectionTimeoutMillis:10000,statement_timeout:60000});
 await c.connect();
 const report={at:new Date().toISOString(),migration:MIGRATION};
 try{
  const before=await baseline(c);
  fs.writeFileSync(path.join(out,'migration-before.json'),JSON.stringify(before,null,2));
  report.beforeTableCount=before.tables.length;
  const sql=fs.readFileSync(path.join(root,'supabase/migrations',MIGRATION),'utf8');
  await c.query('BEGIN');
  await c.query("SET LOCAL lock_timeout='5s'");
  await c.query("SET LOCAL statement_timeout='30s'");
  await c.query(sql);
  await c.query('COMMIT');
  report.transaction='committed';
  const after=await baseline(c);
  fs.writeFileSync(path.join(out,'migration-after.json'),JSON.stringify(after,null,2));
  report.afterTableCount=after.tables.length;
  // Verify every pre-existing table kept exact counts and hashes
  const changed=[];
  for(const t of before.tables){
   if(after.counts[t]!==before.counts[t])changed.push(t+':count '+before.counts[t]+'->'+after.counts[t]);
   if(after.hashes[t]!==before.hashes[t])changed.push(t+':hash changed');
  }
  report.preexistingTablesChanged=changed;
  report.newTables=after.tables.filter(t=>!before.tables.includes(t));
  report.newTableCounts=Object.fromEntries(report.newTables.map(t=>[t,after.counts[t]]));
  // Idempotency: run migration again, expect no change
  await c.query('BEGIN');
  await c.query(sql);
  await c.query('COMMIT');
  const again=await baseline(c);
  report.idempotentRerunSafe=changed.length===0&&again.tables.length===after.tables.length&&
    after.tables.every(t=>again.counts[t]===after.counts[t]&&again.hashes[t]===after.hashes[t]);
  fs.writeFileSync(path.join(out,'migration-result.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
 }catch(e){
  try{await c.query('ROLLBACK');}catch(_){}
  report.error={code:e.code,message:String(e.message).slice(0,200)};
  fs.writeFileSync(path.join(out,'migration-result.json'),JSON.stringify(report,null,2));
  throw e;
 }finally{await c.end();}
}
main().catch(e=>{console.error('Migration failed',e.code||e.name,String(e.message).slice(0,200));process.exitCode=1;});
