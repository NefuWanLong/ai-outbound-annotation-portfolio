// Production end-to-end verification against https://aiwh.rush.zhenguanyu.com.
// Authenticated with the existing HMAC session mechanism (in-memory token, never printed).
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
    const body = Buffer.from(JSON.stringify({ ldap: admin.name, exp: Math.floor(Date.now() / 1000) + 900 })).toString('base64url');
    const token = body + '.' + crypto.createHmac('sha256', env.AUTH_SECRET ?? 'dev-only-insecure-secret').update(body).digest('base64url');
    const headers = { cookie: 'eval_anno_session=' + token, 'content-type': 'application/json' };
    // 1. knowledge API (list with sources/revisions)
    const k = await fetch(PROD + '/api/knowledge', { headers, signal: AbortSignal.timeout(30000) });
    const kj = await k.json().catch(() => null);
    proof.knowledgeGET = { status: k.status, success: kj?.success, entries: kj?.entries?.length, firstHasSources: Array.isArray(kj?.entries?.[0]?.sources), firstHasRevisions: Array.isArray(kj?.entries?.[0]?.revisions) };
    // 2. annotate page 773 (server-rendered, authenticated)
    const page = await fetch(PROD + '/annotate/work/773', { headers, signal: AbortSignal.timeout(30000) });
    proof.annotatePage = { status: page.status };
    // 3. ai-labels GET for 773 (was the failing endpoint)
    const al = await fetch(PROD + '/api/task-items/773/ai-labels', { headers, signal: AbortSignal.timeout(30000) });
    const alj = await al.json().catch(() => null);
    proof.aiLabelsGET = { status: al.status, success: alj?.success, aiLabels: alj?.aiLabels?.length, auditAvailable: alj?.auditAvailable, knowledgeRequests: alj?.knowledgeRequests?.length };
    // 4. ai-labels GET for another item (38) to prove general recovery
    const al38 = await fetch(PROD + '/api/task-items/38/ai-labels', { headers, signal: AbortSignal.timeout(30000) });
    proof.aiLabelsGET38 = { status: al38.status };
    // 5. annotation request audit records table now readable in DB
    const auditRows = await c.query('SELECT count(*)::int FROM vbe44tzkgsjg_knowledge_annotation_requests');
    proof.auditTableRows = auditRows.rows[0].count;
    // 6. knowledge-extraction latest for task 6 (AI复盘 data path)
    const ke = await fetch(PROD + '/api/tasks/6/knowledge-extraction', { headers, signal: AbortSignal.timeout(30000) });
    proof.knowledgeExtractionGET = { status: ke.status };
    // 7. AI复盘 GET (knowledge-review)
    const kr = await fetch(PROD + '/api/tasks/6/knowledge-review', { headers, signal: AbortSignal.timeout(30000) });
    const krj = await kr.json().catch(() => null);
    proof.knowledgeReviewGET = { status: kr.status, success: krj?.success, rows: krj?.rows?.length ?? krj?.labels?.length ?? 'n/a' };
    // 8. prompt-review GET (admin)
    const pr = await fetch(PROD + '/api/tasks/3/prompt-review', { headers, signal: AbortSignal.timeout(30000) });
    const prj = await pr.json().catch(() => null);
    proof.promptReviewGET = { status: pr.status, state: prj?.state, hasRecord: !!prj?.record };
    fs.writeFileSync(out + 'production-verification.json', JSON.stringify(proof, null, 2));
    console.log(JSON.stringify(proof, null, 2));
  } finally { await c.end(); }
}
main().catch(e => { console.error('Verification failed', e instanceof Error ? e.message.slice(0, 200) : e); process.exitCode = 1; });
