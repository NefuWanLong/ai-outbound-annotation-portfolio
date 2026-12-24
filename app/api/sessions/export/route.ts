import { NextResponse } from 'next/server';
import { query, TABLES } from '@/lib/db';

export const runtime = 'nodejs';

// GET /api/sessions/export?ids=1,2,3 或 ?keyword=xxx
// 导出字段口径与「导入 CSV」完全一致（见 app/api/import/csv 与 lib/parse.ts HEADER_MAP）：
//   用户ID,机器人ID,leads来源Id,leads来源,接通时间,通话时长,加微状态,转化状态,转化时间,录音文件地址,userprompt,通话记录
// 通话记录列按导入时的「编号轮次」格式从 turns 表重建：
//   "N. AI: xxx" / "N. 用户: xxx"；wait 标记还原为 <WAIT{ms}>；被打断 / (用户沉默) 标记本就保存在轮次文本中。
// 导出的文件可直接重新导入（session_key 按 用户ID+接通时间 去重兜底；已填 userprompt 不会被回导覆盖）。
const HEADER = '用户ID,机器人ID,leads来源Id,leads来源,接通时间,通话时长,加微状态,转化状态,转化时间,录音文件地址,userprompt,通话记录';

const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;

interface ExportRow {
  userId: string;
  robotId: string | null;
  leadsSourceId: string | null;
  leadsSource: string | null;
  callTime: string | null;
  durationSec: number | null;
  wechatStatus: string | null;
  convertStatus: string | null;
  convertTime: string | null;
  recordUrl: string | null;
  userPrompt: string | null;
  turns: { turnIndex: number; role: string; text: string; flags: string[]; waitMs: number | null }[] | null;
}

/** 将 turns 重建为导入 CSV 的「通话记录」文本（与 parseTranscript 的解析格式互逆） */
function rebuildTranscript(
  turns: NonNullable<ExportRow['turns']>
): string {
  return turns
    .map((t) => {
      const roleText = t.role === 'assistant' ? 'AI' : '用户';
      const wait = Array.isArray(t.flags) && t.flags.includes('wait') && t.waitMs ? `<WAIT{${t.waitMs}}>` : '';
      return `${t.turnIndex}. ${roleText}: ${t.text ?? ''}${wait}`;
    })
    .join('\n');
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);

    // 导出范围：优先 ids（勾选行，最多 500 与批量删除上限一致）；否则按 keyword 全量（复用列表搜索口径）
    const idsParam = (searchParams.get('ids') ?? '').trim();
    const keyword = (searchParams.get('keyword') ?? '').trim();
    const ids = idsParam
      ? idsParam.split(',').map((n) => Number.parseInt(n, 10)).filter((n) => Number.isInteger(n) && n > 0)
      : [];
    if (ids.length > 500) {
      return NextResponse.json({ success: false, error: '单次最多导出 500 条' }, { status: 400 });
    }

    const params: unknown[] = [];
    let where: string;
    if (ids.length > 0) {
      params.push(ids);
      where = `WHERE s.id = ANY($1::int[])`;
    } else if (keyword) {
      params.push(`%${keyword}%`);
      where = `WHERE (s.user_id ILIKE $1 OR s.leads_source ILIKE $1 OR s.robot_id ILIKE $1)`;
    } else {
      where = '';
    }

    const rows = await query<ExportRow>(
      `SELECT s.user_id AS "userId", s.robot_id AS "robotId",
              s.leads_source_id AS "leadsSourceId", s.leads_source AS "leadsSource",
              to_char(s.call_time AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD HH24:MI:SS') AS "callTime",
              s.duration_sec AS "durationSec",
              s.wechat_status AS "wechatStatus", s.convert_status AS "convertStatus",
              to_char(s.convert_time AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD HH24:MI:SS') AS "convertTime",
              s.record_url AS "recordUrl",
              to_jsonb(s)->>'user_prompt' AS "userPrompt",
              t.turns AS "turns"
       FROM ${TABLES.sessions} s
       LEFT JOIN LATERAL (
         SELECT jsonb_agg(jsonb_build_object(
                  'turnIndex', t2.turn_index, 'role', t2.role, 'text', t2.text,
                  'flags', t2.flags, 'waitMs', t2.wait_ms)
                  ORDER BY t2.turn_index) AS turns
         FROM ${TABLES.turns} t2
         WHERE t2.session_id = s.id
       ) t ON TRUE
       ${where}
       ORDER BY s.id ASC`,
      params
    );

    if (rows.length === 0) {
      return NextResponse.json({ success: false, error: '没有可导出的数据' }, { status: 404 });
    }

    const lines = rows.map((r) =>
      [
        r.userId,
        r.robotId ?? '',
        r.leadsSourceId ?? '',
        r.leadsSource ?? '',
        r.callTime ?? '',
        r.durationSec ?? '',
        r.wechatStatus ?? '',
        r.convertStatus ?? '',
        r.convertTime ?? '',
        r.recordUrl ?? '',
        r.userPrompt ?? '',
        esc(r.turns && r.turns.length > 0 ? rebuildTranscript(r.turns) : ''),
      ].join(',')
    );
    const csv = ['\uFEFF' + HEADER, ...lines].join('\n');

    const ts = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const stamp = `${ts.getFullYear()}${pad(ts.getMonth() + 1)}${pad(ts.getDate())}_${pad(ts.getHours())}${pad(ts.getMinutes())}`;
    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="sessions_${stamp}.csv"`,
      },
    });
  } catch (err) {
    console.error('[sessions/export GET]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '导出失败' },
      { status: 500 }
    );
  }
}
