import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type pg from 'pg';
import { GET } from '../app/api/tasks/[id]/ai-review-diff/route';
import { SESSION_COOKIE, createSessionToken } from '../lib/auth';
import { alignReviewDiff, summarizeDiff, summarizeDiffByRule, summarizeGlobalByRule, rowRules, selectDiffScope, type DiffLabel } from '../lib/ai-review-diff';
const label=(id:string,extra:Partial<DiffLabel>={}):DiffLabel=>({id,taskItemId:1,sessionId:2,turnIndex:3,problemTypes:['A'],severity:'中',comment:'原因',...extra});
test('差异路由实际执行权限、参数与跨任务上下文防护',async()=>{
 const old=global.__evalPgPool;let role='annotator';
 global.__evalPgPool={query:async(sql:string)=>{assert.doesNotMatch(sql,/\b(INSERT|UPDATE|DELETE|ALTER)\b/);return {rows:sql.includes('SELECT role')?[{role}]:sql.includes('SELECT id,title')?[{id:8,title:'测试'}]:[]};}} as unknown as pg.Pool;
 const req=(suffix='',auth=true)=>new Request(`http://localhost/api/tasks/8/ai-review-diff${suffix}`,{headers:auth?{cookie:`${SESSION_COOKIE}=${createSessionToken('test')}`}:{}});
 const params={params:Promise.resolve({id:'8'})};
 try {
 assert.equal((await GET(req('',false),params)).status,401);
 assert.equal((await GET(req(),params)).status,403);role='admin';
 assert.equal((await GET(req('?page=0'),params)).status,400);
 assert.equal((await GET(req('?itemId=999&turnIndex=3'),params)).status,404);
 }finally{global.__evalPgPool=old;}
});
test('7条建议保留3采纳2拒绝2待审，拒绝无标签不会隐藏',()=>{
 const ai=Array.from({length:7},(_,i)=>label(`a:${i}`,{turnIndex:i,status:i<3?'accepted':i<5?'dismissed':'suggested'}));
 const h=ai.slice(0,3).map((a,i)=>({...a,id:`h:${i}`,valid:true}));
 const rows=alignReviewDiff(ai,h,[]);assert.equal(rows.length,7);
 assert.equal(summarizeDiff(rows)['判定一致'],3);assert.equal(summarizeDiff(rows)['疑似误报（AI拒绝）'],2);assert.equal(summarizeDiff(rows)['待审核'],2);
});
test('多类型稳定去重、无笛卡尔积、来源分类改变及多个差异标签',()=>{
 const a=label('s:1',{status:'accepted',problemTypes:['A','A','B']});
 const h=label('h:1',{valid:true,sourceId:'s:1',problemTypes:['B','A','A']});
 assert.equal(alignReviewDiff([a,a],[h,h],[]).length,2);
 const changed=alignReviewDiff([label('s:1',{status:'accepted'})],[label('h:1',{valid:true,sourceId:'s:1',problemTypes:['C'],severity:'高',comment:'不同'})],[]);
 assert.deepEqual(changed[0].tags,['问题分类差异','严重程度差异','标注原因差异']);
 const residual=alignReviewDiff([a],[{...h,problemTypes:['B','C']}],[]);
 assert.equal(residual.length,2);assert.equal(residual.filter(r=>r.tags.includes('问题分类差异')).length,1);
 const ambiguous=alignReviewDiff([a],[{...h,problemTypes:['C','D']}],[]);
 assert.equal(ambiguous.length,4);assert.ok(ambiguous.every(r=>!r.tags.includes('问题分类差异')));
});
test('采纳不是最终通过；草稿和驳回不参与一致判定',()=>{
 for(const valid of [false,undefined]) {const r=alignReviewDiff([label('a:1',{status:'accepted'})],[label('h:1',{valid,reviewDecision:'rejected'})],[]);assert.deepEqual(r[0].tags,['待审核']);}
});
test('空结果/未运行/失败/部分范围不能错误宣称漏标',()=>{
 const h=label('h:1',{valid:true});
 for(const state of ['failed','running','interrupted','succeeded']) assert.equal(alignReviewDiff([],[h],[{taskItemId:1,runId:'1',state}])[0].tags[0],'纯人工标注');
 assert.equal(alignReviewDiff([],[h],[])[0].tags[0],'纯人工标注');
 assert.equal(alignReviewDiff([],[h],[{taskItemId:1,runId:'1',state:'succeeded',types:['A'],turns:[3]}])[0].tags[0],'漏标');
 assert.equal(alignReviewDiff([],[h],[{taskItemId:1,runId:'1',state:'succeeded',types:['A'],turns:[2]}])[0].tags[0],'纯人工标注');
});
test('多运行一对一、来源优先、不同会话不串配',()=>{
 const ai=[label('s:1',{status:'accepted'}),label('s:2',{status:'accepted'})];
 const rows=alignReviewDiff(ai,[label('h:1',{sourceId:'s:1',valid:true})],[]);
 assert.equal(rows.filter(r=>r.human).length,1);assert.equal(rows.find(r=>r.human)?.ai?.id,'s:1');
 assert.equal(alignReviewDiff(ai,[label('h:1',{sessionId:999,valid:true})],[]).length,3);
});
test('只读API显式权限、范围约束、完整聚合；Tab不重挂载提炼组件',()=>{
 const route=readFileSync(new URL('../app/api/tasks/[id]/ai-review-diff/route.ts',import.meta.url),'utf8');
 assert.match(route,/status:401/);assert.match(route,/member\?\.role!=='admin'/);assert.match(route,/status:403/);assert.match(route,/Number.isSafeInteger/);assert.match(route,/i.task_id=\$1 AND i.id=\$2/);
 assert.match(route,/rule\.length>100/);assert.match(route,/byRules:summarizeDiffByRule/);assert.match(route,/globalByRule:summarizeGlobalByRule/);assert.match(route,/ruleSummary/);
 const q=readFileSync(new URL('../lib/ai-review-diff-query.ts',import.meta.url),'utf8');assert.doesNotMatch(q,/\b(INSERT|UPDATE|DELETE|LIMIT)\b/);assert.match(q,/snapshot_id IS NULL/);assert.match(q,/KNOWLEDGE_REVIEW_CONDITION/);
 const ui=readFileSync(new URL('../app/_components/knowledge-review.tsx',import.meta.url),'utf8');assert.match(ui,/<div hidden=\{tab!=='知识提取'\}><KnowledgeExtraction taskId=\{taskId\} \/><\/div>/);
 const diffUi=readFileSync(new URL('../app/_components/ai-review-diff.tsx',import.meta.url),'utf8');
 assert.match(diffUi,/按规则统计/);assert.match(diffUi,/人工确认命中/);assert.match(diffUi,/任务全局/);assert.match(diffUi,/ruleSummary/);assert.match(diffUi,/setRule/);
});

test('按规则统计：A/B分类差异双关联、待审不进已确认、全局去重',()=>{
 // A/B 分类差异：AI 建议 A、人工确认 B（来源链接）→ 行同时关联 A 与 B
 const changed=alignReviewDiff([label('s:1',{status:'accepted'})],[label('h:1',{valid:true,sourceId:'s:1',problemTypes:['B']})],[]);
 assert.equal(changed[0].tags.includes('问题分类差异'),true);
 assert.deepEqual(rowRules(changed[0]).sort(),['A','B']);
 const stats=summarizeDiffByRule(changed);
 assert.equal(stats.length,2);
 assert.deepEqual(stats.map(s=>s.rule).sort(),['A','B']);
 for(const s of stats){assert.equal(s.aiSuggestions,1);assert.equal(s.humanConfirmed,1);assert.equal(s.tag['问题分类差异'],1);}
 // 全局去重：唯一建议 1、唯一人工 1、唯一行 1；不因双规则相加成 2
 const g=summarizeGlobalByRule(changed);
 assert.equal(g.aiSuggestions,1);assert.equal(g.humanLabels,1);assert.equal(g.alignedRows,1);assert.equal(g.tag['问题分类差异'],1);
 // 规则行内相加会重复（2 建议/2 命中/2 行），全局必须去重
 assert.equal(stats.reduce((n,s)=>n+s.aiSuggestions,0),2);
});

test('按规则统计：待审核单独计数，不进入人工确认命中',()=>{
 const rows=alignReviewDiff([label('s:1',{status:'suggested'})],[],[]);
 assert.deepEqual(rows[0].tags,['待审核']);
 const stats=summarizeDiffByRule(rows);
 assert.equal(stats[0].rule,'A');
 assert.equal(stats[0].tag['待审核'],1);
 assert.equal(stats[0].humanConfirmed,0);          // 待审不进已确认指标
 assert.equal(stats[0].tag['判定一致'],0);
 const g=summarizeGlobalByRule(rows);
 assert.equal(g.humanLabels,0);assert.equal(g.tag['待审核'],1);
});

test('按规则统计：一致行单规则、多行多建议计数与拆分对齐行数',()=>{
 const ai=[label('s:1',{status:'accepted'}),label('s:2',{status:'accepted',problemTypes:['A','B']})];
 const human=[label('h:1',{valid:true,sourceId:'s:1'}),label('h:2',{valid:true,sourceId:'s:2',problemTypes:['A','B']})];
 const rows=alignReviewDiff(ai,human,[]);
 const stats=summarizeDiffByRule(rows);
 const a=stats.find(s=>s.rule==='A')!,b=stats.find(s=>s.rule==='B')!;
 assert.ok(a&&b);
 assert.equal(a.aiSuggestions,2);           // s:1(A) 与 s:2(A,B) 都涉及 A
 assert.equal(b.aiSuggestions,1);           // 仅 s:2 涉及 B
 assert.equal(a.humanConfirmed,2);
 assert.equal(b.humanConfirmed,1);
 assert.equal(a.tag['判定一致'],2);assert.equal(b.tag['判定一致'],1);
 assert.equal(a.alignedRows,2);assert.equal(b.alignedRows,1);
 const g=summarizeGlobalByRule(rows);
 assert.equal(g.aiSuggestions,2);assert.equal(g.humanLabels,2);assert.equal(g.alignedRows,3); // 拆分对齐行=3（s:2 拆 A、B 两行）
});

test('混合状态：suggested/protected即使配对有效人工仍只有待审，人工总数保留但确认和效果为零',()=>{
 for(const status of ['suggested','protected']) {
  const rows=alignReviewDiff([label('s:1',{status})],[label('h:1',{sourceId:'s:1',valid:true,problemTypes:['B'],severity:'高',comment:'不同'})],[]);
  assert.deepEqual(rows[0].tags,['待审核']);
  const summary=summarizeGlobalByRule(rows);
  assert.equal(summary.humanLabels,1);assert.equal(summary.humanConfirmed,0);
  for(const s of summarizeDiffByRule(rows)) {assert.equal(s.humanConfirmed,0);assert.equal(s.tag['待审核'],1);for(const t of ['问题分类差异','严重程度差异','标注原因差异','判定一致'])assert.equal(s.tag[t],0);}
 }
});
test('空类型人工也纳入总数；多类型去重；确认优先排序与输入顺序无关',()=>{
 const ai=[label('s:1',{status:'suggested',turnIndex:1}),label('s:2',{status:'accepted',turnIndex:9,problemTypes:['A','B']})];
 const h=[label('h:2',{sourceId:'s:2',valid:true,turnIndex:9,problemTypes:['A','B']}),label('h:3',{valid:false,turnIndex:2,problemTypes:[]})];
 const rows=alignReviewDiff(ai,h,[]);
 assert.equal(summarizeGlobalByRule(rows).humanLabels,2);assert.equal(summarizeGlobalByRule(rows).humanConfirmed,1);
 assert.deepEqual(rows.map(r=>r.id),alignReviewDiff([...ai].reverse(),[...h].reverse(),[]).map(r=>r.id));
 assert.ok(rows.slice(0,2).every(r=>!r.tags.includes('待审核')));assert.ok(rows.slice(2).every(r=>r.tags.includes('待审核')));
 assert.equal(selectDiffScope(rows,'','B').length,1);
 assert.equal(summarizeGlobalByRule(selectDiffScope(rows,'A','','待审核')).humanConfirmed,0);
});
test('差异API行为：全部筛选先于摘要和分页，全局不受规则与tag影响',async()=>{
 const old=global.__evalPgPool;
 const ai=Array.from({length:35},(_,i)=>label(`s:${i}`,{turnIndex:i,status:i===34?'accepted':'suggested'}));
 const human=[label('h:1',{turnIndex:34,sourceId:'s:34',valid:true})];
 global.__evalPgPool={query:async(sql:string)=>({rows:sql.includes('SELECT role')?[{role:'admin'}]:sql.includes('SELECT id,title')?[{id:8}]:[{ai,human,coverage:[]}]})} as unknown as pg.Pool;
 try {
  const run=async(q:string)=>(await GET(new Request(`http://localhost/api/tasks/8/ai-review-diff${q}`,{headers:{cookie:`${SESSION_COOKIE}=${createSessionToken('test')}`}}),{params:Promise.resolve({id:'8'})})).json();
  const first=await run('?rule=A');assert.equal(first.rows.length,30);assert.equal(first.rows[0].ai.id,'s:34');assert.equal(first.ruleSummary.alignedRows,35);assert.equal(first.ruleSummary.humanLabels,1);assert.equal(first.ruleSummary.humanConfirmed,1);
  const pending=await run('?rule=A&tag='+encodeURIComponent('待审核'));assert.equal(pending.ruleSummary.alignedRows,34);assert.equal(pending.ruleSummary.humanConfirmed,0);assert.equal(pending.ruleSummary.handling.suggested,34);assert.equal(pending.globalByRule.alignedRows,35);
  const empty=await run('?rule=B');assert.equal(empty.ruleSummary.alignedRows,0);assert.equal(empty.byRules.length,0);
 }finally{global.__evalPgPool=old;}
});
test('按规则统计：疑似误报与漏标按规则计行',()=>{
 const dismissed=alignReviewDiff([label('s:1',{status:'dismissed'})],[],[]);
 assert.deepEqual(summarizeDiffByRule(dismissed)[0].tag['疑似误报（AI拒绝）'],1);
 const missed=alignReviewDiff([],[label('h:1',{valid:true})],[{taskItemId:1,runId:'1',state:'succeeded',types:['A'],turns:[3]}]);
 assert.deepEqual(rowRules(missed[0]),['A']);
 assert.equal(summarizeDiffByRule(missed)[0].tag['漏标'],1);
 // 无问题类型不虚拟规则
 const none=alignReviewDiff([label('s:9',{status:'accepted',problemTypes:[]})],[],[]);
 assert.equal(rowRules(none[0]).length,0);
 assert.equal(summarizeDiffByRule(none).length,0);
});
