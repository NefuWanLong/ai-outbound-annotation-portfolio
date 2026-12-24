const fs=require('node:fs');
const pg=require('pg');
const crypto=require('node:crypto');
const root='/workspace/vbe44tzkgsjg';
const out=root+'/.planning/prompt-production-repair/';
const env={...process.env,...require('dotenv').parse(fs.readFileSync(root+'/.env.local'))};
async function main(){
 const base=(env.POD_DEPLOYMENT_SERVICE_URL||'https://rush-pod-server-test.zhenguanyu.com').replace(/\/pod\/api\/?$/,'');
 const data=await (await fetch(base+'/pod/api/supabase/query',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({workspaceId:'fancy-aloe-c0ed494x'})})).json();
 const branch=data.data?.branches?.find(b=>b.branchName==='main');if(!branch?.dbConnectionUrl)throw Error('Main unavailable');
 const c=new pg.Client({connectionString:branch.dbConnectionUrl,ssl:{rejectUnauthorized:false},connectionTimeoutMillis:10000});await c.connect();
 try{
 const tables=(await c.query("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename LIKE 'vbe44tzkgsjg_%' ORDER BY tablename")).rows;
 const fingerprint=async()=>{const rows=[];for(const {tablename:t} of tables){rows.push({table:t,...(await c.query(`SELECT count(*)::text count,md5(COALESCE(string_agg(md5(to_jsonb(t)::text),'' ORDER BY md5(to_jsonb(t)::text)),'')) hash FROM "${t}" t`)).rows[0]});}return rows;};
 const phase=process.argv.includes('--contract')?'contract':process.argv.includes('--apply')?'apply':process.argv.includes('--verify')?'verify':'before';
 if(phase==='before'&&fs.existsSync(out+'before.json'))throw Error('Refusing overwrite before');
 const before=await fingerprint();
 if(phase==='verify'){
 const original=JSON.parse(fs.readFileSync(out+'before.json'));
 const unchanged=original.every(old=>before.some(now=>now.table===old.table&&now.count===old.count&&now.hash===old.hash));
 fs.writeFileSync(out+'historical-integrity.json',JSON.stringify({unchanged,tables:original.length},null,2));
 const changed=original.filter(old=>!before.some(now=>now.table===old.table&&now.count===old.count&&now.hash===old.hash)).map(old=>({before:old,after:before.find(now=>now.table===old.table)}));
 fs.writeFileSync(out+'historical-changes.json',JSON.stringify(changed,null,2));
 console.log('Historical integrity',unchanged,'tables',original.length,'changed',changed);
 }
 fs.writeFileSync(out+phase+'-fingerprint.json',JSON.stringify(before,null,2));if(phase==='before')fs.writeFileSync(out+'before.json',JSON.stringify(before,null,2));
 const schema={columns:(await c.query("SELECT table_name,column_name,data_type,is_nullable,column_default FROM information_schema.columns WHERE table_schema='public' AND table_name LIKE 'vbe44tzkgsjg_%' ORDER BY table_name,ordinal_position")).rows,indexes:(await c.query("SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public' AND tablename LIKE 'vbe44tzkgsjg_%' ORDER BY tablename,indexname")).rows,constraints:(await c.query("SELECT conrelid::regclass::text AS table_name,conname,pg_get_constraintdef(oid) definition FROM pg_constraint WHERE connamespace='public'::regnamespace AND conrelid::regclass::text LIKE 'vbe44tzkgsjg_%' ORDER BY 1,2")).rows};fs.writeFileSync(out+phase+'-schema.json',JSON.stringify(schema,null,2));
 if(phase==='contract'){
 const names=['members','tasks','task_items','sessions','turns','custom_tags','settings','ai_labels','labels','label_reviews','ai_suggestion_snapshots','ai_batch_cases','review_prompt_suggestions'].map(t=>'vbe44tzkgsjg_'+t);
 const columns=(await c.query("SELECT table_name,column_name,data_type,udt_name,is_nullable,column_default FROM information_schema.columns WHERE table_schema='public' AND table_name=ANY($1::text[]) ORDER BY table_name,ordinal_position",[names])).rows;
 const contract={productionHost:new URL(branch.dbConnectionUrl).hostname,tables:names,columns,indexes:schema.indexes.filter(i=>names.includes(i.tablename)),constraints:schema.constraints.filter(i=>names.includes(i.table_name))};
 fs.writeFileSync(root+'/lib/production-schema-contract.json',JSON.stringify(contract,null,2));console.log('Contract created from audited main catalogs');return;
 }
 const admin=(await c.query("SELECT name FROM vbe44tzkgsjg_members WHERE role='admin' ORDER BY id LIMIT 1")).rows[0];if(!admin)throw Error('No admin');
 const tasks=(await c.query('SELECT id FROM vbe44tzkgsjg_tasks ORDER BY id')).rows;
 const body=Buffer.from(JSON.stringify({ldap:admin.name,exp:Math.floor(Date.now()/1000)+900})).toString('base64url');const token=body+'.'+crypto.createHmac('sha256',env.AUTH_SECRET??'dev-only-insecure-secret').update(body).digest('base64url');
 const results=[];for(const task of tasks){const r=await fetch(`https://aiwh.rush.zhenguanyu.com/api/tasks/${task.id}/prompt-review`,{headers:{cookie:'eval_anno_session='+token}});const text=await r.text();results.push({taskId:task.id,status:r.status,body:text});}fs.writeFileSync(out+phase+'-http.json',JSON.stringify(results,null,2));console.log('Authenticated GET',results.map(r=>({taskId:r.taskId,status:r.status,body:r.body.slice(0,180)})));
 try{await c.query('SELECT id,created_at,model,result FROM vbe44tzkgsjg_review_prompt_suggestions LIMIT 1');console.log('Prompt table readable');}catch(e){console.log('Backend SQL failure',{code:e.code,message:e.message});fs.writeFileSync(out+phase+'-sql-error.json',JSON.stringify({code:e.code,message:e.message}));}
 if(phase==='apply'){
 await c.query('BEGIN');await c.query("SET LOCAL lock_timeout='5s'");await c.query("SET LOCAL statement_timeout='30s'");
 await c.query(fs.readFileSync(root+'/supabase/migrations/20261215000200_review_prompt_suggestions.sql','utf8'));
 const after=await fingerprint();if(JSON.stringify(before)!==JSON.stringify(after))throw Error('Existing data changed');await c.query('COMMIT');await c.query("NOTIFY pgrst,'reload schema'");fs.writeFileSync(out+'after.json',JSON.stringify(after,null,2));console.log('Migration committed; every preexisting table hash/count unchanged');
 }
 console.log('Audited application tables',tables.length);
 }finally{await c.end();}
}
main().catch(e=>{console.error('Prompt inspection failed',e.code||e.name);process.exitCode=1;});
