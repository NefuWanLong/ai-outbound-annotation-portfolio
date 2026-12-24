#!/usr/bin/env node
// Regenerate lib/production-schema-contract.json by reading the LIVE production
// main catalog for the audited required tables. Read-only; credentials stay in memory.
// The result is the fail-closed compatibility contract used by publish preflight
// and production startup. Only the fixed table list below is captured.
const fs=require('node:fs');
const path=require('node:path');
const pg=require('pg');
const root=path.resolve(__dirname,'..');
const env={...process.env,...require('dotenv').parse(fs.readFileSync(root+'/.env.local'))};
// Every table the deployed application code reads or writes, including the
// reconciliation-audited annotation-request audit table.
const TABLES=[
 'vbe44tzkgsjg_members','vbe44tzkgsjg_tasks','vbe44tzkgsjg_task_items','vbe44tzkgsjg_sessions',
 'vbe44tzkgsjg_turns','vbe44tzkgsjg_custom_tags','vbe44tzkgsjg_settings','vbe44tzkgsjg_ai_labels',
 'vbe44tzkgsjg_labels','vbe44tzkgsjg_label_reviews','vbe44tzkgsjg_ai_suggestion_snapshots',
 'vbe44tzkgsjg_ai_batch_cases','vbe44tzkgsjg_review_prompt_suggestions',
 'vbe44tzkgsjg_knowledge_annotation_requests','vbe44tzkgsjg_knowledge_entries',
 'vbe44tzkgsjg_ai_batches','vbe44tzkgsjg_ai_batch_human_turns','vbe44tzkgsjg_ai_case_context',
 'vbe44tzkgsjg_knowledge_extractions','vbe44tzkgsjg_knowledge_sources','vbe44tzkgsjg_knowledge_revisions',
 'vbe44tzkgsjg_knowledge_processing','vbe44tzkgsjg_prompt_optimizations','vbe44tzkgsjg_evalsets','vbe44tzkgsjg_evalset_items',
];
async function main(){
 const base=(env.POD_DEPLOYMENT_SERVICE_URL||'https://rush-pod-server-test.zhenguanyu.com').replace(/\/pod\/api\/?$/,'');
 const data=await(await fetch(base+'/pod/api/supabase/query',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({workspaceId:'fancy-aloe-c0ed494x'})})).json();
 const branch=data.data.branches.find(b=>b.branchName==='main');
 if(!branch?.dbConnectionUrl)throw Error('main branch unavailable');
 const host=new URL(branch.dbConnectionUrl).hostname;
 const c=new pg.Client({connectionString:branch.dbConnectionUrl,ssl:{rejectUnauthorized:false},connectionTimeoutMillis:10000,statement_timeout:30000});
 await c.connect();
 try{
  const columns=(await c.query("SELECT table_name,column_name,data_type,udt_name,is_nullable,column_default FROM information_schema.columns WHERE table_schema='public' AND table_name=ANY($1::text[]) ORDER BY table_name,ordinal_position",[TABLES])).rows;
  const indexes=(await c.query("SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public' AND tablename=ANY($1::text[]) ORDER BY tablename,indexname",[TABLES])).rows;
  const constraints=(await c.query("SELECT conrelid::regclass::text AS table_name,conname,contype,pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE connamespace='public'::regnamespace AND conrelid::regclass::text=ANY($1::text[]) ORDER BY table_name,conname",[TABLES])).rows;
  const found=new Set(columns.map(r=>r.table_name));
  const missing=TABLES.filter(t=>!found.has(t));
  if(missing.length)throw Error('Tables still missing from main; refusing to write contract: '+missing.join(','));
  const contract={productionHost:host,tables:TABLES,columns,indexes,constraints};
  fs.writeFileSync(path.join(root,'lib/production-schema-contract.json'),JSON.stringify(contract,null,1)+'\n');
  console.log('contract regenerated: tables='+TABLES.length,'columns='+columns.length,'indexes='+indexes.length,'constraints='+constraints.length);
 }finally{await c.end();}
}
main().catch(e=>{console.error('Contract regeneration failed',e.code||e.name,String(e.message).slice(0,200));process.exitCode=1;});
