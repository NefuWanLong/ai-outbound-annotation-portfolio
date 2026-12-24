import { NextResponse } from 'next/server';
import { queryOne, execute, TABLES } from '@/lib/db';
import { queryEvalsetSamples, queryEvalsetTypeStats } from '@/lib/evalset';
import type { Evalset } from '@/lib/types';
import { isLocalMockMode, mockEvalsetSamples, mockEvalsets } from '@/lib/mock-data';

export const runtime = 'nodejs';

async function parseId(id: string): Promise<number | null> {
  const n = Number.parseInt(id, 10);
  return Number.isNaN(n) ? null : n;
}

async function getEvalset(evalsetId: number): Promise<Evalset | null> {
  return queryOne<Evalset>(
    `SELECT e.id, e.name, e.description, e.created_by AS "createdBy",
            e.created_at AS "createdAt",
            count(ei.id)::int AS "itemCount"
     FROM ${TABLES.evalsets} e
     LEFT JOIN ${TABLES.evalsetItems} ei ON ei.evalset_id = e.id
     WHERE e.id = $1
     GROUP BY e.id`,
    [evalsetId]
  );
}

// GET /api/evalsets/[id] — 评测集详情 + 样本列表
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const evalsetId = await parseId(id);
    if (evalsetId == null) {
      return NextResponse.json({ success: false, error: '无效的评测集 ID' }, { status: 400 });
    }
    if (isLocalMockMode()) {
      const evalset = mockEvalsets.find((e) => e.id === evalsetId);
      if (!evalset) return NextResponse.json({ success: false, error: '评测集不存在' }, { status: 404 });
      const samples = mockEvalsetSamples.filter((s) => s.evalsetId === evalsetId);
      const typeMap = new Map<string, { problemType: string; count: number; low: number; mid: number; high: number; category: string; subCategory: string }>();
      for (const s of samples) { for (const p of s.problemTypes) { const old = typeMap.get(p) ?? { problemType: p, count: 0, low: 0, mid: 0, high: 0, category: s.category, subCategory: s.subCategory }; old.count++; if (s.severity === '高') old.high++; else if (s.severity === '中') old.mid++; else old.low++; typeMap.set(p, old); } }
      return NextResponse.json({ success: true, evalset, samples, typeStats: [...typeMap.values()] });
    }
    const evalset = await getEvalset(evalsetId);
    if (!evalset) {
      return NextResponse.json({ success: false, error: '评测集不存在' }, { status: 404 });
    }
    const { searchParams } = new URL(request.url);
    const num = (s: string | null): number | undefined => {
      if (!s) return undefined;
      const n = Number.parseInt(s, 10);
      return Number.isNaN(n) ? undefined : n;
    };
    const samples = await queryEvalsetSamples(evalsetId, {
      taskId: num(searchParams.get('taskId')),
      severity: searchParams.get('severity') ?? undefined,
      problemType: searchParams.get('problemType') ?? undefined,
    });
    // 问题分布统计（按评测集全量成员口径，不受样本筛选影响）
    const typeStats = await queryEvalsetTypeStats(evalsetId);
    return NextResponse.json({ success: true, evalset, samples, typeStats });
  } catch (err) {
    console.error('[evalsets/[id] GET]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '查询失败' },
      { status: 500 }
    );
  }
}

// PATCH /api/evalsets/[id] — 重命名 / 修改描述
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const evalsetId = await parseId(id);
    if (evalsetId == null) {
      return NextResponse.json({ success: false, error: '无效的评测集 ID' }, { status: 400 });
    }
    const cur = await queryOne<{ name: string; description: string }>(
      `SELECT name, description FROM ${TABLES.evalsets} WHERE id = $1`,
      [evalsetId]
    );
    if (!cur) {
      return NextResponse.json({ success: false, error: '评测集不存在' }, { status: 404 });
    }
    const body = (await request.json().catch(() => ({}))) as {
      name?: string;
      description?: string;
    };
    const name = body.name !== undefined ? body.name.trim() : cur.name;
    if (!name) {
      return NextResponse.json({ success: false, error: '评测集名称不能为空' }, { status: 400 });
    }
    if (name.length > 100) {
      return NextResponse.json(
        { success: false, error: '评测集名称过长（最多 100 字）' },
        { status: 400 }
      );
    }
    const dup = await queryOne<{ id: number }>(
      `SELECT id FROM ${TABLES.evalsets} WHERE name = $1 AND id <> $2`,
      [name, evalsetId]
    );
    if (dup) {
      return NextResponse.json({ success: false, error: '同名评测集已存在' }, { status: 409 });
    }
    const description =
      body.description !== undefined ? body.description.trim().slice(0, 500) : cur.description;
    const updated = await queryOne<Evalset>(
      `UPDATE ${TABLES.evalsets}
       SET name = $2, description = $3
       WHERE id = $1
       RETURNING id, name, description, created_by AS "createdBy", created_at AS "createdAt"`,
      [evalsetId, name, description]
    );
    return NextResponse.json({ success: true, evalset: updated });
  } catch (err) {
    console.error('[evalsets/[id] PATCH]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '更新失败' },
      { status: 500 }
    );
  }
}

// DELETE /api/evalsets/[id] — 删除评测集（仅删评测集及成员关系，标注数据不动）
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const evalsetId = await parseId(id);
    if (evalsetId == null) {
      return NextResponse.json({ success: false, error: '无效的评测集 ID' }, { status: 400 });
    }
    const res = await execute(`DELETE FROM ${TABLES.evalsets} WHERE id = $1`, [evalsetId]);
    if ((res.rowCount ?? 0) === 0) {
      return NextResponse.json({ success: false, error: '评测集不存在或已删除' }, { status: 404 });
    }
    return NextResponse.json({ success: true, deletedId: evalsetId });
  } catch (err) {
    console.error('[evalsets/[id] DELETE]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '删除失败' },
      { status: 500 }
    );
  }
}
