import { NextResponse } from 'next/server';
import { query, execute, TABLES } from '@/lib/db';

export const runtime = 'nodejs';

interface AnchorBody {
  anchors: { turnIndex: number; startSec: number }[];
}

// PUT /api/sessions/[id]/turn-anchors → 批量保存轮次音频起点（校准模式）
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const sessionId = Number.parseInt(id, 10);
    if (Number.isNaN(sessionId)) {
      return NextResponse.json({ success: false, error: '无效的会话 ID' }, { status: 400 });
    }
    const body = (await request.json()) as AnchorBody;
    if (!Array.isArray(body.anchors)) {
      return NextResponse.json({ success: false, error: 'anchors 格式错误' }, { status: 400 });
    }
    for (const a of body.anchors) {
      await execute(
        `UPDATE ${TABLES.turns} SET start_sec = $1 WHERE session_id = $2 AND turn_index = $3`,
        [a.startSec, sessionId, a.turnIndex]
      );
    }
    const turns = await query<{ turnIndex: number; startSec: number | null }>(
      `SELECT turn_index AS "turnIndex", start_sec AS "startSec"
       FROM ${TABLES.turns} WHERE session_id = $1 AND start_sec IS NOT NULL
       ORDER BY turn_index ASC`,
      [sessionId]
    );
    return NextResponse.json({ success: true, anchors: turns });
  } catch (err) {
    console.error('[turn-anchors PUT]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '保存失败' },
      { status: 500 }
    );
  }
}
