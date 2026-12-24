import { NextResponse } from 'next/server';
import { query, queryOne, execute, TABLES } from '@/lib/db';
import type { Task } from '@/lib/types';

export const runtime = 'nodejs';

interface PatchTaskBody {
  title?: string;
  deadline?: string | null;
  perDay?: number;
  needsReview?: boolean;
  // 追加派发的会话（复用创建时的防冲突规则：已在任何任务项中的会话跳过，避免同一通电话被重复派发）
  addSessionIds?: number[];
  // 移除的任务项（仅允许移除尚未开始标注的 pending 任务项）
  removeItemIds?: number[];
  // 调整指派成员：同步重排「未开始(pending)」与「已驳回(rejected)」任务项的负责人；留空 = 开放任务
  assignees?: string[];
}

// 统一驼峰列映射：Task 接口/前端都用 perDay/needsReview，DB 列为蛇形
const TASK_COLUMNS = `id, title, deadline, per_day AS "perDay", status, created_at AS "createdAt", needs_review AS "needsReview"`;

// GET: 单个任务详情（基本信息 + 任务项列表），供编辑表单回填
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: idStr } = await params;
    const id = Number.parseInt(idStr, 10);
    if (!Number.isFinite(id)) {
      return NextResponse.json({ success: false, error: '无效的任务 ID' }, { status: 400 });
    }
    const task = await queryOne<Task>(`SELECT ${TASK_COLUMNS} FROM ${TABLES.tasks} WHERE id = $1`, [id]);
    if (!task) {
      return NextResponse.json({ success: false, error: '任务不存在' }, { status: 404 });
    }
    const items = await query<{
      id: number;
      sessionId: number;
      sessionUserId: string;
      assignee: string;
      status: string;
      auditStatus: string;
      labelCount: string;
      submittedAt: string | null;
    }>(
      `SELECT i.id, i.session_id AS "sessionId", s.user_id AS "sessionUserId", i.assignee,
              i.status, i.audit_status AS "auditStatus", i.submitted_at AS "submittedAt",
              (SELECT count(*) FROM ${TABLES.labels} l WHERE l.task_item_id = i.id) AS "labelCount"
       FROM ${TABLES.taskItems} i
       JOIN ${TABLES.sessions} s ON s.id = i.session_id
       WHERE i.task_id = $1
       ORDER BY i.id ASC`,
      [id]
    );
    return NextResponse.json({
      success: true,
      task,
      items: items.map((it) => ({ ...it, labelCount: Number(it.labelCount) })),
    });
  } catch (err) {
    console.error('[task GET]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '查询失败' },
      { status: 500 }
    );
  }
}

// PATCH: 编辑已创建的任务
// - title/deadline/perDay/needsReview：直接更新（perDay/needsReview 对已有任务项同样生效）
// - addSessionIds：追加派发，按当前 assignees 轮流分配；冲突会话跳过（防重复派发）
// - removeItemIds：仅允许移除 pending 且无标注的任务项（未开始标注）
// - assignees：更新指派成员名单（自动补入成员表）；同时重排「未开始(pending)」与「已驳回(rejected)」任务项的负责人，
//   进行中/待验收/已通过的任务项保持原负责人不动；留空 = 开放任务（未开始/已驳回项负责人清空）
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: idStr } = await params;
    const id = Number.parseInt(idStr, 10);
    if (!Number.isFinite(id)) {
      return NextResponse.json({ success: false, error: '无效的任务 ID' }, { status: 400 });
    }
    const body = (await request.json()) as PatchTaskBody;

    const task = await queryOne<Task>(`SELECT ${TASK_COLUMNS} FROM ${TABLES.tasks} WHERE id = $1`, [id]);
    if (!task) {
      return NextResponse.json({ success: false, error: '任务不存在' }, { status: 404 });
    }

    // ---- 1. 基本信息 ----
    const title = body.title !== undefined ? body.title.trim() : task.title;
    if (!title) {
      return NextResponse.json({ success: false, error: '任务标题不能为空' }, { status: 400 });
    }
    const deadline = body.deadline !== undefined ? body.deadline || null : task.deadline;
    const perDay =
      body.perDay !== undefined ? Math.max(1, Number(body.perDay) || 20) : task.perDay;
    const needsReview = body.needsReview !== undefined ? body.needsReview !== false : task.needsReview;

    await execute(
      `UPDATE ${TABLES.tasks} SET title = $1, deadline = $2, per_day = $3, needs_review = $4 WHERE id = $5`,
      [title, deadline, perDay, needsReview, id]
    );

    // ---- 2. 移除任务项（仅 pending 且无标注，防止误删已标注数据）----
    let removed = 0;
    const removeIds = [...new Set(body.removeItemIds ?? [])];
    if (removeIds.length > 0) {
      const res = await execute(
        `DELETE FROM ${TABLES.taskItems}
         WHERE id = ANY($1::int[]) AND task_id = $2 AND status = 'pending'
           AND NOT EXISTS (SELECT 1 FROM ${TABLES.labels} l WHERE l.task_item_id = ${TABLES.taskItems}.id)`,
        [removeIds, id]
      );
      removed = res.rowCount ?? 0;
    }

    // ---- 3. 指派成员 ----
    // 指派成员为空 = 转为开放任务（assignee 存空字符串）；非空则自动补入成员表
    const addSessionIds = [...new Set(body.addSessionIds ?? [])];
    const assignees = [...new Set((body.assignees ?? []).map((a) => a.trim()).filter(Boolean))];
    if (assignees.length > 0) {
      await execute(
        `INSERT INTO ${TABLES.members} (name, role)
         SELECT x.name, 'admin'
         FROM unnest($1::text[]) AS x(name)
         WHERE NOT EXISTS (SELECT 1 FROM ${TABLES.members} m WHERE m.name = x.name)`,
        [assignees]
      );
      // 重排「未开始(pending)」与「已驳回(rejected)」任务项的负责人：按 id 升序轮询分配；
      // 进行中/待验收/已通过 的项保持原负责人不动（避免打断进行中的标注、保留验收历史）
      await execute(
        `WITH numbered AS (
           SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS rn
           FROM ${TABLES.taskItems}
           WHERE task_id = $1 AND status IN ('pending','rejected')
         )
         UPDATE ${TABLES.taskItems} i
         SET assignee = ($2::text[])[1 + ((n.rn - 1) % array_length($2::text[], 1))]
         FROM numbered n
         WHERE i.id = n.id`,
        [id, assignees]
      );
    } else if (body.assignees !== undefined) {
      // 开放任务：未开始/已驳回 任务项负责人清空，所有登录用户均可标注
      await execute(
        `UPDATE ${TABLES.taskItems} SET assignee = '' WHERE task_id = $1 AND status IN ('pending','rejected')`,
        [id]
      );
    }

    // ---- 4. 追加派发会话 ----
    let assigned = 0;
    let skippedConflict = 0;
    if (addSessionIds.length > 0) {
      // 防冲突：这些会话已存在于任何任务项中（含本任务）则跳过，避免同一通电话被重复派发
      const conflictRows = await query<{ session_id: number }>(
        `SELECT DISTINCT session_id FROM ${TABLES.taskItems}
         WHERE session_id = ANY($1::int[])`,
        [addSessionIds]
      );
      const conflictSet = new Set(conflictRows.map((r) => r.session_id));
      const available = addSessionIds.filter((sid) => !conflictSet.has(sid));
      skippedConflict = addSessionIds.length - available.length;
      const openTask = assignees.length === 0;
      for (let i = 0; i < available.length; i += 1) {
        const assignee = openTask ? '' : assignees[i % assignees.length];
        await execute(
          `INSERT INTO ${TABLES.taskItems} (task_id, session_id, assignee) VALUES ($1,$2,$3)`,
          [id, available[i], assignee]
        );
        assigned += 1;
      }
    }

    const updated = await queryOne<Task>(`SELECT ${TASK_COLUMNS} FROM ${TABLES.tasks} WHERE id = $1`, [id]);
    return NextResponse.json({
      success: true,
      task: updated,
      assigned,
      skippedConflict,
      removed,
    });
  } catch (err) {
    console.error('[task PATCH]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '保存失败' },
      { status: 500 }
    );
  }
}
