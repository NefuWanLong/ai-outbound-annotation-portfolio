import { NextResponse } from 'next/server';
import { stringify } from 'yaml';
import { query, queryOne, TABLES } from '@/lib/db';
import { normalizeProblemTypes } from '@/lib/normalize';
import type { LabelRow } from '@/lib/types';

export const runtime = 'nodejs';

// GET /api/evalsets/[id]/export?format=yaml|csv&severity=&problemType=&taskId=&caseId=&addedFrom=&addedTo=
// 导出口径：该评测集内全部成员样本。
// 上下文口径：截止到标注轮次的全部上文（导出时从 turns 表实时取，不含标注轮）。
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const evalsetId = Number.parseInt(id, 10);
    if (Number.isNaN(evalsetId)) {
      return NextResponse.json({ success: false, error: '无效的评测集 ID' }, { status: 400 });
    }
    const evalset = await queryOne<{ name: string }>(
      `SELECT name FROM ${TABLES.evalsets} WHERE id = $1`,
      [evalsetId]
    );
    if (!evalset) {
      return NextResponse.json({ success: false, error: '评测集不存在' }, { status: 404 });
    }

    const { searchParams } = new URL(request.url);
    const format = (searchParams.get('format') ?? 'yaml').toLowerCase();
    const severity = searchParams.get('severity');
    const problemType = searchParams.get('problemType');
    const taskId = searchParams.get('taskId');
    const caseId = searchParams.get('caseId');
    // 加入评测集时间范围（YYYY-MM-DD，含边界当天；与前端客户端筛选口径一致）
    const addedFrom = searchParams.get('addedFrom');
    const addedTo = searchParams.get('addedTo');
    const dateRe = /^\d{4}-\d{2}-\d{2}$/;

    const conditions = [`ei.evalset_id = $1`];
    const sqlParams: unknown[] = [evalsetId];
    if (severity) {
      sqlParams.push(severity);
      conditions.push(`l.severity = $${sqlParams.length}`);
    }
    if (problemType) {
      sqlParams.push(`%${problemType}%`);
      conditions.push(`l.problem_types::text ILIKE $${sqlParams.length}`);
    }
    if (taskId && !Number.isNaN(Number.parseInt(taskId, 10))) {
      sqlParams.push(Number.parseInt(taskId, 10));
      conditions.push(`t.id = $${sqlParams.length}`);
    }
    if (caseId && caseId.trim()) {
      // 与前端筛选口径一致：对 case_{sessionId}_{turnIndex} 做不区分大小写的包含匹配。
      // 转义 LIKE 特殊字符（\ % _），保证输入按字面量匹配，等价于 JS 的 includes。
      const pattern = `%${caseId.trim().replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_')}%`;
      sqlParams.push(pattern);
      conditions.push(`('case_' || l.session_id || '_' || l.turn_index) ILIKE $${sqlParams.length}`);
    }
    if (addedFrom && dateRe.test(addedFrom)) {
      // 参数只传纯日期；时区解释遵循数据库会话时区（与页面展示同为 +08:00）
      sqlParams.push(addedFrom);
      conditions.push(`ei.added_at >= ($${sqlParams.length}::date)::timestamptz`);
    }
    if (addedTo && dateRe.test(addedTo)) {
      // 截止日期含当天：added_at < 次日 00:00。注意参数化值是数据不是 SQL，
      // 区间运算必须写在 SQL 表达式里（$n::date + interval），不能拼进参数字符串
      sqlParams.push(addedTo);
      conditions.push(`ei.added_at < ($${sqlParams.length}::date + interval '1 day')`);
    }
    const where = `WHERE ${conditions.join(' AND ')}`;

    const rows = (
      await query<
        Omit<LabelRow, 'problemTypes'> & {
          userPrompt: string | null;
          targetText: string | null;
          sessionUserId: string;
          problemTypes: unknown;
          missed: boolean;
          reviewDecision: 'approved' | 'rejected' | null;
          addedAt: string | null;
          addedBy: string | null;
          fullContext: { turn: number; role: string; text: string }[] | null;
        }
      >(
        `SELECT l.id, l.task_item_id AS "taskItemId", l.session_id AS "sessionId",
              l.turn_index AS "turnIndex", l.speaker,
              l.problem_types AS "problemTypes", l.severity, l.comment,
              l.expected_behavior AS "expectedBehavior", l.context_range AS "contextRange",
              l.annotator, l.created_at AS "createdAt",
              ei.added_at AS "addedAt", ei.added_by AS "addedBy",
              l.missed, l.review_decision AS "reviewDecision",
              l.unevaluable, l.unevaluable_reasons AS "unevaluableReasons",
              l.unevaluable_note AS "unevaluableNote",
              t.title AS "taskTitle",
              to_jsonb(s)->>'user_prompt' AS "userPrompt",
              s.user_id AS "sessionUserId",
              tt.text AS "targetText",
              fc.ctx AS "fullContext"
       FROM ${TABLES.evalsetItems} ei
       JOIN ${TABLES.labels} l
         ON l.task_item_id = ei.task_item_id AND l.turn_index = ei.turn_index
       JOIN ${TABLES.taskItems} i ON i.id = l.task_item_id
       JOIN ${TABLES.tasks} t ON t.id = i.task_id
       JOIN ${TABLES.sessions} s ON s.id = l.session_id
       LEFT JOIN ${TABLES.turns} tt
         ON tt.session_id = l.session_id AND tt.turn_index = l.turn_index
       LEFT JOIN LATERAL (
         SELECT jsonb_agg(jsonb_build_object(
                  'turn', t2.turn_index, 'role', t2.role, 'text', t2.text)
                  ORDER BY t2.turn_index) AS ctx
         FROM ${TABLES.turns} t2
         WHERE t2.session_id = l.session_id AND t2.turn_index < l.turn_index
       ) fc ON TRUE
       ${where}
       ORDER BY l.id ASC`,
        sqlParams
      )
    ).map((r) => ({
      ...r,
      problemTypes: normalizeProblemTypes(r.problemTypes),
      fullContext: Array.isArray(r.fullContext) ? r.fullContext : [],
      unevaluableReasons: Array.isArray(r.unevaluableReasons)
        ? r.unevaluableReasons.filter((x): x is string => typeof x === 'string')
        : [],
    }));

    if (format === 'csv') {
      const header = 'sample_id,session_id,user_id,task,turn_index,speaker,problem_types,severity,comment,expected_behavior,context_turns,annotator,review,unevaluable,unevaluable_reasons,added_at,added_by,user_prompt';
      const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
      const lines = rows.map((r) => {
        const sampleId = `case_${r.sessionId}_${r.turnIndex}`;
        return [
          sampleId,
          r.sessionId,
          r.sessionUserId,
          esc(r.taskTitle ?? ''),
          r.turnIndex,
          r.speaker,
          esc((r.problemTypes ?? []).join('|')),
          r.severity,
          esc(r.comment ?? ''),
          esc(r.expectedBehavior ?? ''),
          r.fullContext?.length ?? 0,
          esc(r.annotator),
          r.missed ? 'missed' : r.reviewDecision ?? 'included',
          r.unevaluable === true ? '1' : '',
          esc((r.unevaluableReasons ?? []).join('|')),
          // pg 驱动会把 timestamptz 解析成 Date 对象，统一格式化为本地 ISO（秒级），避免输出 "Wed Nov 25 2026..." 长格式
          r.addedAt
            ? (() => {
                const d = new Date(r.addedAt);
                return Number.isNaN(d.getTime())
                  ? ''
                  : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
              })()
            : '',
          esc(r.addedBy ?? ''),
          esc(r.userPrompt ?? ''),
        ].join(',');
      });
      const csv = ['\uFEFF' + header, ...lines].join('\n');
      return new NextResponse(csv, {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="evalset_${evalsetId}.csv"`,
        },
      });
    }

    const samples = rows.map((r) => {
      const messages = (r.fullContext ?? []).map((c) => ({
        role: c.role === 'assistant' ? ('assistant' as const) : ('user' as const),
        content: c.text,
      }));
      return {
        sample_id: `case_${r.sessionId}_${r.turnIndex}`,
        user_prompt: r.userPrompt ?? null,
        messages,
        target_turn: {
          turn: r.turnIndex,
          role: r.speaker,
          original_text: r.targetText,
          note:
            r.speaker === 'assistant'
              ? '评测时把 messages 喂给新模型生成本轮 assistant 回复，与 original_text 对比'
              : '评测时用新模型生成本轮用户侧响应，与 original_text 对比',
        },
        label: {
          problem_types: r.problemTypes,
          severity: r.severity,
          comment: r.comment,
          expected_behavior: r.expectedBehavior,
        },
        context_range: r.contextRange,
        meta: {
          session_id: r.sessionId,
          user_id: r.sessionUserId,
          task: r.taskTitle,
          task_item_id: r.taskItemId,
          annotator: r.annotator,
          annotated_at: r.createdAt,
          added_at: r.addedAt,
          added_by: r.addedBy,
          review: r.missed ? 'missed' : r.reviewDecision ?? 'included',
          unevaluable: r.unevaluable === true,
          unevaluable_reasons: r.unevaluableReasons ?? [],
          unevaluable_note: r.unevaluableNote ?? null,
        },
      };
    });
    const yamlOut = samples.map((s) => `---\n${stringify(s)}`).join('');
    return new NextResponse(yamlOut, {
      headers: {
        'Content-Type': 'application/yaml; charset=utf-8',
        'Content-Disposition': `attachment; filename="evalset_${evalsetId}.yaml"`,
      },
    });
  } catch (err) {
    console.error('[evalsets/[id]/export GET]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '导出失败' },
      { status: 500 }
    );
  }
}
