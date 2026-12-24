import { NextResponse } from 'next/server';
import { query, TABLES } from '@/lib/db';
import { isLocalMockMode, mockAiQueue } from '@/lib/mock-data';

export const runtime = 'nodejs';

// GET /api/ai-queue：AI 预标注工作台的队列视图
// 所有任务项 + AI 建议计数（suggested/accepted）+ 最近一次 AI 运行时间
export async function GET() {
  if (isLocalMockMode()) return NextResponse.json({ success: true, items: mockAiQueue });
  try {
    const rows = await query<{
      id: number;
      taskId: number;
      sessionId: number;
      assignee: string;
      status: string;
      taskTitle: string;
      aiSuggested: string;
      aiAccepted: string;
      aiPending: string;
      aiRunAt: string | null;
      sessionUserId: string;
      sessionCallTime: string | null;
    }>(
      `SELECT i.id, i.task_id AS "taskId", i.session_id AS "sessionId", i.assignee, i.status,
              t.title AS "taskTitle",
              (SELECT count(*) FROM ${TABLES.aiLabels} a WHERE a.task_item_id = i.id) AS "aiSuggested",
              (SELECT count(*) FROM ${TABLES.aiLabels} a WHERE a.task_item_id = i.id AND a.status = 'accepted') AS "aiAccepted",
              (SELECT count(*) FROM ${TABLES.aiLabels} a WHERE a.task_item_id = i.id AND a.status = 'suggested') AS "aiPending",
              GREATEST((SELECT max(a.created_at) FROM ${TABLES.aiLabels} a WHERE a.task_item_id = i.id),
                (SELECT max(c.finished_at) FROM vbe44tzkgsjg_ai_batch_cases c WHERE c.task_item_id=i.id AND c.state='succeeded')) AS "aiRunAt",
              s.user_id AS "sessionUserId",
              to_char(s.call_time AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD HH24:MI:SS') AS "sessionCallTime"
       FROM ${TABLES.taskItems} i
       JOIN ${TABLES.tasks} t ON t.id = i.task_id
       JOIN ${TABLES.sessions} s ON s.id = i.session_id
       ORDER BY i.status = 'approved', i.id DESC`
    );
    const items = rows.map((r) => ({
      id: r.id,
      taskId: r.taskId,
      sessionId: r.sessionId,
      assignee: r.assignee,
      status: r.status,
      taskTitle: r.taskTitle,
      aiSuggested: Number(r.aiSuggested),
      aiAccepted: Number(r.aiAccepted),
      aiPending: Number(r.aiPending),
      aiRunAt: r.aiRunAt,
      sessionInfo: { userId: r.sessionUserId, callTime: r.sessionCallTime },
    }));
    return NextResponse.json({ success: true, items });
  } catch (err) {
    console.error('[ai-queue GET]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '查询失败' },
      { status: 500 }
    );
  }
}
