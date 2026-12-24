import { NextResponse } from 'next/server';
import { queryOne, TABLES } from '@/lib/db';

export const runtime = 'nodejs';

// GET /api/sessions/[id]/record-audio
// 服务端代理播放 CSV 自带的原始录音（OSS 内网地址，浏览器无法直连，由 Pod 侧转发）
// 支持 Range 透传（浏览器 <audio> 拖动进度条时走 206 分段）
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const sessionId = Number.parseInt(id, 10);
    if (Number.isNaN(sessionId)) {
      return NextResponse.json({ success: false, error: '无效的会话 ID' }, { status: 400 });
    }
    const row = await queryOne<{ recordUrl: string | null }>(
      `SELECT record_url AS "recordUrl" FROM ${TABLES.sessions} WHERE id = $1`,
      [sessionId]
    );
    if (!row?.recordUrl) {
      return NextResponse.json({ success: false, error: '该会话没有原始录音地址' }, { status: 404 });
    }

    const range = request.headers.get('range');
    // 上游瞬时网络错误自动重试一次（整体超时 120s）
    let upstream: Response | null = null;
    let lastErrMsg = '网络异常';
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(row.recordUrl, {
          headers: range ? { Range: range } : undefined,
          signal: AbortSignal.timeout(120_000),
        });
        if (res.ok || res.status === 206) {
          upstream = res;
          break;
        }
        // 上游明确报错（如 403/404）：非瞬时问题，不重试，直接透出
        lastErrMsg = `HTTP ${res.status}`;
        if (res.status >= 400 && res.status < 500) break;
      } catch {
        // DNS/连接失败等瞬时错误：重试一次
      }
    }
    if (!upstream) {
      console.error('[record-audio] 上游获取失败:', row.recordUrl, lastErrMsg);
      return NextResponse.json(
        { success: false, error: `录音获取失败（${lastErrMsg}）` },
        { status: 502 }
      );
    }

    const headers = new Headers();
    headers.set('Content-Type', upstream.headers.get('content-type') ?? 'audio/wav');
    headers.set('Accept-Ranges', 'bytes');
    headers.set('Cache-Control', 'private, max-age=3600');
    const len = upstream.headers.get('content-length');
    if (len) headers.set('Content-Length', len);
    const contentRange = upstream.headers.get('content-range');
    if (contentRange) headers.set('Content-Range', contentRange);

    return new Response(upstream.body, { status: upstream.status, headers });
  } catch (err) {
    console.error('[record-audio GET]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '录音代理失败' },
      { status: 500 }
    );
  }
}
