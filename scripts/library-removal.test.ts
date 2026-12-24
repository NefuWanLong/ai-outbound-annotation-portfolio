import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..');
const read=(p:string)=>readFileSync(path.join(root,p),'utf8');
// 2026-12-11 演进：旧知识库闭环（队列/快照/触发器/迁移修复面板）保持移除；
// 新增的 /admin/knowledge 仅是简化的问答条目管理（entries 表），不属于旧基础设施。
const LEGACY=['app/api/knowledge-migrate/route.ts','app/_components/knowledge-repair.tsx','lib/knowledge.ts','lib/knowledge-management.ts','lib/migrations-bundle.json','lib/knowledge-qa.ts','lib/knowledge-snapshots.ts','lib/knowledge-case-type.ts'];
test('legacy library infra (queue/migrate/repair/server modules) stays removed',()=>{
 for(const p of LEGACY) assert.equal(existsSync(path.join(root,p)),false,p);
});
test('new knowledge entries page/api exist without legacy dependencies',()=>{
 for(const p of ['app/admin/knowledge/page.tsx','app/api/knowledge/route.ts']) assert.ok(existsSync(path.join(root,p)),p);
 const page=read('app/admin/knowledge/page.tsx');
 const api=read('app/api/knowledge/route.ts');
 for(const f of LEGACY.slice(1)) { assert.doesNotMatch(page,new RegExp(f.replace(/\//g,'/'))); assert.doesNotMatch(api,new RegExp(f.replace(/\//g,'/'))); }
 assert.doesNotMatch(page,/knowledge-migrate|KnowledgeRepair|手动添加 FAQ|正式案例库|存疑库|处理任务/);
 assert.doesNotMatch(api,/knowledge_jobs|knowledge_state|queue_knowledge|knowledge-migrate/);
});
test('shared workflows retain core operations without legacy library dependencies',()=>{
 const labels=read('app/api/task-items/[id]/ai-labels/route.ts');
 assert.doesNotMatch(labels,/lookupKnowledge|正式案例库|processKnowledgeJob/);
 // ruleBlock 组装已迁至 annotation-prompt-assembly（PromptWorkbench 化），核心流程标识不变
 const assembly=read('lib/annotation-prompt-assembly.ts');
 const registry=read('lib/prompt-registry.ts')+read('lib/annotation-prompts.ts');
 for(const part of ['streamText','saveAiLabels','claimBatchCase','acquireGatewaySlot','assembleAnnotationPrompts']) assert.ok(labels.includes(part),part);
 for(const part of ['annotation.base','annotation.system','annotation.rule','annotation.user','knowledge.rank.system','{{ruleBlock}}','{{transcript}}']) assert.ok(registry.includes(part),part);
 for(const part of ['annotation.base','annotation.system','annotation.rule','annotation.user','knowledge.rank.system','basePrompt','ruleBlock']) assert.ok(assembly.includes(part),part);
 const queue=read('app/api/ai-queue/route.ts');
 assert.doesNotMatch(queue,/knowledge/i);
 assert.match(queue,/aiPending/);assert.match(queue,/ai_batch_cases/);
 // 新导航指向 entries 管理页；任务页允许只读知识复盘，但旧闭环仍禁止。
 assert.match(read('app/admin/layout.tsx'),/'\/console\/knowledge', label: '知识库'/);
 assert.doesNotMatch(read('app/admin/ai-review/page.tsx'),/processKnowledgeJob|knowledge-migrate/);
 const tasks=read('app/admin/tasks/page.tsx');
 assert.doesNotMatch(tasks,/processKnowledgeJob|knowledge-migrate|knowledge_jobs|lookupKnowledge/);
 assert.match(tasks,/KnowledgeReview/);
 assert.doesNotMatch(read('instrumentation.ts'),/processKnowledgeJob|setInterval\(/);
});
test('contract migration unchanged and legacy schema cannot re-enter full schema',()=>{
 const sql=read('supabase/migrations/20261211120000_remove_knowledge.sql');
 assert.doesNotMatch(sql,/\bCASCADE\b|DROP\s+(?:COLUMN|SCHEMA)|prompt_optimizations|prompt_optimizer_config/i);
 assert.match(sql,/SET LOCAL lock_timeout/);
 assert.match(sql,/left\(key, 10\) = 'knowledge_'/);
 for(const match of sql.matchAll(/DROP TABLE IF EXISTS ([\s\S]*?);/g)) {
  for(const name of match[1].split(',').map(s=>s.trim())) assert.match(name,/^public\.vbe44tzkgsjg_knowledge(?:_[a-z]+)*$/);
 }
 // full-schema 只允许新的 entries 表（简化版），不允许旧闭环任何表
 assert.doesNotMatch(read('supabase/full-schema.sql'),/vbe44tzkgsjg_knowledge_(?!entries|extractions|sources|revisions|processing|guard|annotation_requests|annotation_item_idx)/);
 assert.ok(existsSync(path.join(root,'supabase/migrations/20261211110000_knowledge_additive_columns.sql')));
 assert.ok(existsSync(path.join(root,'lib/prompt-optimizer.ts')));
 assert.equal(JSON.parse(read('package.json')).scripts.prebuild,undefined);
});
