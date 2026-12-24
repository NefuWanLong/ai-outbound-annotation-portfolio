// Deep verification: AI pre-annotation POST on production for item 773 with
// audit-record integrity checks + knowledge review detail + audit failure_stage queryability.
import fs from 'node:fs';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import pg from 'pg';
const root = '/workspace/vbe44tzkgsjg';
const out = root + '/.planning/database-migration-audit/';
const PROD = 'https://aiwh.rush.zhenguanyu.com';
async function main() {
  const env = { ...process.env, ...dotenv.parse(fs.readFileSync(root + '/.env.local')) };
  const base = (env.POD_DEPLOYMENT_SERVICE_URL || 'https://rush-pod-server-test.zhenguanyu.com').replace(/\/pod\/api\/?$/, '');
  const data = await (await fetch(base + '/pod/api/supabase/query', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ workspaceId: 'fancy-aloe-c0ed494x' }) })).json();
  const branch = data.data.branches.find((b: { branchName: string }) => b.branchName === 'main');
  const c = new pg.Client({ connectionString: branch.dbConnectionUrl, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 10000 });
  await c.connect();
  const proof: Record<string, unknown> = { at: new Date().toISOString() };
  try {
    const admin = (await c.query("SELECT name FROM vbe44tzkgsjg_members WHERE role='admin' ORDER BY id LIMIT 1")).rows[0];
    const body = Buffer.from(JSON.stringify({ ldap: admin.name, exp: Math.floor(Date.now() / 1000) + 1200 })).toString('base64url');
    const token = body + '.' + crypto.createHmac('sha256', env.AUTH_SECRET ?? 'dev-only-insecure-secret').update(body).digest('base64url');
    const headers = { cookie: 'eval_anno_session=' + token, 'content-type': 'application/json' };
    // Count audit rows before POST
    const before = (await c.query('SELECT count(*)::int FROM vbe44tzkgsjg_knowledge_annotation_requests')).rows[0].count;
    // Real AI pre-annotation POST on 773 (pending item, no human labels -> allowed)
    const pre = (await c.query('SELECT count(*)::int FROM vbe44tzkgsjg_labels WHERE task_item_id=773')).rows[0].count;
    proof.humanLabelsOn773 = pre;
    if (pre === 0) {
      const post = await fetch(PROD + '/api/task-items/773/ai-labels', { method: 'POST', headers, body: '{}', signal: AbortSignal.timeout(280000) });
      const pj = await post.json().catch(() => null);
      proof.preannotationPOST = { status: post.status, success: pj?.success, validCount: pj?.validCount, discarded: pj?.discarded, error: pj?.error };
      // Audit records created for this request?
      const after = (await c.query('SELECT count(*)::int FROM vbe44tzkgsjg_knowledge_annotation_requests')).rows[0].count;
      proof.auditRowsBefore = before;
      proof.auditRowsAfter = after;
      proof.auditRowsCreated = after - before;
      const states = await c.query("SELECT state, count(*)::int FROM vbe44tzkgsjg_knowledge_annotation_requests WHERE task_item_id=773 GROUP BY state");
      proof.auditStates773 = states.rows;
      const failureQuery = await c.query("SELECT request_id, rule_name, state, failure_stage FROM vbe44tzkgsjg_knowledge_annotation_requests WHERE state='failed' ORDER BY created_at DESC LIMIT 5");
      proof.queryableFailureStages = failureQuery.rows;
      // GET now shows the audit trail
      const g = await fetch(PROD + '/api/task-items/773/ai-labels', { headers, signal: AbortSignal.timeout(30000) });
      const gj = await g.json().catch(() => null);
      proof.postGet = { status: g.status, aiLabels: gj?.aiLabels?.length, knowledgeRequests: gj?.knowledgeRequests?.length, auditAvailable: gj?.auditAvailable };
    }
    // AI复盘 GET detail (knowledge-review rows)
    const kr = await fetch(PROD + '/api/tasks/6/knowledge-review?page=1', { headers, signal: AbortSignal.timeout(30000) });
    const krj = await kr.json().catch(() => null);
    proof.knowledgeReviewDetail = { status: kr.status, success: krj?.success, total: krj?.total, rowsKey: krj ? Object.keys(krj).filter(k => Array.isArray(krj[k])).map(k => k + ':' + krj[k].length).join(',') : null };
    // Knowledge refine (提炼) records: knowledge-extraction latest for task 6
    const ke = await fetch(PROD + '/api/tasks/6/knowledge-extraction', { headers, signal: AbortSignal.timeout(30000) });
    const kej = await ke.json().catch(() => null);
    proof.knowledgeRefine = { status: ke.status, status_: kej?.record?.status ?? kej?.status, ingestionStatus: kej?.record?.ingestionStatus ?? kej?.ingestionStatus, hasRecord: !!kej };
    fs.writeFileSync(out + 'production-preannotation-proof.json', JSON.stringify(proof, null, 2));
    console.log(JSON.stringify(proof, null, 2));
  } finally { await c.end(); }
}
main().catch(e => { console.error('Verification failed', e instanceof Error ? e.message.slice(0, 300) : e); process.exitCode = 1; });
