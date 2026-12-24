import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import type pg from 'pg';
import {retrieve,fromCurrentSession,annotationWithKnowledge,latestKnowledgeRequest,type Entry} from '../lib/knowledge-preannotation';
import {annotationModelRunner} from '../lib/annotation-model-runner';
import {acquireGatewaySlot,gatewayRateSnapshot} from '../lib/gateway-rate-limit';
test('real limiter cancels queued calls without consuming a slot',async()=>{
 const store=globalThis as unknown as {__gatewayRateLimiter?:unknown};
 const previous=store.__gatewayRateLimiter;delete store.__gatewayRateLimiter;
 try{
  const {limit}=gatewayRateSnapshot();
  for(let i=0;i<limit;i++)await acquireGatewaySlot();
  const controller=new AbortController();
  const queued=acquireGatewaySlot(controller.signal);
  controller.abort();await assert.rejects(queued,{name:'AbortError'});
  assert.equal(gatewayRateSnapshot().used,limit);
  await assert.rejects(acquireGatewaySlot(controller.signal),{name:'AbortError'});
 }finally{delete store.__gatewayRateLimiter;if(previous)store.__gatewayRateLimiter=previous;}
});
import {POST,GET} from '../app/api/task-items/[id]/ai-labels/route';
test('latest request replaces history for failed, preparing and zero-reference results without truncating rules',async()=>{
 const old=global.__evalPgPool;
 try {
  for(const state of ['failed','preparing','completed']) {
   const latest=Array.from({length:125},(_,i)=>({request_id:'new',id:String(i),state,references_snapshot:[]}));
   const history={request_id:'old',state:'completed',references_snapshot:[{entry:{id:'old-reference'}}]};
   assert.deepEqual(latestKnowledgeRequest([...latest,history]),latest);
   global.__evalPgPool={query:async(sql:string)=>{
    if(!sql.includes('SELECT * FROM'))return {rows:[]};
    assert.match(sql,/MIN\(created_at\) OVER \(PARTITION BY request_id\) DESC/);
    assert.doesNotMatch(sql,/LIMIT|updated_at|state\s*=/);
    return {rows:[...latest,history]};
   }} as unknown as pg.Pool;
   const response=await GET(new Request('http://localhost'),{params:Promise.resolve({id:'42'})});
   assert.deepEqual((await response.json()).knowledgeRequests,latest);
  }
  assert.deepEqual(latestKnowledgeRequest([]),[]);
 }finally{global.__evalPgPool=old;}
});
test('GET stale observation uses latest activity, includes prepared and never invents failure',async()=>{
 const old=global.__evalPgPool;
 const ancient=new Date(Date.now()-600000).toISOString(), recent=new Date().toISOString();
 global.__evalPgPool={query:async(sql:string)=>({rows:sql.includes('SELECT * FROM')?[
  {request_id:'old',state:'preparing',created_at:ancient,updated_at:ancient,failure_stage:null},
  {request_id:'old',state:'sent',created_at:ancient,updated_at:recent,failure_stage:null},
  {request_id:'old',state:'prepared',created_at:ancient,updated_at:ancient,failure_stage:null},
 ]:[]})} as unknown as pg.Pool;
 try{
  const response=await GET(new Request('http://localhost/api/task-items/761/ai-labels'),{params:Promise.resolve({id:'761'})});
  const data=await response.json();
  assert.equal(data.knowledgeRequests[0].state,'preparing');
  assert.equal(data.knowledgeRequests[0].stale,true);
  assert.equal(data.knowledgeRequests[0].failure_stage,null);
  assert.equal(data.knowledgeRequests[1].stale,undefined);
  assert.equal(data.knowledgeRequests[2].stale,true);
 }finally{global.__evalPgPool=old;}
});
test('explicit execution deadline proves timeout; historical age alone does not',async()=>{
 const old=global.__evalPgPool;
 global.__evalPgPool={query:async(sql:string)=>({rows:sql.includes('SELECT * FROM')?[{request_id:'new',state:'scoring',execution_deadline:new Date(Date.now()-1000).toISOString()},{request_id:'new',state:'preparing',created_at:new Date(0).toISOString()}]:[]})} as unknown as pg.Pool;
 try{const data=await (await GET(new Request('http://localhost'),{params:Promise.resolve({id:'42'})})).json();assert.equal(data.knowledgeRequests[0].failure_stage,'timeout:scoring');assert.equal(data.knowledgeRequests[0].persisted_state,'scoring');assert.equal(data.knowledgeRequests[1].state,'preparing');}finally{global.__evalPgPool=old;}
});
test('audit failure blocks model and independently retries failed-state write',async()=>{
 const old=global.__evalPgPool;let writes=0,called=0;
 global.__evalPgPool={query:async()=>{writes++;if(writes===1)throw Error('storage unavailable');return {rows:[]};}} as unknown as pg.Pool;
 try{await assert.rejects(annotationWithKnowledge({requestId:randomUUID(),itemId:42,sessionId:7,modelId:'mock',rules:[{name:'R',prompt:'original',description:''}],system:'original',userMessage:'x',transcript:'x',rank:async()=>{called++;return '[]';},run:async()=>{called++;return '[]';}}));assert.equal(called,0);assert.equal(writes,2);}finally{global.__evalPgPool=old;}
});
const entry=(id:number,extra:object={}):Entry=>({id:String(id),enabled:true,case_type:'negative',rule_names:['R'],sources:[],question:'问',answer:'错误行为',error_reason:'错误原因',...extra});
test('all >50 enabled positive/negative candidates, semantic relevance, rule isolation and empty retrieval',async()=>{
 const entries=Array.from({length:65},(_,i)=>entry(i,{case_type:i%2?'positive':'negative'}));
 entries.push(entry(99,{enabled:false}),entry(100,{rule_names:['other']}));
 const seen:string[]=[];
 const rank=async(p:string)=>JSON.stringify(JSON.parse(p).candidates.map((e:Entry)=>{seen.push(e.id);return {id:e.id,score:e.id==='64'?0.95:0.1,reason:'意图及适用条件'};}));
 assert.deepEqual((await retrieve(entries,'R',{intent:'区别于标题的意图'},rank)).map(r=>r.entry.id),['64']);
 assert.equal(seen.length,65);assert.ok(!seen.includes('99')&&!seen.includes('100'));
 assert.deepEqual(await retrieve(entries,'R',{},async p=>JSON.stringify(JSON.parse(p).candidates.map((e:Entry)=>({id:e.id,score:0,reason:'不同业务'})))),[]);
});
test('scoring batches run with concurrency two without losing coverage',async()=>{
 let active=0,peak=0,calls=0;
 await retrieve(Array.from({length:37},(_,i)=>entry(i)),'R',{},async p=>{
  calls++;active++;peak=Math.max(peak,active);await new Promise(resolve=>setTimeout(resolve,5));active--;
  return JSON.stringify(JSON.parse(p).candidates.map((e:Entry)=>({id:e.id,score:0,reason:'none'})));
 });
 assert.equal(calls,4);assert.equal(peak,2);assert.equal(active,0);
});
test('scoring failure stops dispatch and drains in-flight scoring before rejection',async()=>{
 let calls=0,drained=false;
 let release!:()=>void;
 const gate=new Promise<void>(resolve=>{release=resolve;});
 const pending=retrieve(Array.from({length:49},(_,i)=>entry(i)),'R',{},async p=>{
  calls++;
  if(calls===1){await Promise.resolve();throw Error('ranking failure');}
  await gate;drained=true;
  return JSON.stringify(JSON.parse(p).candidates.map((e:Entry)=>({id:e.id,score:0,reason:'none'})));
 });
 let settled=false;const observed=assert.rejects(pending,/ranking failure/).then(()=>{settled=true;});
 await new Promise(resolve=>setTimeout(resolve,10));
 assert.equal(settled,false);assert.equal(calls,2);
 release();await observed;assert.equal(drained,true);assert.equal(calls,2);
});
test('same-session across task, nested legacy conclusion and multi-source exclusion; real history fallback',()=>{
 for(const source of [{sessionId:7},{conclusion:{session_id:'7',task_item_id:99}},{sourceSessionId:7},{taskItemId:42},{source_task_item_id:42}]) assert.equal(fromCurrentSession(entry(1,{sources:[{sessionId:8},source]}),7,['42'],'无关'),true);
 const history=[{text:'用户明确表示不知道收款方具体是谁'},{content:'助手仍然继续推进付款操作未核实'}];
 assert.equal(fromCurrentSession(entry(1,{history}),7,[],history.map(t=>t.text??t.content).join('')),true);
 assert.equal(fromCurrentSession(entry(1,{sources:[{sessionId:8}]}),7,['42'],'其他通话'),false);
});
test('ranking rejects incomplete, duplicate and forged IDs; budget is bounded',async()=>{
 for(const raw of [[],[{id:2,score:1,reason:'x'}],[{id:1,score:2,reason:'x'}]]) await assert.rejects(retrieve([entry(1)],'R',{},async()=>JSON.stringify(raw)));
 const refs=await retrieve(Array.from({length:8},(_,i)=>entry(i)),'R',{},async p=>JSON.stringify(JSON.parse(p).candidates.map((e:Entry)=>({id:e.id,score:1,reason:'match'}))));assert.equal(refs.length,3);
});
test('actual POST model-runner boundary receives independent module, unchanged rule prompt, persists exact refs and GET empty states',async()=>{
 const old=global.__evalPgPool, oldRank=annotationModelRunner.rank,oldRun=annotationModelRunner.annotate;
 const writes:{sql:string;args:unknown[]}[]=[];let called=0;
 const client={query:async(sql:string,args:unknown[]=[])=>{writes.push({sql,args});if(sql.includes("state='completed'"))return {rows:[{id:'audit'}]};if(sql.includes('SELECT status'))return {rows:[{status:'pending'}]};return {rows:[],rowCount:1};},release(){}};
 global.__evalPgPool={query:async(sql:string,args:unknown[]=[])=>{
  writes.push({sql,args});
  if(sql.includes('SELECT id, session_id'))return {rows:[{id:42,sessionId:7,status:'pending'}]};
  if(sql.includes('count(*)'))return {rows:[{n:'0'}]};
  if(sql.includes('SELECT name, description'))return {rows:[{name:'R',description:'说明',prompt:'ORIGINAL_RULE_PROMPT'},{name:'EMPTY',description:'',prompt:'UNCHANGED_EMPTY_RULE'}]};
  if(sql.includes('SELECT turn_index'))return {rows:[{turnIndex:1,role:'user',text:'真正意图'},{turnIndex:2,role:'assistant',text:'错误行为'}]};
  if(sql.includes('SELECT k.*'))return {rows:[...Array.from({length:65},(_,i)=>entry(i,{case_type:i%2?'positive':'negative'})).filter(e=>e.id!=='61'),entry(61,{sources:[{conclusion:{session_id:7}}]})]};
  if(sql.includes('SELECT id FROM'))return {rows:[{id:'42'},{id:'99'}]};
  if(sql.includes('WHERE task_item_id=$1 ORDER BY MIN(created_at)'))return {rows:[{state:'completed',references_snapshot:[],empty_reason:'No eligible reference'}]};
  return {rows:[]};
 },connect:async()=>client} as unknown as pg.Pool;
 annotationModelRunner.rank=async p=>JSON.stringify(JSON.parse(p.prompt as string).candidates.map((e:Entry)=>({id:e.id,score:e.id.endsWith(':60')?0.95:0,reason:'意图相关'})));
 annotationModelRunner.annotate=async p=>{called++;assert.match(p.system as string,/ORIGINAL_RULE_PROMPT/);assert.match(p.system as string,/UNCHANGED_EMPTY_RULE/);assert.match(p.system as string,/独立动态知识参考模块/);assert.match(p.system as string,/incorrectBehavior/);assert.doesNotMatch(p.system as string,/"id":"61"/);return '[]';};
 try{
  const res=await POST(new Request('http://localhost/api/task-items/42/ai-labels',{method:'POST',body:'{}'}),{params:Promise.resolve({id:'42'})});assert.equal(res.status,200);assert.equal(called,1);
  const prepared=writes.filter(w=>w.sql.includes("state='prepared'"));assert.equal(prepared.length,2);assert.equal(JSON.parse(prepared[0].args[2] as string)[0].entry.id,'60');assert.deepEqual(JSON.parse(prepared[1].args[2] as string),[]);
  assert.ok(writes.findIndex(w=>w.sql.includes("state='completed'"))>writes.findIndex(w=>w.sql.includes("DELETE FROM vbe44tzkgsjg_ai_labels")));
  assert.ok(writes.findIndex(w=>w.sql==='COMMIT')>writes.findIndex(w=>w.sql.includes("state='completed'")));
  assert.ok(writes.some(w=>w.sql.includes("state='sent'")&&String(w.args[1]).length===64));assert.ok(writes.some(w=>w.sql.includes("state='completed'")));
  writes.length=0;
  annotationModelRunner.annotate=async()=> 'invalid';
  const invalid=await POST(new Request('http://localhost',{method:'POST',body:'{}'}),{params:Promise.resolve({id:'42'})});
  assert.equal(invalid.status,502);assert.ok(writes.some(w=>w.sql.includes("state='failed'")));assert.ok(!writes.some(w=>w.sql.includes("state='completed'")));
  const get=await GET(new Request('http://localhost'),{params:Promise.resolve({id:'42'})});assert.equal((await get.json()).knowledgeRequests[0].references_snapshot.length,0);
 }finally{global.__evalPgPool=old;annotationModelRunner.rank=oldRank;annotationModelRunner.annotate=oldRun;}
});
test('parallel rule requests keep identity; preparation and runner failure stages are independently persisted',async()=>{
 const old=global.__evalPgPool;const writes:{sql:string;args:unknown[]}[]=[];
 global.__evalPgPool={query:async(sql:string,args:unknown[]=[])=>{writes.push({sql,args});return {rows:sql.includes('SELECT k.*')?[entry(1)]:[]};}} as unknown as pg.Pool;
 const args={itemId:42,sessionId:7,modelId:'model',rules:[{name:'R',prompt:'original',description:''}],system:'original',userMessage:'context',transcript:'context'};
 try{
  const prep=randomUUID();await assert.rejects(annotationWithKnowledge({...args,requestId:prep,rank:async()=>{throw Error('ranking failed');},run:async()=>''}));
  const sent=randomUUID();await assert.rejects(annotationWithKnowledge({...args,requestId:sent,rank:async()=>JSON.stringify([{id:'0:1',score:0,reason:'none'}]),run:async()=>{throw Error('runner failed');}}));
  assert.ok(writes.some(w=>w.args[0]===prep&&w.args[1]==='scoring'));assert.ok(writes.some(w=>w.args[0]===sent&&w.args[1]==='sent'));
  const ids=[randomUUID(),randomUUID()];await Promise.all(ids.map(requestId=>annotationWithKnowledge({...args,requestId,rank:async()=>JSON.stringify([{id:'0:1',score:0,reason:'none'}]),run:async()=>''})));
  for(const id of ids){assert.equal(writes.filter(w=>w.args[0]===id&&w.sql.includes("state='completed'")).length,0);assert.equal(writes.filter(w=>w.args[0]===id&&w.sql.includes("state='validating'")).length,1);}
 }finally{global.__evalPgPool=old;}
});
