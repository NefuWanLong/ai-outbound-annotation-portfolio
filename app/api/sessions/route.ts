import { NextResponse } from 'next/server';
import { query, queryOne, TABLES } from '@/lib/db';
import { deleteSessionsByIds } from '@/lib/session-delete';
import type { SessionInfo } from '@/lib/types';
import { isLocalMockMode, mockSessions } from '@/lib/mock-data';

export const runtime = 'nodejs';

// call_time 为 timestamptz（数据源为北京时间），统一在 SQL 层格式化为 yyyy-mm-dd hh:mm:ss，
// 避免不同浏览器时区导致展示不一致
const FMT_CALL_TIME = `to_char(s.call_time AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD HH24:MI:SS') AS "callTime"`;
const FMT_UPLOADED_AT = `to_char(s.uploaded_at AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD HH24:MI:SS') AS "uploadedAt"`;

export async function GET(request: Request) {
  try {
    if(isLocalMockMode()) { const page=Number(new URL(request.url).searchParams.get('page')||1), pageSize=Number(new URL(request.url).searchParams.get('pageSize')||20); return NextResponse.json({success:true,total:mockSessions.length,page,pageSize,sessions:mockSessions.slice((page-1)*pageSize,page*pageSize)}); }
    const { searchParams } = new URL(request.url);
    const keyword = (searchParams.get('keyword') ?? '').trim();
    const sessionId = searchParams.get('id');
    // 分页参数：page 从 1 开始；pageSize=0 表示全量（任务管理选择会话等场景）
    const pageRaw = Number.parseInt(searchParams.get('page') ?? '1', 10);
    const pageSizeRaw = Number.parseInt(searchParams.get('pageSize') ?? '20', 10);
    const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;
    const pageSize = Number.isFinite(pageSizeRaw) && pageSizeRaw >= 0 ? Math.min(pageSizeRaw, 5000) : 20;

    // 筛选参数（任务创建「选择会话」面板）：
    // - durationMin/durationMax：通话时长（秒）
    // - uploadedFrom/uploadedTo：上传时间（yyyy-mm-dd 或 yyyy-mm-dd hh:mm:ss，含当天）
    // - convert：转化状态（converted=已转化 / not_converted=未转化 / 其他值按关键字匹配）
    // - inTask：true=仅在任务中 / false=仅不在任务中 / 不传=全部
    const durationMin = Number.parseFloat(searchParams.get('durationMin') ?? '');
    const durationMax = Number.parseFloat(searchParams.get('durationMax') ?? '');
    const uploadedFrom = (searchParams.get('uploadedFrom') ?? '').trim();
    const uploadedTo = (searchParams.get('uploadedTo') ?? '').trim();
    const convert = (searchParams.get('convert') ?? '').trim();
    const inTaskParam = (searchParams.get('inTask') ?? '').trim();

    if (sessionId) {
      const rows = await query<SessionInfo & { flags?: unknown }>(
        `SELECT s.id, s.session_key AS "sessionKey", s.user_id AS "userId", s.robot_id AS "robotId",
                s.leads_source_id AS "leadsSourceId", s.leads_source AS "leadsSource",
                ${FMT_CALL_TIME}, s.duration_sec AS "durationSec",
                s.wechat_status AS "wechatStatus", s.convert_status AS "convertStatus",
                s.convert_time AS "convertTime", s.record_url AS "recordUrl",
                s.imported_file AS "importedFile", to_jsonb(s)->>'user_prompt' AS "userPrompt",
                ${FMT_UPLOADED_AT}
         FROM ${TABLES.sessions} s WHERE s.id = $1`,
        [sessionId]
      );
      if (rows.length === 0) {
        return NextResponse.json({ success: false, error: '会话不存在' }, { status: 404 });
      }
      return NextResponse.json({ success: true, session: rows[0] });
    }

    const params: unknown[] = [];
    const conds: string[] = [];
    if (keyword) {
      params.push(`%${keyword}%`);
      conds.push(`(s.user_id ILIKE $${params.length} OR s.leads_source ILIKE $${params.length} OR s.robot_id ILIKE $${params.length})`);
    }
    if (Number.isFinite(durationMin)) {
      params.push(durationMin);
      conds.push(`s.duration_sec >= $${params.length}`);
    }
    if (Number.isFinite(durationMax)) {
      params.push(durationMax);
      conds.push(`s.duration_sec <= $${params.length}`);
    }
    if (uploadedFrom) {
      params.push(`${uploadedFrom} 00:00:00`);
      conds.push(`s.uploaded_at >= $${params.length}::timestamp AT TIME ZONE 'Asia/Shanghai'`);
    }
    if (uploadedTo) {
      params.push(`${uploadedTo} 23:59:59.999`);
      conds.push(`s.uploaded_at <= $${params.length}::timestamp AT TIME ZONE 'Asia/Shanghai'`);
    }
    if (convert === 'converted') {
      conds.push(`s.convert_status IS NOT NULL AND s.convert_status <> '' AND s.convert_status NOT LIKE '未%' AND s.convert_status NOT LIKE '%失败%'`);
    } else if (convert === 'not_converted') {
      conds.push(`(s.convert_status IS NULL OR s.convert_status = '' OR s.convert_status LIKE '未%' OR s.convert_status LIKE '%失败%')`);
    } else if (convert) {
      params.push(`%${convert}%`);
      conds.push(`s.convert_status ILIKE $${params.length}`);
    }
    // 「是否在任务中」与派发防冲突口径一致：只要该通话已在任意任务项中出现过即算在任务中
    if (inTaskParam === 'true') {
      conds.push(`EXISTS (SELECT 1 FROM ${TABLES.taskItems} ti WHERE ti.session_id = s.id)`);
    } else if (inTaskParam === 'false') {
      conds.push(`NOT EXISTS (SELECT 1 FROM ${TABLES.taskItems} ti WHERE ti.session_id = s.id)`);
    }
    const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';

    const baseSelect = `SELECT s.id, s.session_key AS "sessionKey", s.user_id AS "userId", s.robot_id AS "robotId",
            s.leads_source_id AS "leadsSourceId", s.leads_source AS "leadsSource",
            ${FMT_CALL_TIME}, s.duration_sec AS "durationSec",
            s.wechat_status AS "wechatStatus", s.convert_status AS "convertStatus",
            s.convert_time AS "convertTime", s.record_url AS "recordUrl",
            s.imported_file AS "importedFile", to_jsonb(s)->>'user_prompt' AS "userPrompt",
            s.audio_url AS "audioUrl", s.audio_name AS "audioName",
            s.audio_uploaded_at AS "audioUploadedAt",
            ${FMT_UPLOADED_AT},
            (SELECT count(*) FROM ${TABLES.turns} t WHERE t.session_id = s.id) AS "turnCount",
            EXISTS (SELECT 1 FROM ${TABLES.taskItems} ti WHERE ti.session_id = s.id) AS "inTask"`;

    const totalRow = await queryOne<{ total: string }>(
      `SELECT count(*) AS total FROM ${TABLES.sessions} s ${where}`,
      params
    );
    const total = Number(totalRow?.total ?? 0);

    // 排序：按上传时间降序（数据管理与会话选择面板统一口径）
    const orderBy = `ORDER BY s.uploaded_at DESC NULLS LAST, s.id DESC`;

    if (pageSize === 0) {
      // 全量模式：不限制条数
      const rows = await query<SessionInfo & { turnCount: string; inTask: boolean }>(
        `${baseSelect}
         FROM ${TABLES.sessions} s ${where}
         ${orderBy}`,
        params
      );
      return NextResponse.json({
        success: true,
        sessions: rows.map((r) => ({ ...r, turnCount: Number(r.turnCount) })),
        total,
        page,
        pageSize: 0,
      });
    }

    params.push(pageSize, (page - 1) * pageSize);
    const rows = await query<SessionInfo & { turnCount: string; inTask: boolean }>(
      `${baseSelect}
       FROM ${TABLES.sessions} s ${where}
       ${orderBy}
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    return NextResponse.json({
      success: true,
      sessions: rows.map((r) => ({ ...r, turnCount: Number(r.turnCount), inTask: r.inTask === true })),
      total,
      page,
      pageSize,
    });
  } catch (err) {
    console.error('[sessions GET]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '查询失败' },
      { status: 500 }
    );
  }
}

// DELETE /api/sessions  body: { ids: number[] } → 批量删除会话
// 单个删除走 DELETE /api/sessions/[id]；本接口用于批量（勾选多行后一键删除）
export async function DELETE(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as { ids?: unknown } | null;
    const ids = Array.isArray(body?.ids) ? body!.ids : [];
    const clean = ids
      .map((n) => Number(n))
      .filter((n) => Number.isInteger(n) && n > 0);
    if (clean.length === 0) {
      return NextResponse.json({ success: false, error: '请提供要删除的会话 ID' }, { status: 400 });
    }
    if (clean.length > 500) {
      return NextResponse.json({ success: false, error: '单次最多删除 500 条' }, { status: 400 });
    }
    const result = await deleteSessionsByIds(clean);
    return NextResponse.json({ success: true, deleted: result.deleted });
  } catch (err) {
    console.error('[sessions DELETE]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '删除失败' },
      { status: 500 }
    );
  }
}
