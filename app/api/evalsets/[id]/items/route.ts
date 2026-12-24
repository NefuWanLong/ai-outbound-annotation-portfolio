import { NextResponse } from 'next/server';
import { query, queryOne, execute, TABLES } from '@/lib/db';
import { sessionLdapFromRequest } from '@/lib/auth';

export const runtime = 'nodejs';

interface AddItemInput {
  taskItemId: number;
  turnIndex: number;
}

// POST /api/evalsets/[id]/items — 单条/批量加入标注数据
// body: { items: { taskItemId, turnIndex }[] }
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const evalsetId = Number.parseInt(id, 10);
    if (Number.isNaN(evalsetId)) {
      return NextResponse.json({ success: false, error: '无效的评测集 ID' }, { status: 400 });
    }
    const evalset = await queryOne<{ id: number }>(
      `SELECT id FROM ${TABLES.evalsets} WHERE id = $1`,
      [evalsetId]
    );
    if (!evalset) {
      return NextResponse.json({ success: false, error: '评测集不存在' }, { status: 404 });
    }

    const body = (await request.json().catch(() => ({}))) as { items?: AddItemInput[] };
    const items = (body.items ?? [])
      .map((it) => ({
        taskItemId: Number(it?.taskItemId),
        turnIndex: Number(it?.turnIndex),
      }))
      .filter((it) => Number.isInteger(it.taskItemId) && it.taskItemId > 0 && Number.isInteger(it.turnIndex) && it.turnIndex >= 0);
    if (items.length === 0) {
      return NextResponse.json(
        { success: false, error: '请提供至少一条要加入的标注数据（taskItemId + turnIndex）' },
        { status: 400 }
      );
    }
    if (items.length > 500) {
      return NextResponse.json({ success: false, error: '单次最多加入 500 条' }, { status: 400 });
    }

    const taskItemIds = items.map((it) => it.taskItemId);
    const turnIndexes = items.map((it) => it.turnIndex);

    // 校验每一条都对应真实存在的标注轮次（避免写入悬空成员）
    const existing = await query<{ taskItemId: number; turnIndex: number }>(
      `SELECT task_item_id AS "taskItemId", turn_index AS "turnIndex"
       FROM ${TABLES.labels}
       WHERE (task_item_id, turn_index) IN (
         SELECT x.task_item_id, x.turn_index
         FROM unnest($1::int[], $2::int[]) AS x(task_item_id, turn_index)
       )`,
      [taskItemIds, turnIndexes]
    );
    const found = new Set(existing.map((e) => `${e.taskItemId}:${e.turnIndex}`));
    const invalid = items.find((it) => !found.has(`${it.taskItemId}:${it.turnIndex}`));
    if (invalid) {
      return NextResponse.json(
        {
          success: false,
          error: `标注数据不存在：taskItemId=${invalid.taskItemId}, turnIndex=${invalid.turnIndex}`,
        },
        { status: 400 }
      );
    }

    const operator = sessionLdapFromRequest(request)?.slice(0, 50) ?? '管理员';
    const res = await execute(
      `INSERT INTO ${TABLES.evalsetItems} (evalset_id, task_item_id, turn_index, added_by)
       SELECT $1, x.task_item_id, x.turn_index, $4
       FROM unnest($2::int[], $3::int[]) AS x(task_item_id, turn_index)
       ON CONFLICT (evalset_id, task_item_id, turn_index) DO NOTHING`,
      [evalsetId, taskItemIds, turnIndexes, operator]
    );
    const added = res.rowCount ?? 0;
    const total = await queryOne<{ cnt: string }>(
      `SELECT count(*) AS cnt FROM ${TABLES.evalsetItems} WHERE evalset_id = $1`,
      [evalsetId]
    );
    return NextResponse.json({
      success: true,
      added,
      skipped: items.length - added,
      total: Number(total?.cnt ?? 0),
    });
  } catch (err) {
    console.error('[evalsets/[id]/items POST]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '加入评测集失败' },
      { status: 500 }
    );
  }
}

// DELETE /api/evalsets/[id]/items?taskItemId=1&turnIndex=3 — 从评测集移除一条标注数据
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const evalsetId = Number.parseInt(id, 10);
    if (Number.isNaN(evalsetId)) {
      return NextResponse.json({ success: false, error: '无效的评测集 ID' }, { status: 400 });
    }
    const { searchParams } = new URL(request.url);
    const taskItemId = Number.parseInt(searchParams.get('taskItemId') ?? '', 10);
    const turnIndex = Number.parseInt(searchParams.get('turnIndex') ?? '', 10);
    if (Number.isNaN(taskItemId) || Number.isNaN(turnIndex)) {
      return NextResponse.json(
        { success: false, error: '缺少有效的 taskItemId / turnIndex' },
        { status: 400 }
      );
    }
    const res = await execute(
      `DELETE FROM ${TABLES.evalsetItems}
       WHERE evalset_id = $1 AND task_item_id = $2 AND turn_index = $3`,
      [evalsetId, taskItemId, turnIndex]
    );
    if ((res.rowCount ?? 0) === 0) {
      return NextResponse.json(
        { success: false, error: '该样本不在此评测集中' },
        { status: 404 }
      );
    }
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[evalsets/[id]/items DELETE]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '移除失败' },
      { status: 500 }
    );
  }
}
