import { test } from 'node:test';
import assert from 'node:assert/strict';
import type pg from 'pg';
import { parseAllDocuments } from 'yaml';
import { GET } from '../app/api/evalsets/[id]/export/route';
import { parseCsv } from '../lib/parse';

test('export preserves complete session prompt, turns, labels and all filters without writes', async () => {
  const old = global.__evalPgPool;
  const prompt = '  quoted "prompt", colon: yes\n第二行\n' + 'long '.repeat(3000);
  const calls: { sql: string; params: unknown[] }[] = [];
  global.__evalPgPool = { query: async (sql: string, params: unknown[]) => {
    calls.push({ sql, params });
    if (sql.includes('SELECT name')) return { rows: [{ name: 'test' }] };
    return { rows: [prompt, null, ''].map((userPrompt, i) => ({
      id: i + 1, taskItemId: 7, sessionId: 9, turnIndex: 4,
      speaker: 'assistant', problemTypes: ['tag'], severity: '中', comment: 'note',
      expectedBehavior: 'expected', contextRange: { mode: 'full' }, annotator: 'tester',
      userPrompt, sessionUserId: 'user', taskTitle: 'task', targetText: 'original',
      fullContext: [{ turn: 2, role: 'user', text: 'unchanged' }],
    })) };
  } } as unknown as pg.Pool;
  try {
    const suffix = '&taskId=3&severity=中&problemType=tag&caseId=case_9&addedFrom=2026-12-01&addedTo=2026-12-11';
    const run = (format: string) => GET(new Request(`http://localhost/api/evalsets/1/export?format=${format}${suffix}`), { params: Promise.resolve({ id: '1' }) });
    const yaml = await run('yaml');
    assert.equal(yaml.status, 200);
    const docs = parseAllDocuments(await yaml.text()).map(d => d.toJS());
    assert.deepEqual(docs.map(d => d.user_prompt), [prompt, null, '']);
    assert.deepEqual(docs[0].messages, [{ role: 'user', content: 'unchanged' }]);
    assert.equal(docs[0].target_turn.turn, 4);
    assert.equal(docs[0].target_turn.original_text, 'original');
    assert.deepEqual(docs[0].label.problem_types, ['tag']);
    const csv = await run('csv');
    const parsed = parseCsv((await csv.text()).replace(/^\uFEFF/, ''));
    const column = parsed[0].indexOf('user_prompt');
    assert.ok(column >= 0);
    assert.deepEqual(parsed.slice(1).map(r => r[column]), [prompt, '', '']);
    for (const { sql, params } of calls.filter(c => !c.sql.includes('SELECT name'))) {
      assert.match(sql, /to_jsonb\(s\)->>'user_prompt'/);
      assert.match(sql, /ORDER BY t2.turn_index/);
      assert.deepEqual(params, [1, '中', '%tag%', 3, '%case\\_9%', '2026-12-01', '2026-12-11']);
      assert.doesNotMatch(sql, /\b(INSERT|UPDATE|DELETE|ALTER)\b/);
    }
  } finally { global.__evalPgPool = old; }
});
