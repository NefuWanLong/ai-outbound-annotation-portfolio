import fs from 'node:fs';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import pg from 'pg';
import { checkPublishDatabase } from '../lib/production-schema';
import { readReviewDiff } from '../lib/ai-review-diff-query';
import { evidenceForRule } from '../lib/review-prompt-core';
const root='/workspace/vbe44tzkgsjg';
async function main(){
 const env={...process.env,...dotenv.parse(fs.readFileSync(root+'/.env.local'))};
 const base=(env.POD_DEPLOYMENT_SERVICE_URL||'https://rush-pod-server-test.zhenguanyu.com').replace(/\/pod\/api\/?$/,'');
 const data=await(await fetch(base+'/pod/api/supabase/query',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({workspaceId:'fancy-aloe-c0ed494x'})})).json();
 const branch=data.data.branches.find((b:{branchName:string})=>b.branchName==='main');process.env.USER_POSTGRESQL_URL=branch.dbConnectionUrl;
 const c=new pg.Client({connectionString:branch.dbConnectionUrl,ssl:{rejectUnauthorized:false}});await c.connect();
 try{
 await checkPublishDatabase(branch.dbConnectionUrl);console.log('Actual main compatibility check passed');
 if(process.argv.includes('--schema-only')) return;
 const tasks=(await c.query('SELECT id FROM vbe44tzkgsjg_tasks ORDER BY id')).rows;
 const rules=(await c.query('SELECT name FROM vbe44tzkgsjg_custom_tags')).rows;
 const evidence=[];
 for(const t of tasks){const diff=await readReviewDiff(Number(t.id));evidence.push({taskId:t.id,rules:rules.map(r=>({name:r.name,count:evidenceForRule(diff.rows,r.name).length})),rows:diff.rows.length});}
 fs.writeFileSync(root+'/.planning/prompt-production-repair/evidence-counts.json',JSON.stringify(evidence,null,2));
 console.log('Evidence',evidence);
 const selected=evidence.find(t=>t.rules.some(r=>r.count>0));if(!selected)throw Error('NO_REAL_PAIRED_EVIDENCE');
 const admin=(await c.query("SELECT name FROM vbe44tzkgsjg_members WHERE role='admin' ORDER BY id LIMIT 1")).rows[0];
 const body=Buffer.from(JSON.stringify({ldap:admin.name,exp:Math.floor(Date.now()/1000)+900})).toString('base64url');const token=body+'.'+crypto.createHmac('sha256',env.AUTH_SECRET??'dev-only-insecure-secret').update(body).digest('base64url');
 const url=`https://aiwh.rush.zhenguanyu.com/api/tasks/${selected.taskId}/prompt-review`;
 const headers={cookie:'eval_anno_session='+token,'content-type':'application/json'};
 const r=await fetch(url,{method:'POST',headers,body:JSON.stringify({action:'generate'}),signal:AbortSignal.timeout(900000)});const result=await r.json();
 const g=await fetch(url,{headers});const reopened=await g.json();
 const proof={taskId:selected.taskId,postStatus:r.status,getStatus:g.status,result,reopened,sameRecord:!!result.record?.id&&result.record.id===reopened.record?.id};
 fs.writeFileSync(root+'/.planning/prompt-production-repair/live-generation.json',JSON.stringify(proof,null,2));console.log('Production generation',{taskId:selected.taskId,postStatus:r.status,getStatus:g.status,sameRecord:proof.sameRecord,error:result.error});
 }finally{await c.end();await global.__evalPgPool?.end();}
}
main().catch(e=>{console.error('Verification failed',e.code||e.message);process.exitCode=1;});
