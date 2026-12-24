import { test } from 'node:test';
import { reviewContextWindow } from '../lib/review-context';

test('长对话默认目标及前5条，更早和全部按条目展开且不修改历史', () => {
  const turns = Array.from({ length: 101 }, (_, n) => ({ turnIndex: n * 2 }));
  assert.deepEqual(reviewContextWindow(turns).map(t => t.turnIndex), [190,192,194,196,198,200]);
  assert.equal(reviewContextWindow(turns, 11).length, 11);
  assert.deepEqual(reviewContextWindow(turns, turns.length), turns);
  assert.equal(turns.length, 101);
  assert.deepEqual(reviewContextWindow(turns.slice(0, 2)), turns.slice(0, 2));
});
import assert from 'node:assert/strict';
import type pg from 'pg';
import { readFileSync } from 'node:fs';
import { queryKnowledgeReview, KNOWLEDGE_REVIEW_CONDITION, ELIGIBLE_CONDITION } from '../lib/evalset';
import { GET } from '../app/api/tasks/[id]/knowledge-review/route';
import { createSessionToken, SESSION_COOKIE } from '../lib/auth';

test('复盘复用候选口径并严格约束提交和审查，不改变原候选池', () => {
  assert.match(KNOWLEDGE_REVIEW_CONDITION, /l.review_decision IS DISTINCT FROM 'rejected'/);
  assert.match(KNOWLEDGE_REVIEW_CONDITION, /l.review_reason = '漏标（审查人标记）'/);
  assert.match(KNOWLEDGE_REVIEW_CONDITION, /ORDER BY lr.id DESC LIMIT 1\) = 'missed'/);
  assert.match(KNOWLEDGE_REVIEW_CONDITION, /l.reject_type IS NULL/);
  assert.match(KNOWLEDGE_REVIEW_CONDITION, /COALESCE\(i.reject_note/);
  assert.match(KNOWLEDGE_REVIEW_CONDITION, /submitted_at IS NOT NULL/);
  assert.match(KNOWLEDGE_REVIEW_CONDITION, /audit_status = 'audited'/);
  assert.match(KNOWLEDGE_REVIEW_CONDITION, /i.status IN \('approved', 'rejected'\)/);
  assert.equal(ELIGIBLE_CONDITION, "(t.needs_review = FALSE OR l.review_decision = 'approved' OR l.missed = TRUE)");
});

test('全量统计先于分页，TTS按标签排除，精确类型筛选且只读', async () => {
  const old = global.__evalPgPool;
  global.__evalPgPool = { query: async (sql: string, params: unknown[]) => {
    assert.match(sql, /count\(DISTINCT "sessionId"\)/);
    assert.match(sql, /upper\(btrim\(ct.category\)\) = 'TTS'/);
    assert.match(sql, /pt !~\*/);
    assert.match(sql, /"textTypes" \? \$2/);
    assert.match(sql, /LIMIT 30 OFFSET \$3/);
    assert.doesNotMatch(sql, /LIMIT 500|\b(INSERT|UPDATE|DELETE|ALTER)\b/);
    assert.deepEqual(params, [8, '其他文本类', 30]);
    return { rows: [{ total: 650, eligibleCalls: 600, filteredTotal: 1, types: ['其他文本类'], samples: [{ id: 1, severity: '高', textTypes: ['其他文本类'], problemTypes: ['TTS｜语速异常', '其他文本类'] }] }] };
  } } as unknown as pg.Pool;
  try {
    const result = await queryKnowledgeReview(8, 2, '其他文本类');
    assert.equal(result.total, 650);
    assert.deepEqual(result.samples[0].problemTypes, ['其他文本类']);
  } finally { global.__evalPgPool = old; }
});

test('弹窗外壳只读、保留提炼挂载，任务入口不限制完成状态', () => {
  const ui = readFileSync(new URL('../app/_components/knowledge-review.tsx', import.meta.url), 'utf8');
  assert.match(ui, /<KnowledgeExtraction taskId=\{taskId\}/);
  assert.match(ui, /showModal\(\)/);
  assert.match(ui, /AbortController/);
  assert.doesNotMatch(ui, /method:\s*['"]POST|\/ai-labels|\/api\/knowledge/);
  const tasks = readFileSync(new URL('../app/admin/tasks/page.tsx', import.meta.url), 'utf8');
  assert.match(tasks, /setKnowledgeReviewTaskId\(t.id\)/);
});

test('上下文严格限定任务和有效标注，不因原标注最近N范围截断完整历史', async () => {
  const old = global.__evalPgPool;
  global.__evalPgPool = { query: async (sql: string, params: unknown[]) => {
    assert.doesNotMatch(sql, /\b(INSERT|UPDATE|DELETE|ALTER)\b/);
    if (sql.includes('SELECT role')) return { rows: [{ role: 'admin' }] };
    if (sql.includes('GROUP BY t.id')) return { rows: [{ title: '历史任务', total: 1 }] };
    if (sql.includes('l.id=$2')) {
      assert.deepEqual(params, [8, 19]);
      assert.match(sql, /l.review_decision = 'approved'/);
      assert.match(sql, /TTS/);
      return { rows: [{ sessionId: 3, turnIndex: 7, contextRange: { mode: 'last_n', n: 2 } }] };
    }
    assert.deepEqual(params, [3, 7]);
    assert.doesNotMatch(sql, /LIMIT/);
    assert.match(sql, /turn_index <= \$2/);
    return { rows: [{ turnIndex: 5, role: 'user', text: 'context' }, { turnIndex: 7, role: 'assistant', text: 'target' }] };
  } } as unknown as pg.Pool;
  try {
    const response = await GET(new Request('http://localhost/api/tasks/8/knowledge-review?labelId=19', {
      headers: { cookie: `${SESSION_COOKIE}=${createSessionToken('test')}` },
    }), { params: Promise.resolve({ id: '8' }) });
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).turns.map((t: { turnIndex: number }) => t.turnIndex), [5, 7]);
  } finally { global.__evalPgPool = old; }
});

test('接口未登录401、非管理员403、非法参数400、不存在404，均不写入', async () => {
  const old = global.__evalPgPool;
  let role = 'annotator';
  global.__evalPgPool = { query: async (sql: string) => {
    assert.doesNotMatch(sql, /\b(INSERT|UPDATE|DELETE|ALTER)\b/);
    return { rows: sql.includes('SELECT role') ? [{ role }] : [] };
  } } as unknown as pg.Pool;
  const request = (authenticated = true) => new Request('http://localhost/api/tasks/1/knowledge-review', {
    headers: authenticated ? { cookie: `${SESSION_COOKIE}=${createSessionToken('review-test')}` } : {},
  });
  try {
    assert.equal((await GET(request(false), { params: Promise.resolve({ id: '1' }) })).status, 401);
    assert.equal((await GET(request(), { params: Promise.resolve({ id: '1' }) })).status, 403);
    role = 'admin';
    assert.equal((await GET(request(), { params: Promise.resolve({ id: '1x' }) })).status, 400);
    assert.equal((await GET(request(), { params: Promise.resolve({ id: '1' }) })).status, 404);
  } finally { global.__evalPgPool = old; }
});
