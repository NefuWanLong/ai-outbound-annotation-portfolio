import { NextResponse } from 'next/server';
import { queryOne, execute, TABLES } from '@/lib/db';
import { sessionLdapFromRequest } from '@/lib/auth';

export const runtime = 'nodejs';

/**
 * 加入评测集 API（工作台）
 *
 * POST /api/task-items/[id]/add-to-evalset
 * body: { evalsetId: number, turnIndexes?: number[] }  // turnIndexes 缺省 = 全部已标注轮次
 *
 * 语义：把该任务项当前已标出的问题（或指定轮次的标注）加入指定评测集；
 * 漏标轮次（missed=true）同样允许加入（评测集样本口径含漏标）。
 * 成员关系写入 evalset_items(evalset_id, task_item_id, turn_index)，
 * 因此一条标注数据可以加入多个评测集。
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const itemId = Number.parseInt(id, 10);
    if (Number.isNaN(itemId)) {
      return NextResponse.json({ success: false, error: '无效的任务项 ID' }, { status: 400 });
    }

    let body: { evalsetId?: number; turnIndexes?: number[] } = {};
    try {
      body = (await request.json()) as { evalsetId?: number; turnIndexes?: number[] };
    } catch {
      // 无 body 或 JSON 解析失败 → 下面返回参数缺失
    }
    const evalsetId = Number(body.evalsetId);
    if (!Number.isInteger(evalsetId) || evalsetId <= 0) {
      return NextResponse.json(
        { success: false, error: '请选择要加入的评测集（evalsetId）' },
        { status: 400 }
      );
    }
    const evalset = await queryOne<{ id: number }>(
      `SELECT id FROM ${TABLES.evalsets} WHERE id = $1`,
      [evalsetId]
    );
    if (!evalset) {
      return NextResponse.json({ success: false, error: '评测集不存在' }, { status: 404 });
    }

    const item = await queryOne<{ id: number; status: string }>(
      `SELECT id, status FROM ${TABLES.taskItems} WHERE id = $1`,
      [itemId]
    );
    if (!item) {
      return NextResponse.json({ success: false, error: '任务项不存在' }, { status: 404 });
    }

    // 已标注的问题数（操作前）；漏标轮次同样计入（评测集口径允许漏标样本入集）
    const before = await queryOne<{ cnt: string }>(
      `SELECT count(*) AS cnt FROM ${TABLES.labels}
       WHERE task_item_id = $1`,
      [itemId]
    );
    if (Number(before?.cnt ?? 0) === 0) {
      return NextResponse.json(
        { success: false, error: '该会话还没有任何已标注的问题，无法加入评测集' },
        { status: 400 }
      );
    }

    const operator = sessionLdapFromRequest(request)?.slice(0, 50) ?? '管理员';
    const turnIndexes = (body.turnIndexes ?? [])
      .map(Number)
      .filter((n) => Number.isInteger(n) && n >= 0);
    const hasSpecificTurns = turnIndexes.length > 0;

    let res;
    if (hasSpecificTurns) {
      res = await execute(
        `INSERT INTO ${TABLES.evalsetItems} (evalset_id, task_item_id, turn_index, added_by)
         SELECT $1, l.task_item_id, l.turn_index, $4
         FROM ${TABLES.labels} l
         WHERE l.task_item_id = $2
           AND l.turn_index = ANY($3::int[])
         ON CONFLICT (evalset_id, task_item_id, turn_index) DO NOTHING`,
        [evalsetId, itemId, turnIndexes, operator]
      );
    } else {
      res = await execute(
        `INSERT INTO ${TABLES.evalsetItems} (evalset_id, task_item_id, turn_index, added_by)
         SELECT $1, l.task_item_id, l.turn_index, $3
         FROM ${TABLES.labels} l
         WHERE l.task_item_id = $2
         ON CONFLICT (evalset_id, task_item_id, turn_index) DO NOTHING`,
        [evalsetId, itemId, operator]
      );
    }
    const added = res.rowCount ?? 0;
    const total = await queryOne<{ cnt: string }>(
      `SELECT count(*) AS cnt FROM ${TABLES.evalsetItems} WHERE task_item_id = $1`,
      [itemId]
    );
    return NextResponse.json({
      success: true,
      added,
      totalInEvalset: Number(total?.cnt ?? 0),
    });
  } catch (err) {
    console.error('[add-to-evalset POST]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '加入评测集失败' },
      { status: 500 }
    );
  }
}
