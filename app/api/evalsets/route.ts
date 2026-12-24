import { NextResponse } from 'next/server';
import { query, queryOne, TABLES } from '@/lib/db';
import { sessionLdapFromRequest } from '@/lib/auth';
import type { Evalset } from '@/lib/types';
import { isLocalMockMode, mockEvalsets } from '@/lib/mock-data';

export const runtime = 'nodejs';

// GET /api/evalsets — 评测集列表（含样本数）
export async function GET() {
  if (isLocalMockMode()) return NextResponse.json({ success: true, evalsets: mockEvalsets });
  try {
    const evalsets = await query<Evalset>(
      `SELECT e.id, e.name, e.description, e.created_by AS "createdBy",
              e.created_at AS "createdAt",
              count(ei.id)::int AS "itemCount"
       FROM ${TABLES.evalsets} e
       LEFT JOIN ${TABLES.evalsetItems} ei ON ei.evalset_id = e.id
       GROUP BY e.id
       ORDER BY e.id DESC`
    );
    return NextResponse.json({ success: true, evalsets });
  } catch (err) {
    console.error('[evalsets GET]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '查询失败' },
      { status: 500 }
    );
  }
}

// POST /api/evalsets — 创建评测集
export async function POST(request: Request) {
  if (isLocalMockMode()) {
    const body = await request.json().catch(() => ({})) as { name?: string; description?: string };
    const name = (body.name ?? '').trim();
    if (!name) return NextResponse.json({ success: false, error: '评测集名称不能为空' }, { status: 400 });
    if (mockEvalsets.some((e) => e.name === name)) return NextResponse.json({ success: false, error: '同名评测集已存在' }, { status: 409 });
    const evalset = { id: Math.max(...mockEvalsets.map((e) => e.id), 0) + 1, name, description: (body.description ?? '').trim(), createdBy: 'wanlongbj', createdAt: new Date().toISOString(), itemCount: 0 };
    mockEvalsets.unshift(evalset);
    return NextResponse.json({ success: true, evalset });
  }
  try {
    const body = (await request.json().catch(() => ({}))) as {
      name?: string;
      description?: string;
    };
    const name = (body.name ?? '').trim();
    if (!name) {
      return NextResponse.json({ success: false, error: '评测集名称不能为空' }, { status: 400 });
    }
    if (name.length > 100) {
      return NextResponse.json(
        { success: false, error: '评测集名称过长（最多 100 字）' },
        { status: 400 }
      );
    }
    const operator = sessionLdapFromRequest(request)?.slice(0, 50) ?? '管理员';
    const created = await queryOne<Evalset>(
      `INSERT INTO ${TABLES.evalsets} (name, description, created_by)
       VALUES ($1, $2, $3)
       ON CONFLICT (name) DO NOTHING
       RETURNING id, name, description, created_by AS "createdBy", created_at AS "createdAt"`,
      [name, (body.description ?? '').trim().slice(0, 500), operator]
    );
    if (!created) {
      return NextResponse.json({ success: false, error: '同名评测集已存在' }, { status: 409 });
    }
    return NextResponse.json({ success: true, evalset: { ...created, itemCount: 0 } });
  } catch (err) {
    console.error('[evalsets POST]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '创建失败' },
      { status: 500 }
    );
  }
}
