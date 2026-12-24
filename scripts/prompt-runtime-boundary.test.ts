import { annotationRankingPayloads, rankingPayloads, type Entry } from '../lib/knowledge-preannotation';
import test from 'node:test';
test('preview and execution share exact pair IDs, rule eligibility, payload stripping and chunk windows',()=>{
 const entries=Array.from({length:13},(_,i)=>({id:String(i),rule_names:['A'],sources:[{privateSource:true}],enabled:true,case_type:'negative'})) as Entry[];
 const rules=[{name:'A',description:'desc',prompt:'authority'},{name:'B',description:'',prompt:''}];
 const batches=annotationRankingPayloads(entries,rules,'conversation');
 assert.equal(batches.length,2);
 assert.deepEqual(batches.map(b=>b.chunk.length),[12,1]);
 const first=JSON.parse(batches[0].prompt);
 assert.equal(first.context.conversation,'conversation');
 assert.equal(first.candidates[0].id,'0:0');
 assert.equal(first.candidates[0].applicableRule.prompt,'authority');
 assert.equal(first.candidates[0].sources,undefined);
 assert.equal(first.candidates[0].originalEntry,undefined);
 assert.equal(first.candidates[0].score,undefined);
 assert.equal(annotationRankingPayloads([],rules,'conversation').length,0);
 assert.throws(()=>rankingPayloads(entries,'A','x'.repeat(70000)),/safe window/);
 const large=entries.map(e=>({...e,answer:'x'.repeat(35000)}));
 assert.equal(annotationRankingPayloads(large,rules,'conversation').length,13);
});
import assert from 'node:assert/strict';
import {POST as previewPost} from '../app/api/prompt-configuration/route';
import {createSessionToken,SESSION_COOKIE} from '../lib/auth';
import {PROMPTS} from '../lib/prompt-registry';
import {annotationModelRunner} from '../lib/annotation-model-runner';
import {POST} from '../app/api/task-items/[id]/ai-labels/route';
test('preview POST is read-only, separates ranking from blocked annotation, uses saved turns and never invokes models',async()=>{
 const old=global.__evalPgPool,rank=annotationModelRunner.rank,annotate=annotationModelRunner.annotate;
 global.__evalPgPool={query:async(sql:string)=>{
  assert.match(sql,/^SELECT/);
  if(sql.includes('SELECT role'))return {rows:[{role:'admin'}]};
  if(sql.includes('SELECT name, description'))return {rows:[{name:'REAL_RULE',description:'',prompt:'REAL_AUTHORITY'}]};
  if(sql.includes('SELECT turn_index'))return {rows:[{turnIndex:2,role:'assistant',text:'SAVED_TURN'}]};
  if(sql.includes('SELECT k.*'))return {rows:[{id:'8',rule_names:['REAL_RULE'],sources:[],case_type:'negative',enabled:true}]};
  return {rows:[]};
 }} as any;
 annotationModelRunner.rank=annotationModelRunner.annotate=async()=>{throw Error('forbidden model call');};
 try{
  for(const input of [{transcript:'CUSTOM_SIMULATION'},{sessionId:7}]){
   const response=await previewPost(new Request('http://offline.invalid/api/prompt-configuration',{method:'POST',headers:{cookie:`${SESSION_COOKIE}=${createSessionToken('offline-admin')}`},body:JSON.stringify({action:'preview',key:'annotation.base',content:PROMPTS.find(p=>p.key==='annotation.base')!.defaultContent,...input})}));
   assert.equal(response.status,200);
   const data=JSON.parse((await response.json()).rendered);
   assert.equal(data.modelCallsMade,0);assert.equal(data.references,'pending_scoring');
   assert.equal(data.rankingCalls.length,1);assert.equal(data.callCount.successfulExecution,2);
   assert.equal(data.annotationCall.status,'blocked_pending_scoring');
   assert.match(data.annotationCall.systemBeforeKnowledge,/REAL_AUTHORITY/);
   assert.match(data.annotationCall.user,input.sessionId?/2\. AI: SAVED_TURN/:/CUSTOM_SIMULATION/);
  }
 }finally{global.__evalPgPool=old;annotationModelRunner.rank=rank;annotationModelRunner.annotate=annotate;}
});
test('full preview defaults to saved templates without reading sessions or candidates or calling models',async()=>{
 const old=global.__evalPgPool,rank=annotationModelRunner.rank,annotate=annotationModelRunner.annotate;
 global.__evalPgPool={query:async(sql:string)=>{
  assert.match(sql,/^SELECT/);
  assert.ok(!sql.includes('SELECT turn_index')&&!sql.includes('SELECT k.*'));
  if(sql.includes('SELECT role'))return {rows:[{role:'admin'}]};
  if(sql.includes('SELECT name, description')){assert.match(sql,/ai_enabled = true/);return {rows:[{name:'SAVED',description:'',prompt:'SAVED_RULE'}]};}
  if(sql.includes('FROM vbe44tzkgsjg_prompt_heads'))return {rows:[{key:'annotation.base',version:9,content:'SAVED_BASE'}]};
  return {rows:[]};
 }} as any;
 annotationModelRunner.rank=annotationModelRunner.annotate=async()=>{throw Error('forbidden model call');};
 try{
  const response=await previewPost(new Request('http://offline.invalid/api/prompt-configuration',{method:'POST',headers:{cookie:`${SESSION_COOKIE}=${createSessionToken('offline-admin')}`},body:JSON.stringify({action:'full-preview',content:'IGNORED_DRAFT'})}));
  assert.equal(response.status,200);
  const {preview}=await response.json();
  assert.equal(preview.modelCallsMade,0);assert.equal(preview.calls.length,6);
  assert.match(preview.calls[0].messages[0].text,/SAVED_BASE/);
  assert.match(preview.calls[0].messages[0].text,/SAVED_RULE/);
  assert.ok(!JSON.stringify(preview).includes('IGNORED_DRAFT'));
 }finally{global.__evalPgPool=old;annotationModelRunner.rank=rank;annotationModelRunner.annotate=annotate;}
});
test('actual annotation POST reads new saved config at model boundary; one consistent snapshot; next request sees next version',async()=>{
 const old=global.__evalPgPool,rank=annotationModelRunner.rank,annotate=annotationModelRunner.annotate;
 let reads=0,current='FIRST',calls=0;
 const client={query:async(sql:string)=>{
   if(sql.includes('SELECT status')) return {rows:[{status:'pending'}],rowCount:1};
   if(sql.includes("SET state='completed'") && sql.includes("state='saving' AND execution_deadline>clock_timestamp() RETURNING id"))
     return {rows:[{id:'a'},{id:'b'}],rowCount:2};
   return {rows:[],rowCount:1};
 },release(){}};
 global.__evalPgPool={query:async(sql:string)=>{
  if(sql.includes('FROM vbe44tzkgsjg_prompt_heads')){reads++;return {rows:[{key:'annotation.base',version:1,content:current}]};}
  if(sql.includes('SELECT id, session_id'))return {rows:[{id:42,sessionId:7,status:'pending'}]};
  if(sql.includes('count(*)'))return {rows:[{n:'0'}]};
  if(sql.includes('SELECT name, description'))return {rows:[{name:'RULE_A',description:'',prompt:'DB_AUTHORITY_A'},{name:'RULE_B',description:'',prompt:'DB_AUTHORITY_B'}]};
  if(sql.includes('SELECT turn_index'))return {rows:[{turnIndex:1,role:'user',text:'{{basePrompt}} untrusted placeholder'}]};
  return {rows:[]};
 },connect:async()=>client} as any;
 annotationModelRunner.rank=async()=>{throw Error('no candidate: ranking must not be called');};
 annotationModelRunner.annotate=async request=>{calls++;assert.ok(String(request.system).startsWith(calls===1?'FIRST':'SECOND'));assert.match(String(request.system),/DB_AUTHORITY_A/);assert.match(String(request.system),/DB_AUTHORITY_B/);assert.match(String(request.prompt),/\{\{basePrompt\}\}/);current='SECOND';return '[]';};
 try{for(let i=0;i<2;i++){const response=await POST(new Request('http://offline.invalid/api/task-items/42/ai-labels',{method:'POST',body:'{}'}),{params:Promise.resolve({id:'42'})});assert.equal(response.status,200);}assert.equal(reads,2);assert.equal(calls,2);}
 finally{global.__evalPgPool=old;annotationModelRunner.rank=rank;annotationModelRunner.annotate=annotate;}
});
