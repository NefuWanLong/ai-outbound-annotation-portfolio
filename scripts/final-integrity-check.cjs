// Final integrity check: compare ALL pre-existing table counts+hashes against the
// pre-migration baseline; show audit table detail for completed states.
const fs=require('node:fs');
const pg=require('pg');
const root='/workspace/vbe44tzkgsjg';
const out=root+'/.planning/database-migration-audit/';
const env={...process.env,...require('dotenv').parse(fs.readFileSync(root+'/.env.local'))};
async function baseline(c){
 const tables=(await c.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' AND table_name LIKE 'vbe44tzkgsjg_%' ORDER BY table_name")).rows.map(r=>r.table_name);
 const counts={},hashes={};
 for(const t of tables){
  counts[t]=(await c.query(`SELECT count(*)::int FROM "${t}"`)).rows[0].count;
  hashes[t]=(await c.query(`SELECT md5(COALESCE(string_agg(row_md5,'' ORDER BY row_md5),'')) hash FROM (SELECT md5(to_jsonb(t)::text) row_md5 FROM "${t}" t) s`)).rows[0].hash;
 }
 return {tables,counts,hashes};
}
async function main(){
 const base=(env.POD_DEPLOYMENT_SERVICE_URL||'https://rush-pod-server-test.zhenguanyu.com').replace(/\/pod\/api\/?$/,'');
 const data=await(await fetch(base+'/pod/api/supabase/query',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({workspaceId:'fancy-aloe-c0ed494x'})})).json();
 const branch=data.data.branches.find(b=>b.branchName==='main');
 const c=new pg.Client({connectionString:branch.dbConnectionUrl,ssl:{rejectUnauthorized:false},connectionTimeoutMillis:10000,statement_timeout:60000});
 await c.connect();
 try{
  const before=JSON.parse(fs.readFileSync(out+'migration-before.json','utf8'));
  const now=await baseline(c);
  const report={at:new Date().toISOString(),checked:0,identical:[],changed:[]};
  for(const t of before.tables){
   report.checked++;
   if(now.counts[t]===before.counts[t]&&now.hashes[t]===before.hashes[t])report.identical.push(t);
   else report.changed.push({table:t,countBefore:before.counts[t],countNow:now.counts[t],hashBefore:before.hashes[t],hashNow:now.hashes[t]});
  }
  // NOTE: knowledge_entries/ai_labels/snapshots may legitimately change from the
  // verified pre-annotation POST itself (business flow); list them explicitly.
  const completed=await c.query("SELECT rule_name,state,created_at FROM vbe44tzkgsjg_knowledge_annotation_requests WHERE state='completed' ORDER BY created_at DESC LIMIT 3");
  report.completedAuditSample=completed.rows;
  const stateDist=await c.query("SELECT state,count(*)::int FROM vbe44tzkgsjg_knowledge_annotation_requests GROUP BY state");
  report.auditStateDistribution=stateDist.rows;
  fs.writeFileSync(out+'final-integrity.json',JSON.stringify(report,null,2));
  console.log('tables checked:',report.checked);
  console.log('identical:',report.identical.length);
  console.log('changed:',JSON.stringify(report.changed,null,1));
  console.log('audit distribution:',JSON.stringify(report.auditStateDistribution));
  console.log('completed sample:',JSON.stringify(report.completedAuditSample));
 }finally{await c.end();}
}
main().catch(e=>{console.error('FAIL',e.code||e.name,String(e.message).slice(0,150));process.exit(1);});
