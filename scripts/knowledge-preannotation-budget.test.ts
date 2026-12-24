import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import type pg from 'pg';
import {annotationWithKnowledge,type Entry} from '../lib/knowledge-preannotation';
test('batched semantic pairs keep scores rule-isolated and final global reference budget is enforced',async()=>{
 const old=global.__evalPgPool;const prepared:{rule:string;refs:any[];module:string}[]=[];
 const entries:Entry[]=Array.from({length:8},(_,i)=>({id:String(i),enabled:true,case_type:'positive',rule_names:[],sources:[],question:'场景',answer:'正确条件'.repeat(700)}));
 global.__evalPgPool={query:async(sql:string,args:unknown[]=[])=>{if(sql.includes("state='prepared'"))prepared.push({rule:String(args[1]),refs:JSON.parse(String(args[2])),module:String(args[4])});return {rows:sql.includes('SELECT k.*')?entries:[]};}} as unknown as pg.Pool;
 let calls=0;let sent='';
 try{
  await annotationWithKnowledge({requestId:randomUUID(),itemId:1,sessionId:999,modelId:'model',rules:['R','UNRELATED','THIRD'].map(name=>({name,prompt:`original ${name}`,description:''})),system:'unchanged',userMessage:'different context',transcript:'different context',rank:async prompt=>{calls++;const input=JSON.parse(prompt);assert.ok(input.candidates.every((e:any)=>e.applicableRule?.name));return JSON.stringify(input.candidates.map((e:any)=>({id:e.id,score:e.applicableRule.name==='UNRELATED'?0:0.95,reason:'semantic applicability'})));},run:async system=>{sent=system;return '[]';}});
  assert.equal(calls,2);assert.equal(prepared.length,3);assert.equal(prepared[1].refs.length,0);assert.ok(prepared[0].refs.length>0);
  const referenceChars=prepared.flatMap(r=>r.refs).reduce((n,r)=>n+JSON.stringify(r.entry.answer).length,0);assert.ok(referenceChars<=16000);
  for(const r of prepared)assert.ok(sent.includes(r.module));assert.ok(sent.startsWith('unchanged'));
 }finally{global.__evalPgPool=old;}
});
