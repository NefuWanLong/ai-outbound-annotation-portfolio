import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { alignReviewDiff } from '../lib/ai-review-diff';
import { evidenceForRule, validateProposal, analyzeRule } from '../lib/review-prompt-core';
test('AI review has exactly two result-first choices and keeps extraction mounted',()=>{
  const ui=readFileSync(new URL('../app/_components/knowledge-review.tsx',import.meta.url),'utf8');
  assert.match(ui,/useState\('知识提取'\)/);
  assert.match(ui,/\['知识提取', 'Prompt 优化'\]\.map/);
  assert.doesNotMatch(ui,/人工标注数据|人机差异分析|AiReviewDiff/);
  assert.match(ui,/<div hidden=\{tab!=='知识提取'\}><KnowledgeExtraction taskId=\{taskId\} \/><\/div>/);
  assert.match(ui,/tab==='Prompt 优化' && <PromptReview/);
  const extraction=readFileSync(new URL('../app/_components/knowledge-extraction.tsx',import.meta.url),'utf8');
  assert.match(extraction,/record\?\.status==='completed'&&!busy&&!error&&results===null/);
  assert.match(extraction,/void ingest\(record.id\)/);
});
test('optional collapsed evidence follows suggestions and never gates generation',()=>{
  const ui=readFileSync(new URL('../app/_components/prompt-review.tsx',import.meta.url),'utf8');
  assert.match(ui,/\[evidenceOpen,setEvidenceOpen\]=useState\(false\)/);
  assert.match(ui,/evidenceOpen && <AiReviewDiff taskId=\{taskId\}/);
  assert.match(ui,/e.target===e.currentTarget/);
  assert.doesNotMatch(ui,/<details[^>]*\sopen[= >]/);
  assert.ok(ui.indexOf('record.result.map')<ui.indexOf('分析依据（可选）'));
  assert.match(ui,/disabled=\{busy\} onClick=\{\(\)=>void generate\(\)\}/);
  assert.match(ui,/JSON.stringify\(\{action:'generate'\}\)/);
  assert.match(ui,/不会应用、发布或修改/);
  assert.doesNotMatch(ui,/action:'(?:apply|publish|confirm)'/);
});
const ai={id:'s:1',taskItemId:1,sessionId:1,turnIndex:3,problemTypes:['A','C'],severity:'中',comment:'AI reason',status:'accepted'};
const human={...ai,id:'h:1',sourceId:'s:1',problemTypes:['B'],valid:true,comment:'final human rationale',reviewDecision:'approved'};
test('pending and protected excluded even with final human labels',()=>{
  for(const status of ['suggested','protected']) assert.equal(evidenceForRule(alignReviewDiff([{...ai,status}],[human],[]),'A').length,0);
});
test('unknown coverage and dismissed alone never establish failures',()=>{
  assert.equal(evidenceForRule(alignReviewDiff([], [human],[]),'B').length,0);
  assert.equal(evidenceForRule(alignReviewDiff([{...ai,status:'dismissed'}],[],[]),'A').length,0);
  assert.equal(evidenceForRule(alignReviewDiff([{...ai,status:'dismissed'}],[{...human,comment:''}],[]),'A').length,0);
});
test('actual paired row types isolate evidence, not original sibling types',()=>{
  const rows=alignReviewDiff([{...ai,problemTypes:['A']}],[human],[]);
  assert.equal(evidenceForRule(rows,'A').length,1);
  assert.equal(evidenceForRule(rows,'B').length,1);
  assert.equal(evidenceForRule(rows,'C').length,0);
  assert.equal(evidenceForRule(alignReviewDiff([ai],[{...human,valid:false}],[]),'A').length,0);
  assert.equal(evidenceForRule(alignReviewDiff([ai],[{...human,reviewDecision:'rejected'}],[]),'A').length,0);
});
test('suggestions require real scoped support, insufficient never forces prompt',()=>{
  const rule={id:1,name:'A',prompt:'before',description:''};
  const rows=evidenceForRule(alignReviewDiff([{...ai,problemTypes:['A']}],[human],[]),'A');
  const p={status:'suggestion',after:'after',attribution:'prompt',rationale:'boundary',caseIds:[rows[0].id]};
  assert.equal(validateProposal(p,rule,rows).after,'after');
  assert.throws(()=>validateProposal({...p,caseIds:['foreign']},rule,rows));
  assert.throws(()=>validateProposal({...p,caseIds:[]},rule,rows));
  assert.equal(validateProposal({...p,status:'insufficient'},rule,rows).after,null);
});
test('model receives only one rule and actual paired evidence; inputs stay unchanged',async()=>{
  const rule={id:1,name:'A',prompt:'original A',description:''};
  const rows=alignReviewDiff([{...ai,problemTypes:['A']}],[human],[]);
  const before=JSON.stringify({rule,rows});
  let calls=0;
  const response=await analyzeRule(rule,rows,[{turns:[{role:'user',text:'original context'}]}],async input=>{
    calls++;
    const payload=JSON.parse(input);
    assert.equal(payload.rule.prompt,'original A');
    assert.ok(payload.evidence.every((r:{aiType:string;humanType:string})=>r.aiType==='A'||r.humanType==='A'));
    assert.equal(payload.contexts[0].turns[0].text,'original context');
    return {status:'insufficient',after:null,attribution:'execution',rationale:'No prompt defect established',caseIds:[]};
  });
  assert.equal(calls,1);assert.equal(response.after,null);
  await analyzeRule({...rule,name:'C'},rows,[],async()=>{throw Error('must not call model without evidence');});
  assert.equal(JSON.stringify({rule,rows}),before);
  await assert.rejects(analyzeRule(rule,rows,['x'.repeat(80001)],async()=>{throw Error('must not truncate');}),/安全窗口/);
});
test('business writes limited to isolated suggestion history; no legacy optimizer or knowledge writes',()=>{
  const service=readFileSync(new URL('../lib/review-prompt-optimization.ts',import.meta.url),'utf8');
  assert.doesNotMatch(service,/prompt-optimizer|UPDATE |DELETE FROM |maintain\(/);
  assert.equal((service.match(/INSERT INTO/g)||[]).length,1);
  assert.match(service,/const TABLE = 'vbe44tzkgsjg_review_prompt_suggestions'/);
  const route=readFileSync(new URL('../app/api/tasks/[id]/prompt-review/route.ts',import.meta.url),'utf8');
  assert.match(route,/member\?\.role!=='admin'/);
  assert.match(route,/body\?\.action!=='generate'/);
  assert.doesNotMatch(route,/export const (PUT|PATCH|DELETE)/);
});
