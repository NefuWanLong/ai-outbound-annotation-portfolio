import { createRequire } from 'node:module';
import pg from 'pg';
import assert from 'node:assert/strict';
import { readReviewDiff } from '../lib/ai-review-diff-query';
const require=createRequire(import.meta.url);
createRequire(require.resolve('next/package.json'))('@next/env').loadEnvConfig(process.cwd());
async function main(){
 const c=new pg.Client({connectionString:process.env.USER_POSTGRESQL_URL,ssl:{rejectUnauthorized:false},connectionTimeoutMillis:5000});
 await c.connect();
 try {
  await c.query('BEGIN READ ONLY');
  const tasks=await c.query(`SELECT id,title FROM vbe44tzkgsjg_tasks WHERE title LIKE $1 ORDER BY id`,['%知识库功能测试%']);
  console.log('matchedTasks',JSON.stringify(tasks.rows));
  for(const task of tasks.rows){
   const calls=await c.query(`SELECT i.id,i.session_id,i.audit_status,count(a.id)::int AS suggestions,
    count(a.id) FILTER(WHERE a.status='accepted')::int AS accepted,count(a.id) FILTER(WHERE a.status='dismissed')::int AS dismissed,
    count(a.id) FILTER(WHERE a.status='suggested')::int AS suggested
    FROM vbe44tzkgsjg_task_items i LEFT JOIN vbe44tzkgsjg_ai_labels a ON a.task_item_id=i.id WHERE i.task_id=$1 GROUP BY i.id ORDER BY i.id`,[task.id]);
   console.log('calls',JSON.stringify(calls.rows));
   const diff=await readReviewDiff(task.id);
   console.log('diff',JSON.stringify({taskId:task.id,aiSuggestions:diff.aiSuggestions,handling:diff.handling,counts:diff.counts,coverageRuns:diff.coverage.length}));
   for(const call of calls.rows.filter(r=>r.audit_status==='audited')) {
    const rows=diff.rows.filter(r=>r.taskItemId===call.id);
    const ids=new Set(rows.map(r=>r.ai?.id).filter(Boolean));
    console.log('auditedCall',JSON.stringify({item:call.id,session:call.session_id,distinctSuggestions:ids.size,rows:rows.map(r=>({turn:r.turnIndex,ai:r.ai?.id,status:r.ai?.status,human:r.human?.id,valid:r.human?.valid,tags:r.tags}))}));
    if(call.suggestions===7 && call.accepted===3 && call.dismissed===2 && call.suggested===2) {
      assert.equal(ids.size,7);assert.equal(rows.length,7);
      assert.equal(rows.filter(r=>r.tags.includes('判定一致')).length,3);
      assert.equal(rows.filter(r=>r.tags.includes('疑似误报（AI拒绝）')).length,2);
      assert.equal(rows.filter(r=>r.tags.includes('待审核')).length,2);
      console.log('PASS: real 7=3+2+2 preserved');
    }
   }
  }
 } finally {await c.query('ROLLBACK');await c.end();}
}
main().then(()=>process.exit(0)).catch(()=>{console.error('只读核验失败（已隐藏连接详情）');process.exit(1);});
