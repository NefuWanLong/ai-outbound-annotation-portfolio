import { NextResponse } from 'next/server';
import { queryOne, execute, TABLES } from '@/lib/db';

export const runtime = 'nodejs';

// 环境变量：SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY（anon key，可上传 audio bucket）
function supabaseConfig() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Supabase 配置缺失');
  return { url: url.replace(/\/$/, ''), key };
}

const AUDIO_EXT_RE = /\.(mp3|wav|m4a|aac|ogg|opus|flac|webm)$/i;
const MAX_AUDIO_BYTES = 200 * 1024 * 1024; // 200MB

// GET /api/sessions/[id]/audio → 当前音频信息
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
    const row = await queryOne<{ audioUrl: string | null; audioName: string | null; audioUploadedAt: string | null }>(
      `SELECT audio_url AS "audioUrl", audio_name AS "audioName", audio_uploaded_at AS "audioUploadedAt"
       FROM ${TABLES.sessions} WHERE id = $1`,
      [sessionId]
    );
    if (!row) {
      return NextResponse.json({ success: false, error: '会话不存在' }, { status: 404 });
    }
    return NextResponse.json({ success: true, audio: row });
  } catch (err) {
    console.error('[session audio GET]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '查询失败' },
      { status: 500 }
    );
  }
}

// POST /api/sessions/[id]/audio  multipart: file → 上传到 Storage audio bucket 并记录 URL
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const sessionId = Number.parseInt(id, 10);
    if (Number.isNaN(sessionId)) {
      return NextResponse.json({ success: false, error: '无效的会话 ID' }, { status: 400 });
    }
    const session = await queryOne<{ id: number; audioUrl: string | null }>(
      `SELECT id, audio_url AS "audioUrl" FROM ${TABLES.sessions} WHERE id = $1`,
      [sessionId]
    );
    if (!session) {
      return NextResponse.json({ success: false, error: '会话不存在' }, { status: 404 });
    }

    const form = await request.formData();
    const file = form.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ success: false, error: '缺少音频文件' }, { status: 400 });
    }
    if (!AUDIO_EXT_RE.test(file.name)) {
      return NextResponse.json(
        { success: false, error: '仅支持 mp3/wav/m4a/aac/ogg/opus/flac/webm 格式' },
        { status: 400 }
      );
    }
    if (file.size > MAX_AUDIO_BYTES) {
      return NextResponse.json({ success: false, error: '音频文件不能超过 200MB' }, { status: 400 });
    }

    const { url: sbUrl, key: anonKey } = supabaseConfig();
    const ext = (file.name.match(AUDIO_EXT_RE) ?? ['.mp3'])[0].toLowerCase();
    const objectPath = `session-${sessionId}-${Date.now()}${ext}`;

    // 1) 上传到 Storage（anon key + insert policy，workflow 已配好）
    const upRes = await fetch(`${sbUrl}/storage/v1/object/audio/${objectPath}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${anonKey}`,
        'Content-Type': file.type || 'application/octet-stream',
        'x-upsert': 'false',
      },
      body: await file.arrayBuffer(),
    });
    if (!upRes.ok) {
      const errText = await upRes.text();
      console.error('[session audio POST] storage upload failed', upRes.status, errText);
      return NextResponse.json(
        { success: false, error: `音频上传到存储失败（${upRes.status}）` },
        { status: 500 }
      );
    }

    const publicUrl = `${sbUrl}/storage/v1/object/audio/${objectPath}`;

    // 2) 替换旧音频时删除旧对象（delete policy 已配；失败不阻塞，只打日志）
    if (session.audioUrl) {
      const oldPath = session.audioUrl.split('/object/audio/')[1];
      if (oldPath) {
        try {
          await fetch(`${sbUrl}/storage/v1/object/audio/${oldPath}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${anonKey}` },
          });
        } catch (e) {
          console.error('[session audio POST] old audio delete failed', e);
        }
      }
    }

    // 3) 记录到 sessions 表
    await execute(
      `UPDATE ${TABLES.sessions}
       SET audio_url = $1, audio_name = $2, audio_uploaded_at = now()
       WHERE id = $3`,
      [publicUrl, file.name, sessionId]
    );

    return NextResponse.json({
      success: true,
      audio: { audioUrl: publicUrl, audioName: file.name, audioUploadedAt: new Date().toISOString() },
    });
  } catch (err) {
    console.error('[session audio POST]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '上传失败' },
      { status: 500 }
    );
  }
}

// DELETE /api/sessions/[id]/audio → 移除音频（Storage 对象 + DB 记录）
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
      return NextResponse.json({ success: false, error: '会话不存在' }, { status: 404 });
    }
    if (session.audioUrl) {
      const { url: sbUrl, key: anonKey } = supabaseConfig();
      const oldPath = session.audioUrl.split('/object/audio/')[1];
      if (oldPath) {
        try {
          await fetch(`${sbUrl}/storage/v1/object/audio/${oldPath}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${anonKey}` },
          });
        } catch (e) {
          console.error('[session audio DELETE] object delete failed', e);
        }
      }
    }
    await execute(
      `UPDATE ${TABLES.sessions} SET audio_url = NULL, audio_name = NULL, audio_uploaded_at = NULL WHERE id = $1`,
      [sessionId]
    );
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[session audio DELETE]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '删除失败' },
      { status: 500 }
    );
  }
}
