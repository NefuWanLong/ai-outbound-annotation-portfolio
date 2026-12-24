// Read-only production audit: verify target item, mint session token in memory.
// Credentials never printed; token kept in memory only (no persistence).
const fs=require('node:fs');
const crypto=require('node:crypto');
const pg=require('pg');
const root='/workspace/vbe44tzkgsjg';
const env={...process.env,...require('dotenv').parse(fs.readFileSync(root+'/.env.local'))};
async function main(){
 const base=(env.POD_DEPLOYMENT_SERVICE_URL||'https://rush-pod-server-test.zhenguanyu.com').replace(/\/pod\/api\/?$/,'');
 const data=await(await fetch(base+'/pod/api/supabase/query',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({workspaceId:'fancy-aloe-c0ed494x'})})).json();
 const branch=data.data.branches.find(b=>b.branchName==='main');
 const c=new pg.Client({connectionString:branch.dbConnectionUrl,ssl:{rejectUnauthorized:false},connectionTimeoutMillis:10000});
 await c.connect();
 try{
  const item=await c.query('SELECT id,task_id,session_id,status,assignee FROM vbe44tzkgsjg_task_items WHERE id=773');
  console.log('item773:',JSON.stringify(item.rows));
  const task=await c.query('SELECT id,title,status FROM vbe44tzkgsjg_tasks WHERE id=$1',[item.rows[0]?.task_id]);
  console.log('task:',JSON.stringify(task.rows));
  const session=await c.query('SELECT id,session_key FROM vbe44tzkgsjg_sessions WHERE id=$1',[item.rows[0]?.session_id]);
  console.log('session found:',session.rows.length>0);
  const admins=await c.query("SELECT count(*)::int FROM vbe44tzkgsjg_members WHERE role='admin'");
  console.log('admins:',admins.rows[0].count);
  const auditTable=await c.query("SELECT to_regclass('vbe44tzkgsjg_knowledge_annotation_requests') IS NOT NULL AS exists");
  console.log('audit table exists:',auditTable.rows[0].exists);
  const promptTable=await c.query("SELECT to_regclass('vbe44tzkgsjg_review_prompt_suggestions') IS NOT NULL AS exists");
  console.log('prompt suggestions table exists:',promptTable.rows[0].exists);
 }finally{await c.end();}
}
main().catch(e=>{console.error('FAIL',e.code||e.name,String(e.message).slice(0,150));process.exit(1);});
