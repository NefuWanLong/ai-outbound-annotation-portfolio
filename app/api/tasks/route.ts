import { NextResponse } from 'next/server';
import { query, queryOne, execute, TABLES } from '@/lib/db';
import type { Task, TaskItem } from '@/lib/types';
import { isLocalMockMode, mockTasks } from '@/lib/mock-data';

export const runtime = 'nodejs';

interface CreateTaskBody {
  title?: string;
  deadline?: string | null;
  perDay?: number;
  needsReview?: boolean;
  sessionIds?: number[];
  assignees?: string[];
}

// GET: 任务列表（含每个任务项的汇总）；支持 ?keyword= 按任务名称模糊筛选、?userId= 按会话用户ID模糊筛选
// 分页：?page=1&pageSize=20（默认每页 20 条）；按创建时间降序排列
export async function GET(request: Request) {
  try {
    if(isLocalMockMode()) return NextResponse.json({success:true,total:mockTasks.length,page:1,pageSize:20,tasks:mockTasks});
    const { searchParams } = new URL(request.url);
    const keyword = (searchParams.get('keyword') ?? '').trim();
    const userId = (searchParams.get('userId') ?? '').trim();
    let page = Math.max(1, Number(searchParams.get('page')) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(searchParams.get('pageSize')) || 20));
    // findTaskId：定位指定任务所在的页码（供从标注工作台返回时恢复展开状态）
    // 排序为 created_at DESC, id DESC，排在它前面的任务数 / pageSize + 1 即所在页
    const findTaskId = Number(searchParams.get('findTaskId')) || 0;
    if (findTaskId) {
      const row = await queryOne<{ cnt: string }>(
        `SELECT count(*) AS cnt FROM ${TABLES.tasks} t
         WHERE t.created_at > (SELECT created_at FROM ${TABLES.tasks} WHERE id = $1)
            OR (t.created_at = (SELECT created_at FROM ${TABLES.tasks} WHERE id = $1) AND t.id > $1)`,
        [findTaskId]
      );
      page = Math.floor(Number(row?.cnt ?? 0) / pageSize) + 1;
    }
    const params: unknown[] = [];
    const conditions: string[] = [];
    if (keyword) {
      params.push(`%${keyword}%`);
      conditions.push(`t.title ILIKE $${params.length}`);
    }
    if (userId) {
      params.push(`%${userId}%`);
      conditions.push(
        `EXISTS (SELECT 1 FROM ${TABLES.taskItems} i
                 JOIN ${TABLES.sessions} s ON s.id = i.session_id
                 WHERE i.task_id = t.id AND s.user_id ILIKE $${params.length})`
      );
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const countRow = await queryOne<{ total: string }>(
      `SELECT count(*) AS total FROM ${TABLES.tasks} t ${where}`,
      params
    );
    const total = Number(countRow?.total ?? 0);
    const tasks = await query<Task & { total: string; done: string; rejected: string; annotated: string; audited: string; unaudited: string }>(
      `SELECT t.id, t.title, t.deadline, t.per_day AS "perDay",
              t.needs_review AS "needsReview", t.status,
              t.created_at AS "createdAt",
              (SELECT count(*) FROM ${TABLES.taskItems} i WHERE i.task_id = t.id) AS total,
              (SELECT count(*) FROM ${TABLES.taskItems} i WHERE i.task_id = t.id AND i.status = 'approved') AS done,
              (SELECT count(*) FROM ${TABLES.taskItems} i WHERE i.task_id = t.id AND i.status = 'rejected') AS rejected,
              (SELECT count(*) FROM ${TABLES.taskItems} i
                WHERE i.task_id = t.id AND i.status IN ('in_progress','pending_review','approved','rejected')
                  AND (i.submitted_at IS NOT NULL OR EXISTS (SELECT 1 FROM ${TABLES.labels} l WHERE l.task_item_id = i.id))
              ) AS annotated,
              (SELECT count(*) FROM ${TABLES.taskItems} i WHERE i.task_id = t.id AND i.audit_status = 'audited') AS audited,
              (SELECT count(*) FROM ${TABLES.taskItems} i
                WHERE i.task_id = t.id AND i.audit_status = 'unaudited'
                  AND i.status IN ('pending_review','approved','rejected')
              ) AS unaudited
       FROM ${TABLES.tasks} t ${where} ORDER BY t.created_at DESC, t.id DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
      params
    );
    return NextResponse.json({
      success: true,
      total,
      page,
      pageSize,
      tasks: tasks.map((t) => ({
        ...t,
        total: Number(t.total),
        done: Number(t.done),
        rejected: Number(t.rejected),
        annotated: Number(t.annotated),
        audited: Number(t.audited),
        unaudited: Number(t.unaudited),
      })),
    });
  } catch (err) {
    console.error('[tasks GET]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '查询失败' },
      { status: 500 }
    );
  }
}

// POST: 创建任务并派发
// 分配规则：
// - assignees 非空：会话按顺序轮流派给 assignees
// - assignees 为空：开放任务，task_items.assignee 存空字符串，所有登录用户均可标注
// 防冲突：若会话已存在于任何任务项中（不论状态）则跳过，避免同一通电话被重复派发
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as CreateTaskBody;
    const title = (body.title ?? '').trim();
    const sessionIds = [...new Set(body.sessionIds ?? [])];
    const assignees = [...new Set((body.assignees ?? []).map((a) => a.trim()).filter(Boolean))];
    const perDay = Math.max(1, Number(body.perDay) || 20);
    const deadline = body.deadline || null;
    // 是否需要验收审核：默认 true（保持原有验收流）；false = 免审，提交即入评测集
    const needsReview = body.needsReview !== false;

    if (!title) {
      return NextResponse.json({ success: false, error: '任务标题不能为空' }, { status: 400 });
    }
    if (sessionIds.length === 0) {
      return NextResponse.json({ success: false, error: '请选择会话' }, { status: 400 });
    }

    // 指派成员支持直接输入 LDAP 账号：不存在时自动落入成员表（管理员角色），保证进度看板可查
    // 留空 = 开放任务，跳过成员落库
    if (assignees.length > 0) {
      await execute(
        `INSERT INTO ${TABLES.members} (name, role)
         SELECT x.name, 'admin'
         FROM unnest($1::text[]) AS x(name)
         WHERE NOT EXISTS (SELECT 1 FROM ${TABLES.members} m WHERE m.name = x.name)`,
        [assignees]
      );
    }

    // 防冲突：查询这些会话是否已在任意任务项中出现过（不论该任务项处于什么状态）。
    // 只要派发过就不允许再次派发，避免「已通过」的通话被重新派到新任务造成重复标注。
    const conflictRows = await query<{ session_id: number }>(
      `SELECT DISTINCT session_id FROM ${TABLES.taskItems}
       WHERE session_id = ANY($1::int[])`,
      [sessionIds]
    );
    const conflictSet = new Set(conflictRows.map((r) => r.session_id));
    const available = sessionIds.filter((id) => !conflictSet.has(id));
    const skippedConflict = sessionIds.length - available.length;

    if (available.length === 0) {
      return NextResponse.json(
        { success: false, error: '所选会话均已派发过任务（防重复派发）' },
        { status: 409 }
      );
    }

    const task = await queryOne<Task>(
      `INSERT INTO ${TABLES.tasks} (title, deadline, per_day, needs_review) VALUES ($1,$2,$3,$4) RETURNING *`,
      [title, deadline, perDay, needsReview]
    );
    if (!task) throw new Error('任务创建失败');

    // 轮流分配；assignees 为空时 assignee 存空字符串 = 开放任务（所有人可标注）
    const openTask = assignees.length === 0;
    let assigned = 0;
    for (let i = 0; i < available.length; i += 1) {
      const assignee = openTask ? '' : assignees[i % assignees.length];
      await execute(
        `INSERT INTO ${TABLES.taskItems} (task_id, session_id, assignee) VALUES ($1,$2,$3)`,
        [task.id, available[i], assignee]
      );
      assigned += 1;
    }

    return NextResponse.json({
      success: true,
      task,
      assigned,
      skippedConflict,
      openTask,
    });
  } catch (err) {
    console.error('[tasks POST]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '创建失败' },
      { status: 500 }
    );
  }
}
