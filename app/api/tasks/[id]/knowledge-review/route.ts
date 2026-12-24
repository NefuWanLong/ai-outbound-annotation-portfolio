import { NextResponse } from 'next/server';
import { sessionLdapFromRequest } from '@/lib/auth';
import { query, queryOne, TABLES } from '@/lib/db';
import { KNOWLEDGE_REVIEW_CONDITION, queryKnowledgeReview } from '@/lib/evalset';

export const runtime = 'nodejs';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const ldap = sessionLdapFromRequest(request);
  if (!ldap) return NextResponse.json({ error: '未登录' }, { status: 401 });
  try {
    const member = await queryOne<{ role: string }>(`SELECT role FROM ${TABLES.members} WHERE name=$1`, [ldap]);
    if (member?.role !== 'admin') return NextResponse.json({ error: '仅管理员可访问' }, { status: 403 });
    const { id } = await params;
    const taskId = Number(id);
    const url = new URL(request.url);
    const page = Number(url.searchParams.get('page') ?? 1);
    const labelId = url.searchParams.get('labelId');
    if (!Number.isSafeInteger(taskId) || taskId < 1 || !Number.isSafeInteger(page) || page < 1 || page > 1000000 ||
        (labelId !== null && (!Number.isSafeInteger(Number(labelId)) || Number(labelId) < 1))) {
      return NextResponse.json({ error: '无效参数' }, { status: 400 });
    }
    const task = await queryOne<{ title: string; total: number; annotated: number; audited: number }>(`
      SELECT t.title,
        count(i.id)::int AS total,
        count(i.id) FILTER (WHERE i.status IN ('in_progress','pending_review','approved','rejected')
          AND (i.submitted_at IS NOT NULL OR EXISTS (SELECT 1 FROM ${TABLES.labels} l WHERE l.task_item_id=i.id)))::int AS annotated,
        count(i.id) FILTER (WHERE i.audit_status='audited')::int AS audited
      FROM ${TABLES.tasks} t LEFT JOIN ${TABLES.taskItems} i ON i.task_id=t.id
      WHERE t.id=$1 GROUP BY t.id`, [taskId]);
    if (!task) return NextResponse.json({ error: '任务不存在' }, { status: 404 });
    if (labelId) {
      const label = await queryOne<{ sessionId: number; turnIndex: number; contextRange: { mode: string; n?: number } }>(`
        SELECT l.session_id AS "sessionId", l.turn_index AS "turnIndex", l.context_range AS "contextRange"
        FROM ${TABLES.labels} l JOIN ${TABLES.taskItems} i ON i.id=l.task_item_id
        JOIN ${TABLES.tasks} t ON t.id=i.task_id
        WHERE i.task_id=$1 AND l.id=$2 AND ${KNOWLEDGE_REVIEW_CONDITION}
          AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(
            CASE WHEN jsonb_typeof(l.problem_types)='array' THEN l.problem_types ELSE '[]'::jsonb END
          ) pt WHERE btrim(pt) <> '' AND pt !~* '^TTS([｜|:： /-]|$)'
            AND NOT EXISTS (SELECT 1 FROM ${TABLES.customTags} ct
              WHERE ct.name=pt AND upper(btrim(ct.category))='TTS'))`, [taskId, Number(labelId)]);
      if (!label) return NextResponse.json({ error: '标注不符合复盘条件或已变更' }, { status: 404 });
      const turns = await query<{ turnIndex: number; role: string; text: string }>(`
        SELECT turn_index AS "turnIndex", role, text FROM ${TABLES.turns}
        WHERE session_id=$1 AND turn_index <= $2 ORDER BY turn_index ASC`,
        [label.sessionId, label.turnIndex]);
      // 复盘传输目标之前的完整历史；context_range 仅是原标注范围，不再截断复盘。
      return NextResponse.json({ success: true, turns });
    }
    const result = await queryKnowledgeReview(taskId, page, url.searchParams.get('problemType') ?? '');
    return NextResponse.json({ success: true, task, ...result, page, pageSize: 30 });
  } catch (error) {
    console.error('[knowledge-review GET]', error);
    return NextResponse.json({ error: '复盘数据加载失败，请重试' }, { status: 500 });
  }
}
