import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeMinute, parsePromptRows, importPromptsOnly } from '../lib/prompt-only-import';
import { validateUserPromptMigration } from '../lib/user-prompt-migration';

test('string minute normalization and invalid dates', () => {
  assert.equal(normalizeMinute('2026/11/03 14:09'), '2026-11-03 14:09');
  assert.equal(normalizeMinute('2026-11-03 14:09:48'), '2026-11-03 14:09');
  for (const value of ['2026/02/29 14:09','2026-11-03 25:00','hash123']) assert.equal(normalizeMinute(value), null);
});
test('all prompt headers, no transcript required, preserve value', () => {
  for (const header of ['userPrompt','userprompt','user_prompt','user prompt']) {
    assert.equal(parsePromptRows(`用户ID,接通时间,${header}\nu,2026/11/03 14:09, hello `)[0].prompt, ' hello ');
  }
  assert.throws(() => parsePromptRows('用户ID,接通时间\nu,t'));
});
test('strict single migration rejects other SQL', () => {
  const sql = 'ALTER TABLE vbe44tzkgsjg_sessions ADD COLUMN IF NOT EXISTS user_prompt TEXT;';
  assert.equal(validateUserPromptMigration('-- comment\n'+sql), sql);
  for (const bad of [sql+'SELECT 1;',sql.replace('TEXT','INT'),sql.replace('vbe44tzkgsjg_sessions','other')]) assert.throws(() => validateUserPromptMigration(bad));
});
test('classification, locks, parameterized conditional update, idempotency', async () => {
  const saved = new Map<number,string>(); let begins = 0, commits = 0;
  const client = { release() {}, async query(sql: string, params?: unknown[]) {
    if (sql === 'BEGIN') begins++;
    if (sql === 'COMMIT') commits++;
    if (sql.startsWith('SELECT')) {
      assert.match(sql, /ORDER BY id FOR UPDATE/); assert.doesNotMatch(sql,/call_time/);
      const user = params![0];
      return { rows: user === 'missing' ? [] : (user === 'ambiguous' ? [1,2] : [1]).map(id => ({ id, session_key: `${user}__2026-11-03 14:09:48`, user_prompt: saved.get(id) ?? null })) };
    }
    if (sql.startsWith('UPDATE')) { assert.match(sql,/user_prompt IS NULL OR btrim/); const id = params![0] as number; if (saved.has(id)) return { rowCount: 0 }; saved.set(id, params![1] as string); return { rowCount: 1 }; }
    return { rows: [] };
  } };
  const acquire = async () => client as unknown as Awaited<ReturnType<typeof import('../lib/db').getClient>>;
  const csv = '用户ID,接通时间,userPrompt\nu,2026/11/03 14:09,secret\nmissing,2026/11/03 14:09,p\nambiguous,2026/11/03 14:09,p\nu,2026/11/03 14:09, ';
  const first = await importPromptsOnly(csv, acquire);
  assert.deepEqual([first.total,first.updated,first.existing,first.unmatched,first.ambiguous,first.emptyPrompt],[4,1,0,1,1,1]);
  assert.equal(first.unmatchedRows.length,1);
  assert.equal((await importPromptsOnly(csv,acquire)).updated,0);
  await importPromptsOnly('用户ID,接通时间,userPrompt\n'+Array(501).fill('u,2026/11/03 14:09,').join('\n'),acquire);
  assert.equal(begins,4); assert.equal(commits,4);
});
