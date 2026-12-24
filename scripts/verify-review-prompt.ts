import assert from 'node:assert/strict';
import { queryOne, TABLES } from '../lib/db';
import { createSessionToken } from '../lib/auth';
import { readReviewDiff } from '../lib/ai-review-diff-query';
import { evidenceForRule } from '../lib/review-prompt-core';
async function main() {
  const admin=await queryOne<{name:string}>(`SELECT name FROM ${TABLES.members} WHERE role='admin' LIMIT 1`);
  const task=await queryOne<{id:number}>(`SELECT id FROM ${TABLES.tasks} ORDER BY id LIMIT 1`);
  assert.ok(admin&&task,'Need existing admin and task');
  const base=`${process.env.PROMPT_REVIEW_VERIFY_ORIGIN || 'http://localhost:8026'}/api/tasks/${task.id}/prompt-review`;
  const cookie=`eval_anno_session=${createSessionToken(admin.name)}`;
  let response=await fetch(base,{headers:{cookie}});
  assert.equal(response.status,200);
  const data=await response.json(); assert.ok('record' in data);
  console.log('Admin GET 200; history table readable');
  response=await fetch(base,{method:'POST',headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify({action:'apply'})});
  assert.equal(response.status,400); console.log('Admin apply request rejected 400');
  response=await fetch(base,{headers:{cookie:`eval_anno_session=${createSessionToken('__prompt_review_nonmember_test__')}`}});
  assert.equal(response.status,403); console.log('Nonmember GET rejected 403');
  const diff=await readReviewDiff(task.id);
  const rule=await queryOne<{name:string;prompt:string}>(`SELECT name,prompt FROM ${TABLES.customTags} ORDER BY id LIMIT 1`);
  assert.ok(rule&&typeof rule.prompt==='string');
  const evidence=evidenceForRule(diff.rows,rule.name);
  assert.ok(evidence.every(r=>r.human?.valid && !!r.ai));
  console.log(`Live diff query and custom_tags.prompt verified; ${diff.rows.length} aligned rows; ${evidence.length} eligible for first rule`);
  const anyEligible=diff.rows.some(r=>[r.aiType,r.humanType].some(name=>name&&evidenceForRule([r],name).length));
  if (!anyEligible) {
    response=await fetch(base,{method:'POST',headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify({action:'generate'})});
    assert.equal(response.status,200);
    const generated=await response.json();
    assert.ok(generated.record.result.every((r:{status:string;after:unknown})=>r.status==='insufficient'&&r.after===null));
    const saved=await (await fetch(base,{headers:{cookie}})).json();
    assert.equal(saved.record.id,generated.record.id);
    console.log('No-evidence generation POST 200, all insufficient, persisted history reread verified (no model call)');
  } else console.log('Evidence exists: paid gateway generation intentionally not triggered by HTTP verification');
}
main().then(()=>process.exit(0)).catch(e=>{console.error(e instanceof Error?e.message:'Verification failed');process.exit(1);});
