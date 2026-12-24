import { NextResponse } from 'next/server';
import { query, TABLES } from '@/lib/db';
import type { TaskItemStatus } from '@/lib/types';

interface TaskItemRow {
  id: number;
  taskId: number;
  sessionId: number;
  assignee: string;
  status: TaskItemStatus;
  rejectNote: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  taskTitle: string;
  deadline: string | null;
  sessionUserId: string;
  userPrompt: string | null;
  sessionLeadsSource: string | null;
  sessionCallTime: string | null;
  sessionDurationSec: number | null;
  sessionConvertStatus: string | null;
  sessionAudioUrl: string | null;
  auditStatus: string;
  auditedBy: string | null;
  labelCount: string;
}

export const runtime = 'nodejs';

// GET /api/task-items?assignee=张三[&status=pending]
// GET /api/task-items?review=1  → 管理员验收视角（待验收 + 已验收）
// GET /api/task-items?all=1    → 管理员标注视角（全部任务项，含未提交的 pending/in_progress）
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const assignee = searchParams.get('assignee');
    const status = searchParams.get('status');
    const review = searchParams.get('review');
    const all = searchParams.get('all');
    const taskId = searchParams.get('taskId');

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (assignee) {
      params.push(assignee);
      conditions.push(`i.assignee = $${params.length}`);
    }
    if (status) {
      params.push(status);
      conditions.push(`i.status = $${params.length}`);
    }
    if (taskId) {
      params.push(Number.parseInt(taskId, 10));
      conditions.push(`i.task_id = $${params.length}`);
    }
    if (review === '1') {
      conditions.push(`i.status IN ('pending_review','approved','rejected')`);
    }
    // all=1：不加状态过滤，管理员可见/可标注所有人的全部任务项

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    // 仅全局列表限 200 条；按 taskId 查询时返回该任务全部项，
    // 否则大任务中排序靠后的“已审查”项会被截断，导致前端误判为审查数据丢失。
    const limitClause = taskId ? '' : ' LIMIT 200';
    const rows = await query<TaskItemRow>(
      `SELECT i.id, i.task_id AS "taskId", i.session_id AS "sessionId", i.assignee,
              i.status, i.reject_note AS "rejectNote", i.submitted_at AS "submittedAt",
              i.reviewed_at AS "reviewedAt", i.reviewed_by AS "reviewedBy",
              i.audit_status AS "auditStatus", i.audited_by AS "auditedBy",
              t.title AS "taskTitle", t.deadline,
              to_jsonb(s)->>'user_prompt' AS "userPrompt",
              s.user_id AS "sessionUserId", s.leads_source AS "sessionLeadsSource",
              to_char(s.call_time AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD HH24:MI:SS') AS "sessionCallTime",
              s.duration_sec AS "sessionDurationSec",
              s.convert_status AS "sessionConvertStatus", s.audio_url AS "sessionAudioUrl",
              (SELECT count(*) FROM ${TABLES.labels} l WHERE l.task_item_id = i.id) AS "labelCount"
       FROM ${TABLES.taskItems} i
       JOIN ${TABLES.tasks} t ON t.id = i.task_id
       JOIN ${TABLES.sessions} s ON s.id = i.session_id
       ${where}
       ORDER BY i.status = 'pending_review' DESC, i.status = 'rejected' DESC,
                t.deadline ASC NULLS LAST, i.id DESC${limitClause}`,
      params
    );

    const items = rows.map((r) => ({
      id: r.id,
      taskId: r.taskId,
      sessionId: r.sessionId,
      assignee: r.assignee,
      status: r.status,
      rejectNote: r.rejectNote,
      submittedAt: r.submittedAt,
      reviewedAt: r.reviewedAt,
      reviewedBy: r.reviewedBy,
      taskTitle: r.taskTitle,
      deadline: r.deadline,
      // 审查状态：unaudited（未审查）/ audited（已审查）
      auditStatus: r.auditStatus,
      auditedBy: r.auditedBy,
      labelCount: Number(r.labelCount),
      // 无问题提交：已提交（待验收/已通过/已驳回）但没有任何问题标注，业务结论 = 该会话无问题
      noProblem: Number(r.labelCount) === 0 && r.submittedAt !== null,
      sessionInfo: {
        userId: r.sessionUserId,
        userPrompt: r.userPrompt,
        leadsSource: r.sessionLeadsSource,
        callTime: r.sessionCallTime,
        durationSec: r.sessionDurationSec,
        convertStatus: r.sessionConvertStatus,
        audioUrl: r.sessionAudioUrl,
      },
    }));

    return NextResponse.json({ success: true, items });
  } catch (err) {
    console.error('[task-items GET]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '查询失败' },
      { status: 500 }
    );
  }
}
