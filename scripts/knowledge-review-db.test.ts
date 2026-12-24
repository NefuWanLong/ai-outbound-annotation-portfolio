import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import pg from 'pg';
import { KNOWLEDGE_REVIEW_CONDITION } from '../lib/evalset';

// 真实 PostgreSQL 执行筛选表达式，所有输入均为 CTE，不写用户表。
test('PostgreSQL只读行为：实际missed状态、拒绝优先、混合整通、免审、无效和草稿', async (t) => {
  const require = createRequire(import.meta.url);
  const nextRequire = createRequire(require.resolve('next/package.json'));
  nextRequire('@next/env').loadEnvConfig(process.cwd());
  if (!process.env.USER_POSTGRESQL_URL) return t.skip('数据库连接未配置');
  const client = new pg.Client({ connectionString: process.env.USER_POSTGRESQL_URL, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 5000 });
  await client.connect();
  try {
    await client.query('BEGIN READ ONLY');
    const condition = KNOWLEDGE_REVIEW_CONDITION.replaceAll('vbe44tzkgsjg_label_reviews', 'reviews');
    const cases = [
      { name: '审核通过，整通拒绝仍保留', decision: 'approved', expected: true },
      { name: '每日免审任务实际完成审查，整通拒绝的通过标签保留', needsReview: false, decision: 'approved', expected: true },
      { name: '审查补标的实际rejected存储', missed: true, decision: 'rejected', reason: '漏标（审查人标记）', latest: 'missed', expected: true },
      { name: '补标后明确拒绝优先', missed: true, decision: 'rejected', reason: '漏标（审查人标记）', latest: 'rejected', expected: false },
      { name: '补标原因不合理拒绝', missed: true, decision: 'rejected', reason: '不合理', rejectType: 'unreasonable_reason', latest: 'rejected', expected: false },
      { name: '无审查记录不作为确认补标', missed: true, decision: 'rejected', reason: '漏标（审查人标记）', expected: false },
      { name: '未审补标排除', missed: true, decision: 'rejected', reason: '漏标（审查人标记）', latest: 'missed', audited: false, expected: false },
      { name: '免审正式提交', needsReview: false, status: 'approved', decision: null, expected: true },
      { name: '免审明确拒绝排除', needsReview: false, status: 'approved', decision: 'rejected', expected: false },
      { name: '免审草稿排除', needsReview: false, status: 'in_progress', decision: null, expected: false },
      { name: '免审未正式提交排除', needsReview: false, status: 'approved', decision: null, submitted: false, expected: false },
      { name: '无效整通的approved也排除', decision: 'approved', note: '原始数据无效', expected: false },
      { name: '待审排除', decision: 'approved', status: 'pending_review', expected: false },
    ];
    const textTypes = await client.query(`WITH tags(name,category) AS (VALUES ('自定义语音', 'TTS'))
      SELECT pt FROM jsonb_array_elements_text($1::jsonb) pt
      WHERE btrim(pt) <> '' AND pt !~* '^TTS([｜|:： /-]|$)'
      AND NOT EXISTS (SELECT 1 FROM tags ct WHERE ct.name=pt AND upper(btrim(ct.category))='TTS')`,
      [JSON.stringify(['TTS｜语速异常', '自定义语音', '05｜死循环'])]);
    assert.deepEqual(textTypes.rows.map(r => r.pt), ['05｜死循环']);
    for (const c of cases) {
      const result = await client.query(`WITH
        t AS (SELECT $1::boolean AS needs_review),
        i AS (SELECT $2::text AS status, $3::text AS audit_status, $4::text AS reject_note,
          CASE WHEN $5::boolean THEN now() ELSE NULL END AS submitted_at),
        l AS (SELECT 1 AS task_item_id, 5 AS turn_index, $6::text AS review_decision,
          $7::boolean AS missed, $8::text AS review_reason, $9::text AS reject_type,
          'reviewer'::text AS reviewed_by, now() AS reviewed_at),
        reviews AS (SELECT 1 AS id, 1 AS task_item_id, 5 AS turn_index, $10::text AS decision)
        SELECT COALESCE((${condition}), FALSE) AS eligible FROM t CROSS JOIN i CROSS JOIN l`,
      [c.needsReview ?? true, c.status ?? 'rejected', c.audited === false ? 'unaudited' : 'audited', c.note ?? null,
        c.submitted !== false, c.decision, c.missed ?? false, c.reason ?? null, c.rejectType ?? null, c.latest ?? null]);
      assert.equal(result.rows[0].eligible, c.expected, c.name);
    }
  } finally {
    await client.query('ROLLBACK');
    await client.end();
  }
});
