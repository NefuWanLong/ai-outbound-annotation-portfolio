import test from 'node:test';
import assert from 'node:assert/strict';
import type {Pool} from 'pg';
import {validateGroups, type Source, type Group} from '../lib/knowledge-extraction-core';
import {maintain,screenCandidates} from '../lib/knowledge-maintenance';
const g={title:'拒绝后继续营销',scenario:'用户明确拒绝继续电话营销',intent:'用户明确要求停止电话营销',essence:'用户明确拒绝后仍然继续电话营销',reason:'用户明确拒绝后仍然继续电话营销',suggestion:'立即停止电话营销并礼貌结束',sourceIds:[1],representativeId:1};
const source={id:1,userExpression:'用户明确要求停止电话营销',actualReply:'用户明确拒绝后仍然继续电话营销',rules:[{name:'停止营销'}],history:[]};
const row={id:'7',question:source.userExpression,answer:source.actualReply,error_reason:g.reason,correct_answer:g.suggestion,rule_names:['停止营销'],case_type:'negative',ai_owned:true,human_protected:false,enabled:true,revision:1};
async function run(rows:Record<string,unknown>[],matcher:Parameters<typeof maintain>[2],changed=false,input:{source:Source;group:Group}={source,group:g}){
 const writes:{sql:string;args:any[]}[]=[];let reads=0;
 const c={async query(sql:string,args:any[]=[]){
  if(sql.startsWith('SELECT * FROM')&&sql.includes("status='completed'"))return {rows:[{snapshot:[input.source],result:[input.group]}],rowCount:1};
  if(sql.startsWith('SELECT k.*'))return {rows:changed&&++reads>1?[...rows,{...row,id:'99'}]:rows,rowCount:rows.length};
  if(sql.startsWith('INSERT')||sql.startsWith('UPDATE'))writes.push({sql,args});
  if(sql.startsWith('INSERT INTO vbe44tzkgsjg_knowledge_entries'))return {rows:[{id:'9'}],rowCount:1};
  return {rows:[],rowCount:sql.startsWith('UPDATE')?1:0};
 },release(){}};
 global.__evalPgPool={connect:async()=>c} as unknown as Pool;
 try{await maintain(1,'mock',matcher);}catch(e){
  assert.ok(!writes.some(w=>w.sql.startsWith('INSERT')||w.sql.startsWith('UPDATE vbe44tzkgsjg_knowledge_entries')),'failed item must have no business writes');
  throw e;
 }finally{delete global.__evalPgPool;}
 return writes;
}
test('positive真实函数入库类型/QA/拒绝来源；negative不跨类型归并',async()=>{
 const s:Source={...source,id:-2,caseType:'positive',conclusion:{feedbackAction:'dismiss',aiLabelId:2,reviewedBy:'human',reviewedAt:'now'}};
 const group:Group={...g,caseType:'positive',sourceIds:[-2],representativeId:-2};
 const writes=await run([row],async()=>{throw Error('different type must not call AI');},false,{source:s,group});
 const insert=writes.find(w=>w.sql.startsWith('INSERT INTO vbe44tzkgsjg_knowledge_entries'))!;
 assert.equal(insert.args[6],'positive');assert.equal(insert.args[0],s.userExpression);assert.equal(insert.args[1],s.actualReply);assert.equal(insert.args[4],'');
 const evidence=writes.find(w=>w.sql.includes('_sources('))!;assert.equal(evidence.args[2],-2);assert.deepEqual(JSON.parse(evidence.args[4]).conclusion,s.conclusion);
 const pg={...row,case_type:'positive',error_reason:validateGroups([group],[-2],[s])[0].reason};
 for(const protection of [{},{human_protected:true},{ai_owned:false},{enabled:false}]){
  const result=await run([{...pg,...protection}],async()=>{throw Error('exact positive no AI');},false,{source:s,group});
  assert.equal(result.find(w=>w.sql.includes('_processing('))?.args[2],Object.keys(protection).length?'protected':'duplicate');
  assert.ok(!result.some(w=>w.sql.includes('INSERT INTO vbe44tzkgsjg_knowledge_entries')||w.sql.includes('UPDATE vbe44tzkgsjg_knowledge_entries')));
 }
 assert.equal(screenCandidates(g,source,['停止营销'],[pg]).suspects.length,0);
 const negative=await run([],async()=>{throw Error('AI forbidden');});assert.equal(negative.find(w=>w.sql.startsWith('INSERT INTO vbe44tzkgsjg_knowledge_entries'))?.args[6],'negative');
});
test('exact duplicate zero AI supplements sources',async()=>{
 const writes=await run([{...row,correct_answer:'历史建议不同也不影响指纹'}],async()=>{throw Error('AI forbidden');});
 assert.ok(writes.some(w=>w.sql.includes('_sources(')));
 assert.equal(writes.find(w=>w.sql.includes('_processing('))?.args[2],'duplicate');
 assert.ok(!writes.some(w=>w.sql.includes('UPDATE vbe44tzkgsjg_knowledge_entries')||w.sql.includes('INSERT INTO vbe44tzkgsjg_knowledge_entries')));
});
test('obvious new zero AI',async()=>{const writes=await run([],async()=>{throw Error('AI forbidden');});assert.equal(writes.find(w=>w.sql.includes('_processing('))?.args[2],'new');});
test('paraphrase only screened candidates sent to AI; unrelated and different rule excluded',async()=>{
 const suspect={...row,question:row.question+'谢谢',error_reason:g.reason+'推销',correct_answer:'请结束通话'};
 let calls=0;const writes=await run([suspect,{...row,id:'8',rule_names:['其他规则']},{...row,id:'10',question:'办理信用卡额度调整申请',error_reason:'金融身份认证资料不足'}],async(_,candidates)=>{calls++;assert.deepEqual(candidates.map(c=>c.id),['7']);return [{id:7,relation:'similar'}];});
 assert.equal(calls,1);assert.equal(writes.find(w=>w.sql.includes('_processing('))?.args[2],'updated');
});
for(const protection of [{enabled:false},{human_protected:true},{ai_owned:false}])test('manual/hidden duplicate protected '+JSON.stringify(protection),async()=>{const writes=await run([{...row,...protection}],async()=>{throw Error('AI forbidden');});assert.equal(writes.find(w=>w.sql.includes('_processing('))?.args[2],'protected');assert.ok(!writes.some(w=>w.sql.startsWith('UPDATE vbe44tzkgsjg_knowledge_entries')));});
test('hidden suspect cannot be ignored',async()=>{const writes=await run([{...row,enabled:false,correct_answer:'其他处理'}],async()=>[{id:7,relation:'similar'}]);assert.equal(writes.find(w=>w.sql.includes('_processing('))?.args[2],'protected');});
test('short generic labels do not retrieve whole library',()=>{const short={...g,scenario:'营销',intent:'拒绝',essence:'错误',reason:'错误'};assert.equal(screenCandidates(short,{id:1},['停止营销'],[{...row,question:'拒绝',error_reason:'错误'}]).suspects.length,0);});
test('gateway failure stops without writes and explicit retry succeeds',async()=>{const suspect={...row,error_reason:g.reason+'继续推销'};let calls=0;await assert.rejects(run([suspect],async()=>{calls++;throw Error('offline gateway failure');}),/offline gateway/);assert.equal(calls,1);const writes=await run([suspect],async()=>[{id:7,relation:'duplicate'}]);assert.equal(writes.find(w=>w.sql.includes('_processing('))?.args[2],'duplicate');});
test('concurrent candidate change revalidated before business write',async()=>{await assert.rejects(run([row],async()=>{throw Error('AI forbidden');},true),/Knowledge changed/);});
test('candidate overflow fails closed rather than dropping hidden candidates',()=>{assert.throws(()=>screenCandidates(g,source,['停止营销'],Array.from({length:9},(_,i)=>({...row,id:i,error_reason:g.reason+'继续推销',enabled:i!==8}))),/manual review/);});
