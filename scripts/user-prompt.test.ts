import type pg from 'pg';
import { POST } from '../app/api/import/csv/route';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseCsv, csvRowsToCallRecords } from '../lib/parse';
test('mock import: missing column rolls back; concurrent fill rowCount zero never counts update', async () => {
  const old = global.__evalPgPool;
  try {
    for (const mode of ['missing', 'race', 'filled']) {
      const calls: string[] = [];
      global.__evalPgPool = { connect: async () => ({
        query: async (sql: string) => {
          calls.push(sql);
          if (sql.includes('pg_attribute')) return { rows: [{ present: mode !== 'missing' }] };
          if (sql.includes('SELECT id, user_prompt')) return { rows: [{ id: 7, user_prompt: null }] };
          if (sql.startsWith('UPDATE')) return { rows: [], rowCount: mode === 'filled' ? 1 : 0 };
          if (sql.includes('count(*)')) return { rows: [{ total: '1' }] };
          return { rows: [] };
        }, release() {},
      }) } as unknown as pg.Pool;
      const form = new FormData();
      form.set('file', new File(['用户ID,通话记录,user_prompt\n1,"1. AI: hello",new'], 'test.csv'));
      const response = await POST(new Request('http://localhost/api/import/csv', { method: 'POST', body: form }));
      const events = (await response.text()).trim().split('\n').map(s => JSON.parse(s));
      const last = events.at(-1);
      if (mode === 'missing') {
        assert.equal(last.type, 'error');
        assert.match(last.error, /待执行增量迁移/);
        assert.ok(calls.includes('ROLLBACK'));
        assert.ok(!calls.some(s => /^(UPDATE|INSERT)/.test(s)));
      } else {
        assert.equal(last.type, 'done');
        assert.equal(last.updated, mode === 'filled' ? 1 : 0);
        assert.ok(!calls.some(s => s.startsWith('INSERT')));
        assert.ok(calls.includes('COMMIT'));
      }
    }
  } finally { global.__evalPgPool = old; }
});
const root = path.resolve(__dirname, '..');
const source = (p: string) => readFileSync(path.join(root, p), 'utf8');
for (const header of ['user_prompt', 'userprompt', 'userpromt']) {
  test(`CSV ${header}: empty and long multiline`, () => {
    for (const value of ['', '第一行\n"引用",第二行\n' + '长文本'.repeat(10000)]) {
      const csv = `用户ID,通话记录,${header}\n1,"1. AI: hello","${value.replace(/"/g, '""')}"`;
      const parsed = csvRowsToCallRecords(parseCsv(csv));
      assert.equal(parsed.errors.length, 0);
      assert.equal(parsed.records[0].userPrompt, value.trim() || null);
    }
  });
}
test('all optional metadata reads avoid a direct missing-column reference', () => {
  for (const p of ['app/api/sessions/route.ts', 'app/api/sessions/export/route.ts']) {
    const text = source(p);
    assert.ok(text.includes("to_jsonb(s)->>'user_prompt'"));
    assert.ok(!text.includes('s.user_prompt'));
  }
});
test('import fails before writes on missing column; atomic fill counts actual affected rows', () => {
  const text = source('app/api/import/csv/route.ts');
  assert.ok(text.indexOf('attrelid = to_regclass($1)') < text.indexOf('for (let i'));
  assert.match(text, /attnum > 0 AND NOT attisdropped/);
  assert.match(text, /AND \(user_prompt IS NULL OR btrim\(user_prompt\) = ''\)/);
  assert.match(text, /updated \+= filled.rowCount \?\? 0/);
  assert.match(text, /UPDATE \$\{TABLES.sessions\} SET user_prompt = \$2 WHERE id = \$1/);
  assert.ok(!/ALTER TABLE|DELETE FROM/.test(text));
});
test('single migration is additive only and packaging never executes SQL', () => {
  const sql = source('supabase/migrations/20261211030000_add_sessions_user_prompt.sql');
  assert.equal(sql.replace(/--[^\n]*/g, '').trim(), 'ALTER TABLE vbe44tzkgsjg_sessions ADD COLUMN IF NOT EXISTS user_prompt TEXT;');
  assert.ok(!source('scripts/package-user-prompt-migration.ts').includes('.query('));
});
