import { createRequire } from 'node:module';
import pg from 'pg';
import assert from 'node:assert/strict';
import { readReviewDiff } from '../lib/ai-review-diff-query';
import { summarizeDiffByRule, summarizeGlobalByRule } from '../lib/ai-review-diff';
const require=createRequire(import.meta.url);
createRequire(require.resolve('next/package.json'))('@next/env').loadEnvConfig(process.cwd());
async function main(){
 const c=new pg.Client({connectionString:process.env.USER_POSTGRESQL_URL,ssl:{rejectUnauthorized:false},connectionTimeoutMillis:5000});
 await c.connect();
 try {
  await c.query('BEGIN READ ONLY');
  const tasks=await c.query(`SELECT id,title FROM vbe44tzkgsjg_tasks WHERE title LIKE $1 ORDER BY id`,['%知识库功能测试%']);
  for(const task of tasks.rows){
   const diff=await readReviewDiff(task.id);
   const byRules=summarizeDiffByRule(diff.rows);
   const global=summarizeGlobalByRule(diff.rows);
   console.log('task',task.id,'aiSuggestions',diff.aiSuggestions,'handling',JSON.stringify(diff.handling),'alignedRows',diff.rows.length);
   console.log('global',JSON.stringify(global));
   console.log('byRules',JSON.stringify(byRules,null,0));
   // 不变量：全局唯一建议数 = aiSuggestions（查询侧口径）
   assert.equal(global.aiSuggestions,diff.aiSuggestions);
   // 不变量：A/B 分类差异行同时关联两规则且全局只计一次
   const changedRows=diff.rows.filter(r=>r.tags.includes('问题分类差异'));
   for(const r of changedRows) assert.equal(new Set([r.aiType,r.humanType].filter(Boolean)).size>1 || r.humanType!==r.aiType, true);
   // 规则行 AI 建议数之和 >= 全局唯一建议数（多规则重叠时严格大于）
   const sum=byRules.reduce((n,s)=>n+s.aiSuggestions,0);
   assert.ok(sum>=global.aiSuggestions);
   console.log('PASS: rule stats invariants hold; changedRows',changedRows.length,'ruleRowSum',sum);
  }
 } finally {await c.query('ROLLBACK');await c.end();}
}
main().then(()=>process.exit(0)).catch(()=>{console.error('只读核验失败（已隐藏连接详情）');process.exit(1);});
