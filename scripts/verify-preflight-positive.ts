// Positive fail-closed preflight test: real main URL through checkPublishDatabase
// with the expanded contract. Credentials stay in memory.
import fs from 'node:fs';
import dotenv from 'dotenv';
import { checkPublishDatabase } from '../lib/production-schema';
const root = '/workspace/vbe44tzkgsjg';
async function main() {
  const env = { ...process.env, ...dotenv.parse(fs.readFileSync(root + '/.env.local')) };
  const base = (env.POD_DEPLOYMENT_SERVICE_URL || 'https://rush-pod-server-test.zhenguanyu.com').replace(/\/pod\/api\/?$/, '');
  const data = await (await fetch(base + '/pod/api/supabase/query', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ workspaceId: 'fancy-aloe-c0ed494x' }) })).json();
  const branch = data.data.branches.find((b: { branchName: string }) => b.branchName === 'main');
  await checkPublishDatabase(branch.dbConnectionUrl);
  console.log('POSITIVE: real main passes expanded contract (25 tables incl. annotation_requests)');
  // Negative: wrong host must be blocked
  try {
    await checkPublishDatabase('postgresql://u:p@localhost:5432/db');
    console.log('NEGATIVE FAILED: localhost accepted (must not happen)');
    process.exitCode = 1;
  } catch (e) {
    console.log('NEGATIVE OK: non-main target blocked:', e instanceof Error ? e.message.slice(0, 80) : e);
  }
}
main().catch(e => { console.error('Preflight verify failed', e instanceof Error ? e.message.slice(0, 120) : e); process.exitCode = 1; });
