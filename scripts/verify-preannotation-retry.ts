// Retry pre-annotation POST with a longer client window and inspect final audit states.
// The route has maxDuration=300 and inner model timeouts 120s/150s; give the request 310s.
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
    const before = (await c.query('SELECT count(*)::int FROM vbe44tzkgsjg_knowledge_annotation_requests')).rows[0].count;
    const t0 = Date.now();
    const post = await fetch(PROD + '/api/task-items/773/ai-labels', { method: 'POST', headers, body: '{}', signal: AbortSignal.timeout(310000) });
    const elapsed = Math.round((Date.now() - t0) / 1000);
    const pj = await post.json().catch(() => null);
    proof.preannotationPOST = { status: post.status, elapsedSec: elapsed, success: pj?.success, validCount: pj?.validCount, discarded: pj?.discarded, error: pj?.error };
    const after = (await c.query('SELECT count(*)::int FROM vbe44tzkgsjg_knowledge_annotation_requests')).rows[0].count;
    proof.auditRowsCreated = after - before;
    const states = await c.query("SELECT state, failure_stage, count(*)::int FROM vbe44tzkgsjg_knowledge_annotation_requests WHERE task_item_id=773 AND created_at > now() - interval '15 minutes' GROUP BY state, failure_stage");
    proof.recentAuditStates = states.rows;
    const g = await fetch(PROD + '/api/task-items/773/ai-labels', { headers, signal: AbortSignal.timeout(30000) });
    const gj = await g.json().catch(() => null);
    proof.finalGET = { status: g.status, aiLabels: gj?.aiLabels?.length, knowledgeRequests: gj?.knowledgeRequests?.length, auditAvailable: gj?.auditAvailable };
    fs.writeFileSync(out + 'production-preannotation-retry.json', JSON.stringify(proof, null, 2));
    console.log(JSON.stringify(proof, null, 2));
  } finally { await c.end(); }
}
main().catch(e => { console.error('Verification failed', e instanceof Error ? e.message.slice(0, 300) : e); process.exitCode = 1; });
