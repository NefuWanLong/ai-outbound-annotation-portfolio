import {test} from 'node:test';
import assert from 'node:assert/strict';
import type pg from 'pg';
import {readFileSync} from 'node:fs';
const mergeGroup = (id:number, text='用户明确要求停止电话联系但仍继续推销'):Group => ({title:'事实',scenario:text,intent:text,essence:text,reason:text,sourceIds:[id],representativeId:id});
const mergeSources = (n:number):Source[] => Array.from({length:n},(_,i)=>({id:i+1,rules:[{name:'完整规则A'},{name:'完整规则B'}],userExpression:'真实用户表达',actualReply:'真实外呼回复'}));
async function finishMerge(groups:Group[],sources:Source[],run:(p:unknown)=>Promise<unknown>){let result:Group[]|MergeCheckpoint|null=null;do{result=await selectiveMergeStep([groups],result as MergeCheckpoint|null,sources,run);}while(!Array.isArray(result));return result;}
test('最终归并确定重复零AI合并来源并保留真实代表',async()=>{
 let calls=0;const sources=mergeSources(2);const result=await finishMerge([mergeGroup(1),mergeGroup(2)],sources,async()=>{calls++;throw Error('unexpected');});assert.equal(calls,0);assert.deepEqual(result[0].sourceIds,[1,2]);assert.equal(hydrate(result,sources)[0].representative.actualReply,'真实外呼回复');
});
test('最终归并不同规则及明显不同摘要零AI',async()=>{
 const sources=mergeSources(3);sources[1].rules=[{name:'另一个规则'}];let calls=0;
 const result=await finishMerge([mergeGroup(1),mergeGroup(2),mergeGroup(3,'配送订单地址信息完全不正确')],sources,async()=>{calls++;return [];});assert.equal(calls,0);assert.equal(result.length,3);
});
test('疑似才AI显式规则，失败后成功步骤复用，无全局AI收尾',async()=>{
 const sources=mergeSources(3),groups=[mergeGroup(1),mergeGroup(2,'用户明确要求停止电话联系但仍继续推销产品'),mergeGroup(3,'配送订单地址信息完全不正确')];
 const state=await selectiveMergeStep([groups],null,sources,async()=>{throw Error('unexpected');});assert.ok(!Array.isArray(state));
 await assert.rejects(()=>selectiveMergeStep([groups],state as MergeCheckpoint,sources,async()=>{throw Error('gateway secret');}));
 let calls=0;const next=await selectiveMergeStep([groups],state as MergeCheckpoint,sources,async(p)=>{calls++;const payload=p as {scope:{rules:string[]};groups:Group[]};assert.deepEqual(payload.scope.rules,['完整规则A','完整规则B']);assert.equal(payload.groups.length,2);return [{...payload.groups[0],sourceIds:[1,2]}];});
 const result=await selectiveMergeStep([groups],next as MergeCheckpoint,sources,async()=>{throw Error('no global finishing AI');});assert.ok(Array.isArray(result));assert.equal(calls,1);assert.deepEqual((result as Group[]).flatMap(g=>g.sourceIds),[1,2,3]);
});
test('旧检查点完整来源迁移，错误引用拒绝且错误不泄漏凭证',async()=>{
 const sources=mergeSources(2),groups=[mergeGroup(1),mergeGroup(2)];
 const old:MergeCheckpoint={phase:'merge_checkpoint',input:groups,offset:1,output:[groups[0]]};
 const state=await selectiveMergeStep([groups],old,sources,async()=>[]);assert.equal((state as MergeCheckpoint).version,2);
 for(const output of [[],[groups[0],groups[0]],[{...groups[0],sourceIds:[999],representativeId:999}]])await assert.rejects(()=>selectiveMergeStep([groups],{...old,output},sources,async()=>[]));
 assert.doesNotMatch(extractionFailure(Error('gateway https://credential:secret@host')),/secret|credential|host/);
 assert.match(extractionFailure(new SyntaxError('secret')),/JSON/);
});
test('最终归并第9个疑似候选明确拒绝，不静默遗漏',async()=>{
 const sources=mergeSources(10), groups=sources.map(s=>mergeGroup(s.id,`用户明确要求停止电话联系但仍继续推销产品${s.id}`));let calls=0;
 await assert.rejects(()=>selectiveMergeStep([groups],{phase:'merge_checkpoint',version:2,input:groups,offset:9,output:groups.slice(0,9)},sources,async()=>{calls++;return [];}),/Too many/);assert.equal(calls,0);
});
test('最终归并正反例严格隔离零AI',async()=>{
 const sources=mergeSources(2);sources[1]={...sources[1],caseType:'positive',conclusion:{feedbackAction:'dismiss',aiLabelId:2,reviewedBy:'human',reviewedAt:'now'}};
 const groups=[mergeGroup(1),{...mergeGroup(2),caseType:'positive' as const}];let calls=0;
 const result=await finishMerge(groups,sources,async()=>{calls++;return [];});assert.equal(calls,0);assert.equal(result.length,2);
});
for(const mode of ['omitted','duplicate','forged','scope'] as const)test(`最终疑似AI ${mode}引用拒绝且不修改成功检查点`,async()=>{
 const sources=mergeSources(2),groups=[mergeGroup(1),mergeGroup(2,'用户明确要求停止电话联系但仍继续推销产品')];
 const state:MergeCheckpoint={phase:'merge_checkpoint',version:2,input:groups,offset:1,output:[groups[0]]};const before=structuredClone(state);
 await assert.rejects(()=>selectiveMergeStep([groups],state,sources,async()=>mode==='omitted'?[groups[0]]:mode==='duplicate'?[groups[0],groups[0]]:mode==='forged'?[{...groups[0],sourceIds:[999],representativeId:999}]:[{...groups[0],caseType:'positive',sourceIds:[1,2]}]));assert.deepEqual(state,before);
});
test('人工有效状态精确区分提交、通过、确认补标与草稿待审驳回',()=>{
 const base:HumanValidity={status:'approved',needsReview:false,submittedAt:'now'};
 assert.equal(humanSourceEligible(base),true);
 for(const status of ['pending','in_progress','pending_review','rejected'])assert.equal(humanSourceEligible({...base,status}),false);
 assert.equal(humanSourceEligible({...base,submittedAt:null}),false);
 assert.equal(humanSourceEligible({...base,reviewDecision:'rejected'}),false);
 assert.equal(humanSourceEligible({...base,needsReview:true}),false);
 assert.equal(humanSourceEligible({...base,needsReview:true,auditStatus:'audited',reviewDecision:'approved'}),true);
 const missed:HumanValidity={...base,needsReview:true,status:'rejected',auditStatus:'audited',reviewDecision:'rejected',missed:true,reviewReason:'漏标（审查人标记）',reviewedBy:'human',reviewedAt:'now',latestDecision:'missed'};
 assert.equal(humanSourceEligible(missed),true);assert.equal(humanSourceEligible({...missed,latestDecision:'rejected'}),false);
 assert.equal(humanSourceEligible(missed,true),false);
 assert.equal(humanSourceEligible({...base,rejectNote:'原始数据无效'}),false);
});
test('真实QA正反例及规则隔离，历史默认反例，不伪造拒绝原因或来源',()=>{
 const sources:Source[]=[{id:1,rules:[{name:'A'}],actualReply:'真实最终回答',conclusion:{comment:'修改后的最终人工问题'}},
 {id:-2,caseType:'positive',rules:[{name:'B'}],actualReply:'真实最终回答',userExpression:'真实用户问题',conclusion:{feedbackAction:'dismiss',aiLabelId:2,reviewedBy:'human',reviewedAt:'now'}}];
 const n={title:'t',scenario:'s',intent:'i',essence:'e',reason:'最终人工问题',sourceIds:[1],representativeId:1};
 const p={...n,caseType:'positive' as const,reason:'AI臆造拒绝原因',sourceIds:[-2],representativeId:-2};
 const result=hydrate([n,p],sources);assert.equal(result[0].representative.actualReply,'真实最终回答');assert.equal(result[1].representative.userExpression,'真实用户问题');
 assert.match(result[1].reason,/规则「B」/);assert.doesNotMatch(result[1].reason,/AI臆造/);
 assert.throws(()=>hydrate([{...p,sourceIds:[1,-2]}],sources),/Mixed/);
 assert.throws(()=>hydrate([{...n,sourceIds:[1,-2]}],sources),/Mixed/);
 assert.throws(()=>hydrate([n,p],[sources[0],{...sources[1],conclusion:{feedbackAction:'suggested'}}]),/evidence/);
 assert.throws(()=>hydrate([n,{...p,sourceIds:[-9],representativeId:-9}],sources));
 assert.throws(()=>hydrate([{...n,sourceIds:[1,3]}],[sources[0],{id:3,rules:[{name:'C'}]}]),/Mixed/);
 assert.equal(hydrate([n],[sources[0]])[0].caseType,undefined);
 assert.equal(isDismissalQA(sources[1]),true);
 for(const change of [{conclusion:{}},{conclusion:{feedbackAction:'dismiss',aiLabelId:2,reviewedBy:'',reviewedAt:'now'}},{conclusion:{feedbackAction:'suggested',aiLabelId:2,reviewedBy:'human',reviewedAt:'now'}},{actualReply:''},{userExpression:''},{rules:[]}])assert.equal(isDismissalQA({...sources[1],...change}),false);
});
test('采纳及修改后的有效人工内容与明确拒绝QA通过真实collectSources汇合',async()=>{
 const old=global.__evalPgPool;
 const validity={status:'approved',needsReview:false,submittedAt:'now'};
 const rows=[{id:1,validity,userExpression:'Q',actualReply:'A',conclusion:{comment:'纯人工'}},{id:2,validity,userExpression:'Q',actualReply:'A',conclusion:{comment:'采纳AI'},humanFeedback:[{status:'accepted'}]},
 {id:3,validity,userExpression:'Q',conclusion:{comment:'人工修改最终原因'},actualReply:'真实对话而非标准答案',humanFeedback:[{status:'accepted',comment:'旧AI原因'}]},
 ...['pending_review','in_progress','rejected'].map((status,i)=>({id:i+4,validity:{...validity,status}}))];
 global.__evalPgPool={query:async(sql:string)=>({rows:sql.includes('SELECT -a.id')?[{id:-8,caseType:'positive',rules:[{name:'B'}],validity,userExpression:'Q',actualReply:'A',conclusion:{feedbackAction:'dismiss',reviewedBy:'human',reviewedAt:'now',aiLabelId:8}}]:rows})} as unknown as pg.Pool;
 try{const result=await collectSources(1);assert.deepEqual(result.map(s=>s.id),[1,2,3,-8]);assert.equal((result[2].conclusion as {comment:string}).comment,'人工修改最终原因');assert.equal(result[2].actualReply,'真实对话而非标准答案');}finally{global.__evalPgPool=old;}
});
test('页面恢复自动推进未完成步骤、失败使用retry、完成结果优先复用',()=>{
 const ui=readFileSync(new URL('../app/_components/knowledge-extraction.tsx',import.meta.url),'utf8');
 assert.match(ui,/\['pending','running'\]\.includes\(record.status\)/);
 assert.match(ui,/record.status==='failed'\?'retry':'advance'/);
 assert.match(ui,/setResults\(data.record\?\.results\|\|data.results\|\|null\)/);
 assert.match(ui,/record\?\.status==='completed'\?void ingest\(record.id\)/);
 assert.match(ui,/每次点击 AI 提取都会新建一轮并重新运行全部批次/);
 assert.match(ui,/恢复页面或重试仅继续当前轮断点/);
 assert.doesNotMatch(ui,/相同快照与版本复用记录/);
});
import {selectiveMergeStep, extractionFailure, type MergeCheckpoint, isDismissalQA, humanSourceEligible, type HumanValidity, type Source, batchesFor,hydrate,inputHash,validateGroups,mergeStep, type Group} from '../lib/knowledge-extraction-core';
import {maintain} from '../lib/knowledge-maintenance';
import {collectSources,start,advance} from '../lib/knowledge-extraction';
import {GET,POST} from '../app/api/tasks/[id]/knowledge-extraction/route';
import {createSessionToken,SESSION_COOKIE} from '../lib/auth';
test('失败脱敏、保留批次，重试最终全局归并并使用租约令牌防止旧工作覆盖',async()=>{
 const old=global.__evalPgPool;let modelCalls=0;
 const g=mergeGroup(1), second=mergeGroup(2,'用户明确要求停止电话联系但仍继续推销产品');
 const row={id:'abc',snapshot:mergeSources(2),batches:[[1],[2]],partials:[[g],[second]],result:{phase:'merge_checkpoint',version:2,input:[g,second],offset:1,output:[g]} as unknown,status:'pending',error:null as string|null,model:'test'};
 global.__evalPgPool={query:async(sql:string,p:unknown[])=>{
  if(sql.includes('RETURNING *'))return{rows:[structuredClone(row)]};
  if(sql.includes("SET status='failed'")){assert.match(sql,/lease_token=\$2/);row.status='failed';row.error=String(p[2]);}
  if(sql.includes('SET partials=')){assert.match(sql,/lease_token=\$2/);row.result=JSON.parse(String(p[3]));row.status=String(p[4]);row.error=null;}
  return{rows:[row]};
 }} as unknown as pg.Pool;
 try{
  const failed=await advance(1,'abc',false,async()=>{modelCalls++;throw new Error('secret credential must not leak');});
  assert.equal(failed?.status,'failed');assert.doesNotMatch(failed?.error||'',/secret/);assert.equal(failed?.completedBatches,2);
  const done=await advance(1,'abc',true,async(payload)=>{modelCalls++;assert.equal((payload as {phase:string}).phase,'suspected_merge');return[{...g,sourceIds:[1,2]}];});
  assert.equal(done?.status,'completed');assert.equal(done?.groups.length,1);assert.equal(modelCalls,2);
 }finally{global.__evalPgPool=old;}
});
test('大批次归并检查点在失败、页面重新加载后复用，最终覆盖跨组来源',async()=>{
 const old=global.__evalPgPool;
 const groups:Group[]=Array.from({length:100},(_,i)=>({...mergeGroup(i+1),reason:'原'.repeat(1600)+(i===1?'不同':'' )}));
 const row={id:'abc',snapshot:groups.map(g=>({id:g.representativeId})),batches:groups.map(g=>g.sourceIds),partials:groups.map(g=>[g]),result:null as unknown,status:'pending',error:null as string|null,model:'test'};
 global.__evalPgPool={query:async(sql:string,p:unknown[])=>{
  if(sql.includes('RETURNING *'))return{rows:row.status==='completed'?[]:[structuredClone(row)]};
  if(sql.includes("SET status='failed'")){row.status='failed';row.error=String(p[2]);}
  if(sql.includes('SET partials=')){row.partials=JSON.parse(String(p[2]));row.result=JSON.parse(String(p[3]));row.status=String(p[4]);row.error=null;}
  return{rows:[structuredClone(row)]};
 }} as unknown as pg.Pool;
 let calls=0;
 const model=async(payload:unknown)=>{calls++;assert.ok(JSON.stringify(payload).length<=80000);const gs=(payload as {groups:Group[]}).groups;return[{...gs[0],reason:'归纳',sourceIds:gs.flatMap(g=>g.sourceIds)}];};
 try{
  await advance(1,'abc',false,model);const checkpoint=structuredClone(row.result);assert.equal(row.status,'pending');
  await advance(1,'abc',false,async()=>{throw Error('timeout');});assert.deepEqual(row.result,checkpoint);assert.equal(row.partials.length,100);
  // A new request reads persisted state; no in-memory continuation is required.
  while(String(row.status)!=='completed')await advance(1,'abc',true,model);
  assert.equal((row.result as Group[])[0].sourceIds.length,100);
  const count=calls;await advance(1,'abc',true,model);assert.equal(calls,count);
 }finally{global.__evalPgPool=old;}
});
test('入库恢复跳过已提交条目，仅处理未完成条目，不重跑提炼',async()=>{
 const old=global.__evalPgPool;let calls=0;
 const gs=[1,2].map(id=>({title:'t',scenario:'s',intent:'i',essence:'e',reason:'r',sourceIds:[id],representativeId:id}));
 const c={query:async(sql:string,p?:unknown[])=>{
  if(sql.includes("AND status='completed'"))return{rows:[{snapshot:[{id:1},{id:2}],result:gs}],rowCount:1};
  if(sql.startsWith('SELECT 1'))return{rows:[],rowCount:p?.[1]===0?1:0};
  if(sql.startsWith('INSERT INTO vbe44tzkgsjg_knowledge_entries')){assert.equal(p?.[0],'');assert.equal(p?.[1],'');assert.equal(p?.[4],'');calls++;return{rows:[{id:3}],rowCount:1};}
  return{rows:[],rowCount:0};
 },release(){}};
 global.__evalPgPool={connect:async()=>c} as unknown as pg.Pool;
 try{await maintain(1,'abc',async()=>{throw Error('obvious new item must not call AI');});assert.equal(calls,1);}finally{global.__evalPgPool=old;}
});
test('并发上限2、乱序独立保存、部分失败只重试空槽，全部完成才归并',async()=>{
 const old=global.__evalPgPool;
 const row={id:'abc',snapshot:[1,2,3].map(id=>({id})),batches:[[1],[2],[3]],partials:[] as (Group[]|null)[],result:null as unknown,status:'pending',error:null as string|null,model:'test'};
 let active=0,max=0,fail=true;const calls:number[]=[],saved:number[]=[];
 global.__evalPgPool={query:async(sql:string,p:unknown[])=>{
  if(sql.includes('RETURNING *'))return{rows:[structuredClone(row)]};
  if(sql.includes('jsonb_agg(CASE')){assert.match(sql,/lease_token=\$2/);assert.match(sql,/COALESCE\(partials->n/);const i=Number(p[2]);while(row.partials.length<3)row.partials.push(null);row.partials[i]=JSON.parse(String(p[3]));saved.push(i);return{rows:[{id:'abc'}]};}
  if(sql.includes("SET status='failed'")){row.status='failed';row.error=String(p[2]);}
  if(sql.includes("SET status='pending'"))row.status='pending';
  if(sql.includes('SET partials=')){row.result=JSON.parse(String(p[3]));row.status=String(p[4]);}
  return{rows:[structuredClone(row)]};
 }} as unknown as pg.Pool;
 const model=async(payload:unknown)=>{
  if(!Array.isArray(payload)){assert.ok(row.partials.every(Array.isArray));assert.equal(active,0);return[{title:'t',scenario:'s',intent:'i',essence:'e',reason:'r',sourceIds:[1,2,3],representativeId:1}];}
  const id=payload[0].id;calls.push(id);active++;max=Math.max(max,active);
  await new Promise(r=>setTimeout(r,id===1?20:1));active--;
  if(id===1&&fail)throw Error('failed first');
  return[{title:'t',scenario:'s',intent:'i',essence:'e',reason:'r',sourceIds:[id],representativeId:id}];
 };
 try{
  const first=await advance(1,'abc',false,model);assert.equal(first?.status,'failed');assert.equal(first?.completedBatches,1);assert.deepEqual(saved,[1]);assert.equal(row.partials[0],null);assert.equal(row.partials[1]?.[0].representativeId,2);assert.equal(row.result,null);
  fail=false;await advance(1,'abc',true,model);assert.equal(max,2);assert.deepEqual(calls,[1,2,1,3]);assert.equal(row.result,null);assert.deepEqual(row.partials.map(g=>g?.[0].representativeId),[1,2,3]);
  let done=await advance(1,'abc',false,model);while(done?.status==='pending')done=await advance(1,'abc',false,model);assert.equal(done?.status,'completed');assert.deepEqual(done?.groups.flatMap(g=>g.sourceIds),[1,2,3]);assert.ok(!('suggestion' in done!.groups[0]));
 }finally{global.__evalPgPool=old;}
});
test('旧连续前缀恢复不重跑成功项，过期租约不能保存新批次',async()=>{
 const old=global.__evalPgPool;let attempted=0;
 const g={title:'t',scenario:'s',intent:'i',essence:'e',reason:'r',suggestion:'旧建议',sourceIds:[1],representativeId:1};
 const row={id:'abc',snapshot:[{id:1},{id:2}],batches:[[1],[2]],partials:[[g]],result:null,status:'pending',error:null,model:'test'};
 global.__evalPgPool={query:async(sql:string,p:unknown[])=>{
  if(sql.includes('RETURNING *'))return{rows:[structuredClone(row)]};
  if(sql.includes('jsonb_agg(CASE')){assert.match(sql,/WHERE id=\$1 AND lease_token=\$2/);assert.equal(p[2],1);attempted++;return{rows:[]};}
  if(sql.includes("SET status='failed'"))assert.match(sql,/lease_token=\$2/);
  return{rows:[structuredClone(row)]};
 }} as unknown as pg.Pool;
 try{await advance(1,'abc',false,async(payload)=>{assert.deepEqual(payload,[{id:2}]);return[{...g,sourceIds:[2],representativeId:2}];});assert.equal(attempted,1);assert.equal(row.partials.length,1);}finally{global.__evalPgPool=old;}
});
test('无suggestion可校验，历史建议被忽略，完整来源不变',()=>{
 const legacy={title:'t',scenario:'s',intent:'i',essence:'e',reason:'r',suggestion:'旧建议不可传播',sourceIds:[1],representativeId:1};
 const {suggestion,...plain}=legacy;
 assert.deepEqual(validateGroups([legacy],[1]),[plain]);assert.deepEqual(validateGroups([plain],[1]),[plain]);
 const source={id:1,history:[{text:'实际原话'}],conclusion:{expected:'人工标注保留'}};
 assert.deepEqual(hydrate([legacy],[source])[0].sources,[source]);
});
test('字符边界包含最终JSON封装；不收敛明确失败且不丢来源',()=>{
 const s={id:1,text:''};s.text='x'.repeat(42000-JSON.stringify(s).length);
 assert.deepEqual(batchesFor([s]),[[1]]);assert.throws(()=>batchesFor([{...s,text:s.text+'x'}]),/未截断/);
 const g={title:'t',scenario:'s',intent:'i',essence:'e',reason:'r',suggestion:'s',sourceIds:[1],representativeId:1};
 const base=JSON.stringify({phase:'global_merge',groups:[g]}).length;
 const boundary={...g,reason:'r'.repeat(80000-base+1)};
 assert.equal(mergeStep([[boundary]],null).final,true);
 assert.throws(()=>mergeStep([[{...boundary,reason:boundary.reason+'x'}]],null),/未截断/);
 assert.throws(()=>mergeStep([], {phase:'merge_checkpoint',input:[g],output:[g],offset:1}),/无法收敛/);
});
const group={title:'标题',scenario:'场景',intent:'意图',essence:'本质',reason:'原因',suggestion:'处理',sourceIds:[1,2],representativeId:2};
test('真实引用回填，多源一结果，拒绝伪造文本、ID、代表ID、重复及遗漏',()=>{
 const sources=[{id:1,history:['真实A']},{id:2,history:['真实B']}];
 const result=hydrate([group],sources);assert.deepEqual(result[0].representative,sources[1]);assert.equal(result[0].count,2);
 for(const invalid of [[{...group,history:'伪造'}],[{...group,sourceIds:[1,9]}],[{...group,representativeId:9}],[{...group,sourceIds:[1,1]}],[{...group,sourceIds:[2]}]]) assert.throws(()=>validateGroups(invalid,[1,2]));
 assert.equal(inputHash(sources),inputHash(sources));assert.notEqual(inputHash(sources),inputHash([{id:1}]));
 assert.deepEqual(batchesFor([{id:1,a:'x'.repeat(30)},{id:2,a:'x'.repeat(30)}],60),[[1],[2]]);assert.throws(()=>batchesFor([{id:1,a:'x'.repeat(99)}],60));
});
test('全量反例SQL继承逐标签审查、missed、排除TTS与无标注，不依赖AI差异',async()=>{
 const old=global.__evalPgPool;
 global.__evalPgPool={query:async(sql:string)=>{assert.match(sql,/TTS/);assert.match(sql,/types.rules IS NOT NULL/);assert.doesNotMatch(sql,/LIMIT 30|LIMIT 500/);if(sql.includes('SELECT -a.id'))return {rows:[]};assert.match(sql,/review_decision/);assert.match(sql,/missed/);assert.match(sql,/turn_index<=l.turn_index/);return {rows:[{id:1,userExpression:'Q',actualReply:'A',validity:{status:'approved',needsReview:false,submittedAt:'now'}}]};}} as unknown as pg.Pool;
 try{assert.equal((await collectSources(3)).length,1);}finally{global.__evalPgPool=old;}
});
test('相同快照两次start产生独立新轮，completed历史不复用或重置',async()=>{
 const old=global.__evalPgPool;
 const hashes:string[]=[];
 const history={id:'historical',snapshot:[{id:1,userExpression:'Q',actualReply:'A',validity:{status:'approved',needsReview:false,submittedAt:'now'}}],batches:[[1]],partials:[[{...group,sourceIds:[1],representativeId:1}]],result:[{...group,sourceIds:[1],representativeId:1}],status:'completed',error:null,model:'sonnet'};
 const before=structuredClone(history);
 global.__evalPgPool={query:async(sql:string,p:unknown[])=>{
 if(sql.includes('SELECT l.id'))return{rows:history.snapshot};
 if(sql.includes('SELECT -a.id'))return{rows:[]};
 if(sql.includes('SELECT value'))return{rows:[]};
 assert.match(sql,/INSERT INTO/);assert.doesNotMatch(sql,/ON CONFLICT|UPDATE|DELETE/);
 const hash=String(p[1]);assert.match(hash,/^[0-9a-f]{64}$/);hashes.push(hash);
 assert.deepEqual(JSON.parse(String(p[4])),history.snapshot);
 return{rows:[{...history,id:`run-${hashes.length}`,snapshot:JSON.parse(String(p[4])),batches:JSON.parse(String(p[5])),partials:[],result:null,status:'pending'}]};
 }} as unknown as pg.Pool;
 try{
 const first=await start(1,'admin'),second=await start(1,'admin');
 assert.notEqual(first.id,second.id);assert.notEqual(hashes[0],hashes[1]);assert.equal(hashes.length,2);
 for(const run of [first,second]){assert.equal(run.status,'pending');assert.equal(run.completedBatches,0);assert.equal(run.batchCount,1);assert.deepEqual(run.groups,[]);assert.equal(run.results,null);assert.equal(run.ingestionStatus,'pending');}
 assert.deepEqual(history,before);
 }finally{global.__evalPgPool=old;}
});
test('并发未获租约只读当前轮，不调用AI',async()=>{
 const old=global.__evalPgPool;let leases=0;
 const row={id:'abc',snapshot:[{id:1}],batches:[[1]],partials:[],result:null,status:'running',error:null,model:'sonnet'};
 global.__evalPgPool={query:async(sql:string)=>{
 if(sql.includes('UPDATE')){leases++;assert.match(sql,/lease_until<now\(\)/);assert.match(sql,/status='failed' AND \$4/);return{rows:[]};}
 return{rows:[row]};}} as unknown as pg.Pool;
 try{const model=async()=>{assert.fail('不得调用AI');};const results=await Promise.all([advance(1,'abc',false,model),advance(1,'abc',false,model)]);assert.equal(leases,2);assert.ok(results.every(r=>r?.status==='running'));}finally{global.__evalPgPool=old;}
});
test('提炼GET/POST未登录401、非管理员403，拒绝跨任务与非法操作',async()=>{
 const old=global.__evalPgPool;let role='annotator';
 global.__evalPgPool={query:async(sql:string)=>({rows:sql.includes('SELECT role')?[{role}]:sql.includes('SELECT id')?[{id:1}]:[]})} as unknown as pg.Pool;
 const req=(auth=true,body?:unknown)=>new Request('http://localhost/api/tasks/1/knowledge-extraction',{method:body?'POST':'GET',headers:auth?{cookie:`${SESSION_COOKIE}=${createSessionToken('test')}`}:{},...(body?{body:JSON.stringify(body)}:{})});
 try{assert.equal((await POST(req(false,{action:'start'}),{params:Promise.resolve({id:'1'})})).status,401);assert.equal((await GET(req(),{params:Promise.resolve({id:'1'})})).status,403);role='admin';assert.equal((await POST(req(true,{action:'bad'}),{params:Promise.resolve({id:'1'})})).status,400);assert.equal((await POST(req(true,{action:'advance',id:'00000000-0000-0000-0000-000000000000'}),{params:Promise.resolve({id:'1'})})).status,404);}finally{global.__evalPgPool=old;}
});
