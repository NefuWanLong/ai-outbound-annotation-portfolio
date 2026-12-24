import { NextResponse } from 'next/server';
import { queryOne, TABLES } from '@/lib/db';
import { deleteSessionsByIds } from '@/lib/session-delete';

export const runtime = 'nodejs';

// DELETE /api/sessions/[id] → 删除单个会话
// 级联关系（FK ON DELETE CASCADE）：turns / task_items / labels / ai_labels 自动随会话删除；
// 若会话带有自上传音频，同时清理 Supabase Storage 中的对象
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const sessionId = Number.parseInt(id, 10);
    if (Number.isNaN(sessionId)) {
      return NextResponse.json({ success: false, error: '无效的会话 ID' }, { status: 400 });
    }
    const session = await queryOne<{ audioUrl: string | null }>(
      `SELECT audio_url AS "audioUrl" FROM ${TABLES.sessions} WHERE id = $1`,
      [sessionId]
    );
    if (!session) {
      return NextResponse.json({ success: false, error: '会话不存在或已删除' }, { status: 404 });
    }
    const result = await deleteSessionsByIds([sessionId]);
    return NextResponse.json({ success: true, deleted: result.deleted });
  } catch (err) {
    console.error('[session DELETE]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '删除失败' },
      { status: 500 }
    );
  }
}
