// E2E: simulate a DB whose labels table lacks ai_source_snapshot_id and verify
// POST /api/task-items/:id/labels still saves (no 42703), provenance carry skipped.
import type pg from 'pg';
import assert from 'node:assert/strict';
import { createSessionToken, SESSION_COOKIE } from '../lib/auth';
import { POST } from '../app/api/task-items/[id]/labels/route';

const calls: { sql: string; args?: unknown[] }[] = [];
let released = false;
global.__evalPgPool = {
  connect: async () => ({
    query: async (sql: string, args?: unknown[]) => {
      calls.push({ sql, args });
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('FROM vbe44tzkgsjg_task_items i')) {
        return { rows: [{ id: 1, sessionId: 10, status: 'in_progress', assignee: 'dev-test', needsReview: true }] };
      }
      if (sql.includes('FROM vbe44tzkgsjg_turns') && sql.includes('role')) return { rows: [{ turnIndex: 0, role: 'assistant' }] };
      if (sql.includes('FROM vbe44tzkgsjg_turns') && sql.includes('ORDER BY turn_index')) {
        return { rows: [{ turnIndex: 0, role: 'assistant', text: 'hello' }] };
      }
      // old labels snapshot: to_jsonb read on a table WITHOUT the column -> NULL
      if (sql.includes('to_jsonb(l)')) return { rows: [] };
      return { rows: [] };
    },
    release: () => { released = true; },
  }),
} as unknown as pg.Pool;

async function main() {
const res = await POST(
  new Request('http://localhost/api/task-items/1/labels', {
    method: 'POST',
    headers: { cookie: `${SESSION_COOKIE}=${createSessionToken('dev-test')}` },
    body: JSON.stringify({
      action: 'save',
      labels: [{ turnIndex: 0, speaker: 'assistant', problemTypes: ['被打断后重复原话'], severity: '中', comment: 'r', expectedBehavior: '', contextRange: { mode: 'full' } }],
    }),
  }),
  { params: Promise.resolve({ id: '1' }) }
);
const body = await res.json();
assert.equal(res.status, 200, `expected 200 got ${res.status}: ${JSON.stringify(body)}`);
assert.equal(body.success, true);
assert.ok(calls.some((c) => c.sql.includes('to_jsonb(l)')));
assert.ok(!calls.some((c) => c.sql.includes('SELECT ai_source_snapshot_id')), 'must not select the bare column');
assert.ok(calls.some((c) => c.sql === 'COMMIT'));
assert.ok(released);
console.log('E2E missing-column save PASS:', body.savedLabels, 'label(s) saved');
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
