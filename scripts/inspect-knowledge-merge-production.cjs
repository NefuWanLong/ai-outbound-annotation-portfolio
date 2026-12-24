const fs=require('node:fs');
const pg=require('pg');
const root='/workspace/vbe44tzkgsjg';
const out=root+'/.planning/knowledge-merge-resilience/';
const env={...process.env,...require('dotenv').parse(fs.readFileSync(root+'/.env.local'))};
// Read-only production inspection for the failing knowledge merge task.
// Never prints or persists connection strings.
async function main(){
 const base=(env.POD_DEPLOYMENT_SERVICE_URL||'https://rush-pod-server-test.zhenguanyu.com').replace(/\/pod\/api\/?$/,'');
 const data=await (await fetch(base+'/pod/api/supabase/query',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({workspaceId:'fancy-aloe-c0ed494x'})})).json();
 const branch=data.data?.branches?.find(b=>b.branchName==='main');
 if(!branch?.dbConnectionUrl)throw Error('Main unavailable');
 const c=new pg.Client({connectionString:branch.dbConnectionUrl,ssl:{rejectUnauthorized:false},connectionTimeoutMillis:10000,statement_timeout:30000});
 await c.connect();
 try{
  const report={};
  // 1. Find the target task
  const tasks=(await c.query("SELECT id,title FROM vbe44tzkgsjg_tasks WHERE title LIKE '%51%' ORDER BY id")).rows;
  report.tasks=tasks;
  const allTasks=(await c.query("SELECT id,title FROM vbe44tzkgsjg_tasks ORDER BY id")).rows;
  report.allTasks=allTasks;
  // 2. knowledge_extractions rows for matching tasks
  const ids=tasks.map(t=>t.id);
  const exrows=(await c.query(`SELECT id,task_id,status,error,model,
    jsonb_array_length(snapshot) AS snapshot_count,
    jsonb_array_length(batches) AS batch_count,
    jsonb_array_length(partials) AS partial_batch_count,
    (SELECT COALESCE(sum(jsonb_array_length(p)),'0') FROM jsonb_array_elements(partials) p) AS partial_group_count,
    result IS NOT NULL AS has_result,
    ingestion_status,ingestion_error,
    length(error) AS error_len,
    created_at,updated_at,created_by
    FROM vbe44tzkgsjg_knowledge_extractions ORDER BY created_at DESC`)).rows;
  report.extractions=exrows;
  // 3. For the most recent extraction record of the target task: measure global merge input size
  const target=exrows.find(r=>ids.includes(r.task_id))||exrows[0];
  if(target){
   const full=(await c.query('SELECT snapshot,batches,partials,result FROM vbe44tzkgsjg_knowledge_extractions WHERE id=$1',[target.id])).rows[0];
   const partialGroups=full.partials.flat();
   report.targetExtractionId=target.id;
   report.partialGroupCount=partialGroups.length;
   // Legacy global merge payload: {phase:'global_merge', groups: partials.flat()}
   const legacyPayload=JSON.stringify({phase:'global_merge',groups:partialGroups});
   report.legacyGlobalMergeChars=legacyPayload.length;
   // Summaries-only projection size (what the new layered merge would send)
   const proj=partialGroups.map(g=>({title:g.title,scenario:g.scenario,intent:g.intent,essence:g.essence,reason:g.reason,suggestion:g.suggestion,sourceIds:g.sourceIds,representativeId:g.representativeId}));
   report.projectionChars=JSON.stringify(proj).length;
   report.snapshotChars=JSON.stringify(full.snapshot).length;
   report.snapshotIds=full.snapshot.map(s=>s.id).length;
   // error verbatim
   const err=(await c.query('SELECT error FROM vbe44tzkgsjg_knowledge_extractions WHERE id=$1',[target.id])).rows[0];
   report.errorVerbatim=err.error;
   // group source coverage: union of sourceIds in partials vs snapshot
   const covered=new Set();for(const g of partialGroups)for(const id of g.sourceIds)covered.add(id);
   report.partialCoveredSourceIds=covered.size;
   const snapIds=new Set(full.snapshot.map(s=>s.id));
   report.snapshotMinusPartials=[...snapIds].filter(i=>!covered.has(i)).length;
   // per-batch group counts
   report.groupsPerBatch=full.partials.map(b=>b.length);
   // rules distribution across snapshot (for bucketing design)
   const ruleCount={};
   for(const s of full.snapshot){for(const r of (s.rules||[]))ruleCount[r.name]=(ruleCount[r.name]||0)+1;}
   report.ruleDistribution=ruleCount;
  }
  // 4. knowledge tables read-only status
  report.knowledgeEntries=(await c.query("SELECT count(*)::int total, count(*) FILTER (WHERE ai_owned=false)::int human_rows, count(*) FILTER (WHERE ai_owned=true)::int ai_rows, count(*) FILTER (WHERE enabled)::int enabled_rows FROM vbe44tzkgsjg_knowledge_entries")).rows[0];
  report.humanRowsHash=(await c.query("SELECT md5(COALESCE(string_agg(md5(to_jsonb(t)::text),'' ORDER BY id),'')) hash FROM vbe44tzkgsjg_knowledge_entries t WHERE NOT ai_owned")).rows[0];
  report.knowledgeProcessing=(await c.query('SELECT count(*)::int FROM vbe44tzkgsjg_knowledge_processing')).rows[0];
  report.knowledgeSources=(await c.query('SELECT count(*)::int FROM vbe44tzkgsjg_knowledge_sources')).rows[0];
  // triggers on knowledge_entries
  report.knowledgeTriggers=(await c.query("SELECT tgname,pg_get_triggerdef(oid) def FROM pg_trigger WHERE tgrelid='vbe44tzkgsjg_knowledge_entries'::regclass AND NOT tgisinternal")).rows;
  // merge_steps table exists?
  report.mergeStepsTable=(await c.query("SELECT to_regclass('vbe44tzkgsjg_knowledge_merge_steps') IS NOT NULL AS exists")).rows[0];
  fs.mkdirSync(out,{recursive:true});
  fs.writeFileSync(out+'production-inspect.json',JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
 }finally{await c.end();}
}
main().catch(e=>{console.error('Inspect failed',e.code||e.name,e.message&&String(e.message).slice(0,200));process.exitCode=1;});
