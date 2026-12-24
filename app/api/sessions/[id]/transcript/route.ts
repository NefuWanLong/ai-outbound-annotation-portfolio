import { NextResponse } from 'next/server';
import { query, queryOne, TABLES } from '@/lib/db';
import type { Turn } from '@/lib/types';
import { isLocalMockMode, mockEvalsetTurns } from '@/lib/mock-data';

export const runtime = 'nodejs';

// Next.js 15: params 是 Promise
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const sessionId = Number.parseInt(id, 10);
    if (Number.isNaN(sessionId)) {
      return NextResponse.json({ success: false, error: '无效的会话 ID' }, { status: 400 });
    }
    if (isLocalMockMode()) return NextResponse.json({ success: true, turns: mockEvalsetTurns(sessionId), audio: null });
    const turns = await query<Turn & { id: number }>(
      `SELECT turn_index AS "turnIndex", role, text, flags, wait_ms AS "waitMs",
              start_sec AS "startSec"
       FROM ${TABLES.turns} WHERE session_id = $1 ORDER BY turn_index ASC`,
      [sessionId]
    );
    const audio = await queryOne<{
      audioUrl: string | null;
      recordUrl: string | null;
      audioName: string | null;
      durationSec: number | null;
    }>(
      `SELECT audio_url AS "audioUrl", record_url AS "recordUrl",
              audio_name AS "audioName", duration_sec AS "durationSec"
       FROM ${TABLES.sessions} WHERE id = $1`,
      [sessionId]
    );
    return NextResponse.json({ success: true, turns, audio: audio ?? null });
  } catch (err) {
    console.error('[transcript GET]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '查询失败' },
      { status: 500 }
    );
  }
}
