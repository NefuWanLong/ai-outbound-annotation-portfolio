import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import type pg from 'pg';
import {parseBatchInput,claimBatchCase,failBatchCase,listAiBatches,createAiBatch,batchAdmin} from '../lib/ai-batches';
import {saveAiLabels} from '../lib/save-ai-labels';
import {createSessionToken,SESSION_COOKIE} from '../lib/auth';
const uuid='00000000-0000-4000-8000-000000000001';
test('creation verifies real task range, prevents overlapping batches and reuses identical idempotent requests',async()=>{
 const old=global.__evalPgPool;
 try{for(const mode of ['new','range','overlap','retry']){
  const calls:string[]=[];
  global.__evalPgPool={query:async()=>({rows:[{value:'pinned'}]}),connect:async()=>({query:async(sql:string)=>{
   calls.push(sql);
   if(sql.startsWith('SELECT * FROM vbe44tzkgsjg_ai_batches'))return {rows:mode==='retry'?[{id:uuid,source:'task',task_id:2,regenerate:false}]:[]};
   if(sql.includes('ORDER BY task_item_id'))return {rows:[{task_item_id:1}]};
   if(sql.includes('SELECT id,task_id,status'))return {rows:[{id:1,task_id:mode==='range'?9:2,status:'pending'}]};
   if(sql.includes('SELECT 1 FROM vbe44tzkgsjg_ai_batch_cases'))return {rows:mode==='overlap'?[{exists:1}]:[]};
   return {rows:sql.includes('RETURNING *')?[{id:uuid}]:[]};
  },release:()=>{}})} as unknown as pg.Pool;
  const input=parseBatchInput({requestKey:uuid,source:'task',taskId:2,itemIds:[1]});
  if(mode==='range'||mode==='overlap'){await assert.rejects(createAiBatch('admin',input));assert.ok(calls.includes('ROLLBACK'));assert.ok(!calls.some(s=>s.startsWith('INSERT')));}
  else {assert.equal((await createAiBatch('admin',input)).id,uuid);assert.ok(calls.includes('COMMIT'));assert.equal(calls.some(s=>s.startsWith('INSERT')),mode==='new');}
 }}finally{global.__evalPgPool=old;}
});
test('anonymous and non-admin batch operations are denied by server identity',async()=>{
 const old=global.__evalPgPool;
 try{
  await assert.rejects(batchAdmin(new Request('http://localhost/api/ai-batches')),/未登录/);
  global.__evalPgPool={query:async()=>({rows:[{role:'annotator'}]})} as unknown as pg.Pool;
  await assert.rejects(batchAdmin(new Request('http://localhost/api/ai-batches',{headers:{cookie:`${SESSION_COOKIE}=${createSessionToken('test-user')}`}})),/仅管理员/);
 }finally{global.__evalPgPool=old;}
});
test('accept API atomically transfers exact snapshot identity to the human label, rollback on write failure',async()=>{
 const {POST}=await import('../app/api/ai-queue/[id]/review/route');
 const old=global.__evalPgPool;
 try{for(const fail of [false,true]){
  const calls:{sql:string;args:unknown[]}[]=[];
  global.__evalPgPool={connect:async()=>({query:async(sql:string,args:unknown[]=[])=>{
   calls.push({sql,args});
   if(sql.includes('SELECT role'))return {rows:[{role:'admin'}]};
   if(sql.includes('SELECT assignee'))return {rows:[{assignee:'test-user'}]};
   if(sql.includes('snapshot_id AS'))return {rows:[{id:5,snapshotId:91,sessionId:2,turnIndex:1,speaker:'assistant',problemTypes:['rule'],severity:'中',status:'suggested',comment:'reason'}]};
   if(sql.includes('SELECT session_id'))return {rows:[{sessionId:2,assignee:'test-user',status:'pending'}]};
   if(fail && sql.includes('INSERT INTO vbe44tzkgsjg_labels'))throw Error('intentional test write failure');
   return {rows:[]};
  },release:()=>{}})} as unknown as pg.Pool;
  const result=await POST(new Request('http://localhost/api/ai-queue/1/review',{method:'POST',headers:{cookie:`${SESSION_COOKIE}=${createSessionToken('test-user')}`},body:JSON.stringify({labelId:5,decision:'accept'})}),{params:Promise.resolve({id:'1'})});
  assert.equal(result.status,fail?500:200);
  const insert=calls.find(c=>c.sql.includes('INSERT INTO vbe44tzkgsjg_labels'))!;assert.match(insert.sql,/ai_source_snapshot_id/);assert.equal(insert.args[11],91);
  assert.equal(calls.some(c=>c.sql==='COMMIT'),!fail);assert.equal(calls.at(-1)?.sql,'ROLLBACK');
 }}finally{global.__evalPgPool=old;}
});
test('global stats count modified (accepted with diverging human content) without any batch scoping',async()=>{
 const {queryAiStatsOverview}=await import('../lib/ai-stats');
 const old=global.__evalPgPool;const calls:string[]=[];
 const dist={total:'3',suggested:'1',accepted:'2',dismissed:'0'};
 const modifiedRow={modified:'1',approved:'1',rejected:'0'};
 const missRow={items:'2',missed:'2',humanOnly:'1',missedByReview:'1'};
 const cover={withAi:'2',total:'4'};
 global.__evalPgPool={query:async(sql:string)=>{
  calls.push(sql);
  if(sql.includes('FILTER (WHERE status'))return {rows:[dist]};
  if(sql.includes('accepted_human'))return {rows:[modifiedRow]};
  if(sql.includes('human_extra'))return {rows:[missRow]};
  if(sql.includes('withAi'))return {rows:[cover]};
  return {rows:[]};
 }} as unknown as pg.Pool;
 try{
  const o=await queryAiStatsOverview();
  assert.equal(o.accepted,2);assert.equal(o.dismissed,0);assert.equal(o.modified,1);
  assert.equal(o.missedTurns,2);assert.equal(o.missedByReview,1);
  assert.equal(o.acceptedReviewed,1);assert.equal(o.itemsTotal,4);
  // 修改判定与 prompt-optimizer 口径一致：问题类型/严重度/标注原因（trim）任一不同
  assert.match(calls.find(c=>c.includes('accepted_human'))!,/btrim/);
  // 全局口径：不得按批次过滤
  assert.ok(!calls.some(sql=>sql.includes('batch_id')||sql.includes('ai_batch_cases')||sql.includes('ai_batch_human_turns')));
 }finally{global.__evalPgPool=old;}
});
test('stats route serves global totals only; per-batch stats module is removed',()=>{
 const source=readFileSync(new URL('../app/api/ai-stats/route.ts',import.meta.url),'utf8');
 assert.doesNotMatch(source,/batchId|queryAiBatchStats|legacy|scope/);
 assert.match(source,/queryAiStats\(\)/);
 const lib=readFileSync(new URL('../lib/ai-stats.ts',import.meta.url),'utf8');
 assert.match(lib,/modified/);assert.doesNotMatch(lib,/ai_labels_unbatched|legacyOnly/);
 assert.equal(existsSync(new URL('../lib/ai-batch-stats.ts',import.meta.url)),false,'ai-batch-stats.ts must be removed');
});
test('batch request validates duplicates, scope, IDs, source and regenerate',()=>{
 const valid={requestKey:uuid,source:'task',taskId:2,itemIds:[1,2],regenerate:true};assert.equal(parseBatchInput(valid).taskId,2);
 for(const patch of [{itemIds:[1,1]},{itemIds:[]},{itemIds:['1']},{source:'knowledge'},{taskId:0},{requestKey:'invalid'},{regenerate:'true'}])assert.throws(()=>parseBatchInput({...valid,...patch}));
 assert.throws(()=>parseBatchInput({...valid,source:'ai-review'}));
});
test('save writes independent rerun snapshots; empty successful runs persist; interrupted saves rollback',async()=>{
 for(const mode of ['labels','empty','interrupted']){
  const calls:{sql:string;args:unknown[]}[]=[];
  const client={query:async(sql:string,args:unknown[]=[])=>{calls.push({sql,args});return {rows:sql.includes('SELECT status')?[{status:'pending'}]:sql.includes('SELECT id FROM vbe44tzkgsjg_ai_batch_cases')?(mode==='interrupted'?[]:[{id:11}]):sql.includes('INSERT INTO vbe44tzkgsjg_ai_suggestion_snapshots')?[{id:100}]:[]};}} as unknown as Parameters<typeof saveAiLabels>[0];
  if(mode==='interrupted'){await assert.rejects(saveAiLabels(client,1,2,'model',[],11));assert.equal(calls.at(-1)?.sql,'ROLLBACK');continue;}
  await saveAiLabels(client,1,2,'model',mode==='empty'?[]:[{turnIndex:1,problemTypes:['rule'],severity:'中',comment:'reason'}],11);
  assert.equal(calls.at(-1)?.sql,'COMMIT');assert.ok(calls.some(c=>c.sql.includes("state='succeeded'")));
  assert.ok(!calls.some(c=>/DELETE FROM vbe44tzkgsjg_ai_suggestion_snapshots|UPDATE vbe44tzkgsjg_ai_suggestion_snapshots/.test(c.sql)));
  if(mode==='labels'){const s=calls.find(c=>c.sql.includes('INSERT INTO vbe44tzkgsjg_ai_suggestion_snapshots'))!;assert.equal(s.args[0],11);const a=calls.find(c=>c.sql.includes('INSERT INTO vbe44tzkgsjg_ai_labels'))!;assert.equal(a.args[7],100);assert.match(a.sql,/status = 'suggested'/);}
 }
});
test('case claim rejects forged ownership and duplicate execution, commits only legitimate claim',async()=>{
 const old=global.__evalPgPool;
 try{for(const mode of ['owner','forged','duplicate']){
  const calls:string[]=[];
  global.__evalPgPool={connect:async()=>({query:async(sql:string)=>{calls.push(sql);return {rows:sql.includes('SELECT * FROM vbe44tzkgsjg_ai_batches')?(mode==='forged'?[]:[{model_id:'pinned',regenerate:true}]):sql.includes("SET state='running'")?(mode==='duplicate'?[]:[{id:44}]):[]};},release:()=>{}})} as unknown as pg.Pool;
  if(mode==='owner'){assert.deepEqual(await claimBatchCase(uuid,1,'admin'),{runId:44,modelId:'pinned',regenerate:true});assert.ok(calls.includes('COMMIT'));}
  else{await assert.rejects(claimBatchCase(uuid,1,'admin'));assert.ok(calls.includes('ROLLBACK'));assert.ok(!calls.includes('COMMIT'));}
 }}finally{global.__evalPgPool=old;}
});
test('failure and abandoned-run reconciliation persist independently from client final callback',async()=>{
 const old=global.__evalPgPool;const calls:string[]=[];
 global.__evalPgPool={query:async(sql:string)=>{calls.push(sql);return {rows:[]};}} as unknown as pg.Pool;
 try{await failBatchCase(1,'failure');await listAiBatches();assert.match(calls[0],/state='failed'[\s\S]*state='running'/);assert.match(calls[1],/state='interrupted'[\s\S]*deadline<now\(\)/);assert.match(calls[2],/WHEN bool_or\(c.state='failed'\)/);}finally{global.__evalPgPool=old;}
});
test('both UI entrypoints create exactly one shared batch and pass its identity to four workers',()=>{
 const review=readFileSync(new URL('../app/admin/ai-review/page.tsx',import.meta.url),'utf8');
 const tasks=readFileSync(new URL('../app/admin/tasks/page.tsx',import.meta.url),'utf8');
 assert.match(review,/source:'ai-review',itemIds:targets.map/);assert.match(review,/runAiCore\(t.id, false, batchId\)/);assert.match(review,/JSON.stringify\(\{ regenerate, batchId \}\)/);assert.match(review,/CONCURRENCY = 4/);assert.match(review,/batchLock.current = true/);
 assert.match(tasks,/source:'task',taskId:batchTask.taskId,itemIds:batchItems.map/);assert.match(tasks,/JSON.stringify\(\{ regenerate: batchRegenerate, batchId \}\)/);assert.match(tasks,/length:Math.min\(4,list.length\)/);assert.match(tasks,/batchCreateLock.current = true/);
});
test('feedback identity survives unchanged human saves, never joins latest review by turn for a batch',()=>{
 const ddl=readFileSync(new URL('../supabase/migrations/20261211000000_ai_statistics_batches.sql',import.meta.url),'utf8');
 assert.match(ddl,/WHERE id=NEW.snapshot_id/);assert.match(ddl,/WHERE id=NEW.ai_source_snapshot_id AND status='accepted'/);
 const review=readFileSync(new URL('../app/api/ai-queue/[id]/review/route.ts',import.meta.url),'utf8');assert.match(review,/ai_source_snapshot_id/);assert.match(review,/ai.snapshotId/);assert.match(review,/FOR UPDATE/);assert.match(review,/COMMIT/);
 const human=readFileSync(new URL('../app/api/task-items/[id]/labels/route.ts',import.meta.url),'utf8');assert.match(human,/carry\?\.aiSourceSnapshotId && !isLabelContentChanged/);assert.match(human,/FOR UPDATE OF i/);
});
