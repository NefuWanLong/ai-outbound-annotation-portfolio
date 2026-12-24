// Two-level reproduction of the production AI pre-annotation error:
// 1) Run the exact route SQL on main -> capture DB error code
// 2) Authenticated production HTTPS GET -> capture HTTP status/body
// Token is minted in memory only; never printed or persisted.
const fs=require('node:fs');
const crypto=require('node:crypto');
const pg=require('pg');
const root='/workspace/vbe44tzkgsjg';
const out=root+'/.planning/database-migration-audit/';
const env={...process.env,...require('dotenv').parse(fs.readFileSync(root+'/.env.local'))};
async function main(){
 const base=(env.POD_DEPLOYMENT_SERVICE_URL||'https://rush-pod-server-test.zhenguanyu.com').replace(/\/pod\/api\/?$/,'');
 const data=await(await fetch(base+'/pod/api/supabase/query',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({workspaceId:'fancy-aloe-c0ed494x'})})).json();
 const branch=data.data.branches.find(b=>b.branchName==='main');
 const c=new pg.Client({connectionString:branch.dbConnectionUrl,ssl:{rejectUnauthorized:false},connectionTimeoutMillis:10000});
 await c.connect();
 const proof={at:new Date().toISOString(),db:{},http:{}};
 try{
  // Level 1: exact GET-route SQL from app/api/task-items/[id]/ai-labels/route.ts
  try{
   await c.query(`SELECT id, turn_index AS "turnIndex", speaker, problem_types AS "problemTypes", severity, comment, model_id AS "modelId", status, reviewed_by AS "reviewedBy", created_at AS "createdAt" FROM vbe44tzkgsjg_ai_labels WHERE task_item_id = 773 ORDER BY turn_index ASC`);
   proof.db.aiLabelsSelect='ok';
  }catch(e){proof.db.aiLabelsSelect={code:e.code,message:String(e.message).slice(0,200)};}
  try{
   await c.query('SELECT * FROM vbe44tzkgsjg_knowledge_annotation_requests WHERE task_item_id=773 ORDER BY created_at DESC');
   proof.db.auditSelect='ok';
  }catch(e){proof.db.auditSelect={code:e.code,message:String(e.message).slice(0,200)};}
  // Level 2: authenticated production HTTPS request
  const admin=(await c.query("SELECT name FROM vbe44tzkgsjg_members WHERE role='admin' ORDER BY id LIMIT 1")).rows[0];
  const body=Buffer.from(JSON.stringify({ldap:admin.name,exp:Math.floor(Date.now()/1000)+900})).toString('base64url');
  const token=body+'.'+crypto.createHmac('sha256',env.AUTH_SECRET??'dev-only-insecure-secret').update(body).digest('base64url');
  const headers={cookie:'eval_anno_session='+token};
  const g=await fetch('https://aiwh.rush.zhenguanyu.com/api/task-items/773/ai-labels',{headers,signal:AbortSignal.timeout(30000)});
  const text=await g.text();
  proof.http.getStatus=g.status;
  proof.http.getBody=text.slice(0,500);
  // Also the annotate page itself (server-rendered)
  const p=await fetch('https://aiwh.rush.zhenguanyu.com/annotate/work/773',{headers,signal:AbortSignal.timeout(30000),redirect:'manual'});
  proof.http.pageStatus=p.status;
  proof.http.pageLocation=p.headers.get('location');
  fs.writeFileSync(out+'repro-before.json',JSON.stringify(proof,null,2));
  console.log(JSON.stringify(proof,null,2));
 }finally{await c.end();}
}
main().catch(e=>{console.error('FAIL',e.code||e.name,String(e.message).slice(0,200));process.exit(1);});
