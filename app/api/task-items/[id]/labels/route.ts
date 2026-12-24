import { NextResponse } from 'next/server';
import { query, queryOne, getClient, TABLES } from '@/lib/db';
import type { QueryResultRow } from 'pg';
import { sessionLdapFromRequest } from '@/lib/auth';
import { normalizeProblemTypes } from '@/lib/normalize';
import { UNEVALUABLE_REASONS, UNCONVERTED_STAGES } from '@/lib/types';
import type { Turn, ContextRange } from '@/lib/types';

export const runtime = 'nodejs';

interface SaveLabelsBody {
  labels: {
    turnIndex: number;
    speaker: 'assistant' | 'user';
    problemTypes: string[];
    severity: '低' | '中' | '高';
    comment?: string;
    expectedBehavior?: string;
    contextRange: ContextRange;
    // 「不好评测」标记：样本本身的评测难度（与审查通过/拒绝正交）；缺省 false
    unevaluable?: boolean;
    unevaluableReasons?: string[];
    unevaluableNote?: string | null;
    // 「未转化根本原因」标注：环节（单选）+ 备注
    unconvertedStage?: string | null;
    unconvertedNote?: string | null;
  }[];
  action: 'save' | 'submit'; // save=草稿保存，submit=提交验收
  // 管理员修改已验收通过的任务项：不改变任务状态（保持 approved），仅更新标注内容
  adminEdit?: boolean;
  // 审查模式保存（审查人修改已有标注）：按轮次保留 missed / 审查结论 / 评测集标记，
  // 不触发状态流转；标注人普通保存/提交不带此参数，仍走「重置审查字段」语义
  mode?: 'annotate' | 'review';
  // 实际标注人（管理员代标/修改他人任务时传管理员名；缺省回落到任务项 assignee）
  annotator?: string;
}

// 「不好评测」原因只允许落在枚举内，非法项直接丢弃
const VALID_UNEVALUABLE_REASONS = new Set(UNEVALUABLE_REASONS.map((r) => r.key));

/**
 * 判断某轮标注「内容」是否与旧记录一致（用于决定是否保留审查字段）。
 * 内容字段：speaker / problemTypes / severity / comment / expectedBehavior / contextRange。
 * 「不好评测」「未转化原因」等审查人/标注人附加字段不参与比较——它们在保存时本就按轮次回带，
 * 不应触发审查结论重置。
 */
function isLabelContentChanged(
  lb: SaveLabelsBody['labels'][number],
  old: {
    speaker: string;
    problemTypes: unknown;
    severity: string;
    comment: string | null;
    expectedBehavior: string | null;
    contextRange: ContextRange;
  }
): boolean {
  if (lb.speaker !== old.speaker) return true;
  if (lb.severity !== old.severity) return true;
  const newTypes = normalizeProblemTypes(lb.problemTypes);
  const oldTypes = normalizeProblemTypes(old.problemTypes);
  if (
    newTypes.length !== oldTypes.length ||
    newTypes.some((t, i) => t !== oldTypes[i])
  ) {
    return true;
  }
  // comment / expectedBehavior：前端会把 DB 的 NULL 规整为空串回传，空串/纯空白与 NULL 等价，
  // 避免「没改内容却被误判为变化」导致审查字段被误重置
  const normText = (s: string | null | undefined): string | null => {
    const t = typeof s === 'string' ? s.trim() : '';
    return t.length > 0 ? t : null;
  };
  if (normText(lb.comment) !== normText(old.comment)) return true;
  if (normText(lb.expectedBehavior) !== normText(old.expectedBehavior)) return true;
  // contextRange 逐字段比较（jsonb 取回时键序会被 PG 重排，不能用 JSON.stringify 直接比）
  const cr = lb.contextRange ?? { mode: 'full' as const };
  const ocr = old.contextRange ?? { mode: 'full' as const };
  if (cr.mode !== ocr.mode) return true;
  if (cr.mode === 'last_n') {
    const on = ocr.mode === 'last_n' ? ocr.n : undefined;
    if ((cr.n ?? 5) !== (on ?? 5)) return true;
  }
  return false;
}

function sanitizeUnevaluableReasons(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  return input.filter((x): x is string => typeof x === 'string' && VALID_UNEVALUABLE_REASONS.has(x));
}

function sanitizeUnevaluableNote(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const t = input.trim();
  return t.length > 0 ? t.slice(0, 500) : null;
}

// 「未转化环节」只允许落在枚举内；非法/空值回落到 null（未填写）
const VALID_UNCONVERTED_STAGES = new Set<string>(UNCONVERTED_STAGES);

function sanitizeUnconvertedStage(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const t = input.trim();
  return VALID_UNCONVERTED_STAGES.has(t) ? t : null;
}

function sanitizeUnconvertedNote(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const t = input.trim();
  return t.length > 0 ? t.slice(0, 500) : null;
}

// 标注详情：任务项 + 轮次全量 + 已保存标注
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const itemId = Number.parseInt(id, 10);
    if (Number.isNaN(itemId)) {
      return NextResponse.json({ success: false, error: '无效的任务项 ID' }, { status: 400 });
    }
    const item = await queryOne<{
      id: number;
      taskId: number;
      sessionId: number;
      assignee: string;
      status: string;
      rejectNote: string | null;
      taskTitle: string;
      deadline: string | null;
      needsReview: boolean;
      sessionKey: string;
      userId: string;
      userPrompt: string | null;
      robotId: string | null;
      leadsSource: string | null;
      callTime: string | null;
      durationSec: number | null;
      recordUrl: string | null;
      audioUrl: string | null;
      audioName: string | null;
    }>(
      `SELECT i.id, i.task_id AS "taskId", i.session_id AS "sessionId", i.assignee, i.status,
              i.reject_note AS "rejectNote", t.title AS "taskTitle", t.deadline,
              t.needs_review AS "needsReview",
              s.session_key AS "sessionKey", s.user_id AS "userId", s.robot_id AS "robotId",
              to_jsonb(s)->>'user_prompt' AS "userPrompt",
              s.leads_source AS "leadsSource",
              to_char(s.call_time AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD HH24:MI:SS') AS "callTime",
              s.duration_sec AS "durationSec", s.record_url AS "recordUrl",
              s.audio_url AS "audioUrl", s.audio_name AS "audioName"
       FROM ${TABLES.taskItems} i
       JOIN ${TABLES.tasks} t ON t.id = i.task_id
       JOIN ${TABLES.sessions} s ON s.id = i.session_id
       WHERE i.id = $1`,
      [itemId]
    );
    if (!item) {
      return NextResponse.json({ success: false, error: '任务项不存在' }, { status: 404 });
    }
    const turns = await query<Turn & { startSec: number | null }>(
      `SELECT turn_index AS "turnIndex", role, text, flags, wait_ms AS "waitMs", start_sec AS "startSec"
       FROM ${TABLES.turns} WHERE session_id = $1 ORDER BY turn_index ASC`,
      [item.sessionId]
    );
    const labels = (
      await query<{
        id: number;
        turnIndex: number;
        speaker: string;
        problemTypes: unknown;
        severity: string;
        comment: string | null;
        expectedBehavior: string | null;
        contextRange: ContextRange;
        annotator: string;
        createdAt: string | null;
        missed: boolean;
        reviewDecision: 'approved' | 'rejected' | null;
        reviewReason: string | null;
        rejectType: 'wrong_problem_type' | 'unreasonable_reason' | null;
        reviewedBy: string | null;
        reviewedAt: string | null;
        inEvalset: boolean;
        evalsets: { id: number; name: string }[];
        unevaluable: boolean;
        unevaluableReasons: unknown;
        unevaluableNote: string | null;
        unconvertedStage: string | null;
        unconvertedNote: string | null;
      }>(
        `SELECT id, turn_index AS "turnIndex", speaker, problem_types AS "problemTypes",
              severity, comment, expected_behavior AS "expectedBehavior",
              context_range AS "contextRange",
              annotator,
              to_char(created_at AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD HH24:MI:SS') AS "createdAt",
              missed, review_decision AS "reviewDecision", review_reason AS "reviewReason",
              reject_type AS "rejectType",
              reviewed_by AS "reviewedBy",
              to_char(reviewed_at AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD HH24:MI:SS') AS "reviewedAt",
              unevaluable, unevaluable_reasons AS "unevaluableReasons", unevaluable_note AS "unevaluableNote",
              unconverted_stage AS "unconvertedStage", unconverted_note AS "unconvertedNote",
              EXISTS (SELECT 1 FROM ${TABLES.evalsetItems} ei
                      WHERE ei.task_item_id = l.task_item_id AND ei.turn_index = l.turn_index) AS "inEvalset",
              COALESCE((SELECT json_agg(json_build_object('id', e.id, 'name', e.name) ORDER BY e.id)
                        FROM ${TABLES.evalsetItems} ei
                        JOIN ${TABLES.evalsets} e ON e.id = ei.evalset_id
                        WHERE ei.task_item_id = l.task_item_id AND ei.turn_index = l.turn_index),
                       '[]'::json) AS "evalsets"
       FROM ${TABLES.labels} l WHERE task_item_id = $1 ORDER BY turn_index ASC`,
        [itemId]
      )
    ).map((l) => ({
      ...l,
      problemTypes: normalizeProblemTypes(l.problemTypes),
      unevaluableReasons: Array.isArray(l.unevaluableReasons)
        ? l.unevaluableReasons.filter((x): x is string => typeof x === 'string')
        : [],
    }));
    // 审查留痕：按轮次聚合每次审查记录与去重审查人（任务管理标注详情展示）
    const reviews = await query<{
      turnIndex: number;
      reviewer: string;
      decision: string;
      reason: string | null;
      rejectType: string | null;
      createdAt: string;
    }>(
      `SELECT turn_index AS "turnIndex", reviewer, decision, reason,
              reject_type AS "rejectType",
              to_char(created_at AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD HH24:MI:SS') AS "createdAt"
       FROM ${TABLES.labelReviews}
       WHERE task_item_id = $1
       ORDER BY id ASC`,
      [itemId]
    );
    const historyByTurn = new Map<number, typeof reviews>();
    const reviewersByTurn = new Map<number, string[]>();
    for (const r of reviews) {
      const arr = historyByTurn.get(r.turnIndex) ?? [];
      arr.push(r);
      historyByTurn.set(r.turnIndex, arr);
      const names = reviewersByTurn.get(r.turnIndex) ?? [];
      if (r.reviewer && !names.includes(r.reviewer)) names.push(r.reviewer);
      reviewersByTurn.set(r.turnIndex, names);
    }
    const labelsWithHistory = labels.map((l) => ({
      ...l,
      reviewHistory: historyByTurn.get(l.turnIndex) ?? [],
      reviewers: reviewersByTurn.get(l.turnIndex) ?? [],
    }));
    return NextResponse.json({ success: true, item, turns, labels: labelsWithHistory });
  } catch (err) {
    console.error('[task-item labels GET]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '查询失败' },
      { status: 500 }
    );
  }
}

// 保存/提交标注
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const client = await getClient();
  const query = async <T extends QueryResultRow = QueryResultRow>(sql:string,args:unknown[]=[]) => (await client.query<T>(sql,args)).rows;
  const queryOne = async <T extends QueryResultRow = QueryResultRow>(sql:string,args:unknown[]=[]) => (await query<T>(sql,args))[0] ?? null;
  const execute = (sql:string,args:unknown[]=[]) => client.query(sql,args);
  try {
    await client.query('BEGIN');
    const { id } = await params;
    const itemId = Number.parseInt(id, 10);
    if (Number.isNaN(itemId)) {
      return NextResponse.json({ success: false, error: '无效的任务项 ID' }, { status: 400 });
    }
    const body = (await request.json()) as SaveLabelsBody;
    const item = await queryOne<{
      id: number;
      sessionId: number;
      status: string;
      assignee: string;
      needsReview: boolean;
    }>(
      `SELECT i.id, i.session_id AS "sessionId", i.status, i.assignee,
              t.needs_review AS "needsReview"
       FROM ${TABLES.taskItems} i
       JOIN ${TABLES.tasks} t ON t.id = i.task_id
       WHERE i.id = $1 FOR UPDATE OF i`,
      [itemId]
    );
    if (!item) {
      return NextResponse.json({ success: false, error: '任务项不存在' }, { status: 404 });
    }
    if (item.status === 'approved' && body.action === 'submit') {
      return NextResponse.json(
        { success: false, error: '该任务项已验收通过，不可重复提交' },
        { status: 409 }
      );
    }
    if (item.status === 'approved' && !body.adminEdit) {
      return NextResponse.json(
        { success: false, error: '该任务项已验收通过，仅管理员可修改（需带 adminEdit 标记）' },
        { status: 409 }
      );
    }
    // 支持「无问题提交」：0 条标注也允许 submit（业务结论 = 该会话无问题），状态照常流转

    // 业务规则：标注只能打在 AI（assistant）轮次
    if (body.labels && body.labels.length > 0) {
      const turnRoles = await query<{ turnIndex: number; role: string }>(
        `SELECT turn_index AS "turnIndex", role FROM ${TABLES.turns} WHERE session_id = $1`,
        [item.sessionId]
      );
      const roleMap = new Map(turnRoles.map((t) => [t.turnIndex, t.role]));
      const bad = (body.labels ?? []).find((lb) => roleMap.get(lb.turnIndex) !== 'assistant');
      if (bad) {
        return NextResponse.json(
          { success: false, error: `第 ${bad.turnIndex} 轮不是 AI 轮次，标注只能打在 AI 轮次上` },
          { status: 400 }
        );
      }
    }

    // 全量替换该任务项的标注（简单可靠）
    const allTurns = await query<Turn>(
      `SELECT turn_index AS "turnIndex", role, text FROM ${TABLES.turns}
       WHERE session_id = $1 ORDER BY turn_index ASC`,
      [item.sessionId]
    );
    // 署名：强制使用当前会话的 LDAP 账号（服务端权威，防止伪造他人署名）
    const sessionLdap = sessionLdapFromRequest(request);
    if (!sessionLdap) {
      return NextResponse.json({ success: false, error: '未登录，请先通过 LDAP 认证' }, { status: 401 });
    }
    const annotator = sessionLdap.slice(0, 50);

    // 先取出旧标注快照（按轮次，含审查字段 + 内容字段）：
    // - 审查模式保存：审查字段按轮次原样带回，避免全量替换把漏标 / 审查结论 / 评测集标记清掉
    // - 标注模式保存：仅「内容未变」的轮次保留审查字段；内容被修改的轮次重置（需重新审查）
    const isReviewSave = body.mode === 'review';
    const oldRows = await query<{
      aiSourceSnapshotId: string | null;
      turnIndex: number;
      speaker: string;
      problemTypes: unknown;
      severity: string;
      comment: string | null;
      expectedBehavior: string | null;
      contextRange: ContextRange;
      missed: boolean;
      reviewDecision: 'approved' | 'rejected' | null;
      reviewReason: string | null;
      rejectType: 'wrong_problem_type' | 'unreasonable_reason' | null;
      reviewedBy: string | null;
      reviewedAt: Date | null;
      inEvalset: boolean;
      missedFrom: number | null;
      unevaluable: boolean;
      unevaluableReasons: unknown;
      unevaluableNote: string | null;
      unconvertedStage: string | null;
      unconvertedNote: string | null;
    }>(
      // to_jsonb(l) keeps this SELECT resilient when the optional provenance column
      // (shipped with the AI statistics migration) has not been applied yet: missing
      // column reads as NULL instead of failing the whole save with 42703.
      `SELECT to_jsonb(l)->>'ai_source_snapshot_id' AS "aiSourceSnapshotId",
              l.turn_index AS "turnIndex", l.speaker, l.problem_types AS "problemTypes", l.severity,
              l.comment, l.expected_behavior AS "expectedBehavior", l.context_range AS "contextRange",
              l.missed, l.review_decision AS "reviewDecision", l.review_reason AS "reviewReason",
              l.reject_type AS "rejectType",
              l.reviewed_by AS "reviewedBy", l.reviewed_at AS "reviewedAt",
              l.in_evalset AS "inEvalset", l.missed_from AS "missedFrom",
              l.unevaluable, l.unevaluable_reasons AS "unevaluableReasons", l.unevaluable_note AS "unevaluableNote",
              l.unconverted_stage AS "unconvertedStage", l.unconverted_note AS "unconvertedNote"
       FROM ${TABLES.labels} l WHERE l.task_item_id = $1`,
      [itemId]
    );
    const reviewCarry = new Map(
      oldRows.map((r) => [
        r.turnIndex,
        {
          // to_jsonb->> renders bigint as text; parse only clean integers so a
          // missing-column NULL (or odd payload) can never reach the UPDATE below.
          aiSourceSnapshotId:
            r.aiSourceSnapshotId != null && /^\d+$/.test(r.aiSourceSnapshotId)
              ? Number(r.aiSourceSnapshotId)
              : null,
          speaker: r.speaker,
          problemTypes: r.problemTypes,
          severity: r.severity,
          comment: r.comment,
          expectedBehavior: r.expectedBehavior,
          contextRange: r.contextRange,
          missed: r.missed,
          reviewDecision: r.reviewDecision,
          reviewReason: r.reviewReason,
          rejectType: r.rejectType,
          reviewedBy: r.reviewedBy,
          reviewedAt: r.reviewedAt,
          inEvalset: r.inEvalset,
          missedFrom: r.missedFrom,
          unevaluable: r.unevaluable,
          unevaluableReasons: Array.isArray(r.unevaluableReasons)
            ? r.unevaluableReasons.filter((x): x is string => typeof x === 'string')
            : [],
          unevaluableNote: r.unevaluableNote,
          unconvertedStage: r.unconvertedStage,
          unconvertedNote: r.unconvertedNote,
        },
      ])
    );

    await execute(`DELETE FROM ${TABLES.labels} WHERE task_item_id = $1`, [itemId]);
    // 审查留痕（label_reviews）只增不删：每条记录保存审查人「当时」填写的问题分类与理由。
    // 标注人修改/删除标注内容时，仅重置该轮审查结论（下方 carry/keepReview 逻辑，需重新审查），
    // 不再清理历史记录——否则留痕会被清空后只剩最新一轮，丢失此前审查人填写的原始内容。
    // isLabelContentChanged 仍用于 keepReview 判定；isReviewSave 仍控制审查字段回带。
    for (const lb of body.labels ?? []) {
      // 按 contextRange 构造 context
      const idx = allTurns.findIndex((t) => t.turnIndex === lb.turnIndex);
      let contextTurns = allTurns.slice(0, idx >= 0 ? idx : 0);
      if (lb.contextRange.mode === 'last_n' && lb.contextRange.n && lb.contextRange.n > 0) {
        contextTurns = contextTurns.slice(-lb.contextRange.n);
      }
      // 旧记录（两种模式都取）：审查模式整体回带；标注模式仅用于「内容未变 → 保留审查字段」判断
      const carry = reviewCarry.get(lb.turnIndex);
      // 非审查模式：该轮标注内容与上次保存完全一致时保留审查字段（修改过内容的轮次才重置）；
      // 新增轮次没有旧记录（carry 为 undefined），走默认重置分支。
      // keepReview=true 时 carry 一定非空（仅在 carry 存在且未变化/审查模式时为 true）
      const keepReview = isReviewSave || (carry != null && !isLabelContentChanged(lb, carry));
      // 「不好评测」标记：审查模式缺省时沿用旧值；标注模式缺省视为未标记。
      // 未标记时清空原因/说明，避免出现「unevaluable=false 但带原因」的不一致数据
      const unevaluable =
        lb.unevaluable !== undefined
          ? lb.unevaluable === true
          : isReviewSave
            ? (carry?.unevaluable ?? false)
            : false;
      const rawReasons =
        lb.unevaluableReasons !== undefined
          ? sanitizeUnevaluableReasons(lb.unevaluableReasons)
          : isReviewSave
            ? (carry?.unevaluableReasons ?? [])
            : [];
      const rawNote =
        lb.unevaluableNote !== undefined
          ? sanitizeUnevaluableNote(lb.unevaluableNote)
          : isReviewSave
            ? (carry?.unevaluableNote ?? null)
            : null;
      const unevaluableReasons = unevaluable ? rawReasons : [];
      const unevaluableNote = unevaluable ? rawNote : null;
      // 「未转化根本原因」：审查模式缺省时沿用旧值；标注模式缺省视为未填写
      const unconvertedStage =
        lb.unconvertedStage !== undefined
          ? sanitizeUnconvertedStage(lb.unconvertedStage)
          : isReviewSave
            ? (carry?.unconvertedStage ?? null)
            : null;
      const unconvertedNote =
        lb.unconvertedNote !== undefined
          ? sanitizeUnconvertedNote(lb.unconvertedNote)
          : isReviewSave
            ? (carry?.unconvertedNote ?? null)
            : null;
      if (keepReview) {
        await execute(
          `INSERT INTO ${TABLES.labels}
            (task_item_id, session_id, turn_index, speaker, problem_types, severity,
             comment, expected_behavior, context_range, context, annotator,
             missed, missed_from, review_decision, review_reason, reject_type, reviewed_by, reviewed_at, in_evalset,
             unevaluable, unevaluable_reasons, unevaluable_note,
             unconverted_stage, unconverted_note)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)`,
          [
            itemId,
            item.sessionId,
            lb.turnIndex,
            lb.speaker,
            JSON.stringify(lb.problemTypes),
            lb.severity,
            lb.comment ?? null,
            lb.expectedBehavior ?? null,
            JSON.stringify(lb.contextRange),
            JSON.stringify(
              contextTurns.map((t) => ({ turn: t.turnIndex, role: t.role, text: t.text }))
            ),
            annotator,
            // 审查字段按轮次原样保留（漏标 / 结论 / 评测集）
            carry?.missed ?? false,
            carry?.missedFrom ?? null,
            carry?.reviewDecision ?? null,
            carry?.reviewReason ?? null,
            carry?.rejectType ?? null,
            carry?.reviewedBy ?? null,
            carry?.reviewedAt ?? null,
            carry?.inEvalset ?? false,
            unevaluable,
            JSON.stringify(unevaluableReasons),
            unevaluableNote,
            unconvertedStage,
            unconvertedNote,
          ]
        );
      } else {
        await execute(
          `INSERT INTO ${TABLES.labels}
            (task_item_id, session_id, turn_index, speaker, problem_types, severity,
             comment, expected_behavior, context_range, context, annotator,
             unevaluable, unevaluable_reasons, unevaluable_note,
             unconverted_stage, unconverted_note)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
          [
            itemId,
            item.sessionId,
            lb.turnIndex,
            lb.speaker,
            JSON.stringify(lb.problemTypes),
            lb.severity,
            lb.comment ?? null,
            lb.expectedBehavior ?? null,
            JSON.stringify(lb.contextRange),
            JSON.stringify(
              contextTurns.map((t) => ({ turn: t.turnIndex, role: t.role, text: t.text }))
            ),
            annotator,
            unevaluable,
            JSON.stringify(unevaluableReasons),
            unevaluableNote,
            unconvertedStage,
            unconvertedNote,
          ]
        );
      }
      // Preserve exact AI provenance only for unchanged content, never infer by turn alone.
      if (carry?.aiSourceSnapshotId && !isLabelContentChanged(lb, carry)) {
        await execute(`UPDATE ${TABLES.labels} SET ai_source_snapshot_id=$3 WHERE task_item_id=$1 AND turn_index=$2`,[itemId,lb.turnIndex,carry.aiSourceSnapshotId]);
      }
    }

    if (body.action === 'submit') {
      if (item.needsReview === false) {
        // 免审任务：提交即验收通过，标注直接进入评测集（reviewed_by=auto 便于审计区分）
        await execute(
          `UPDATE ${TABLES.taskItems}
           SET status = 'approved', submitted_at = now(), reviewed_at = now(),
               reviewed_by = 'auto', reject_note = NULL
           WHERE id = $1`,
          [itemId]
        );
      } else {
        await execute(
          `UPDATE ${TABLES.taskItems} SET status = 'pending_review', submitted_at = now(), reject_note = NULL
           WHERE id = $1`,
          [itemId]
        );
      }
    } else if (body.mode !== 'review' && item.status === 'pending') {
      // 审查模式保存不改任务状态（审查在 pending_review / approved / rejected 上进行）
      await execute(`UPDATE ${TABLES.taskItems} SET status = 'in_progress' WHERE id = $1`, [itemId]);
    }
    // adminEdit（管理员改 approved 项）：不动任务状态，保持 approved 并同步到评测集

    const savedCount = body.labels?.length ?? 0;
    const finalStatus =
      body.action === 'submit' ? (item.needsReview === false ? 'approved' : 'pending_review') : null;
    await client.query('COMMIT');
    return NextResponse.json({
      success: true,
      action: body.action,
      savedLabels: savedCount,
      status: finalStatus,
      autoApproved: body.action === 'submit' && item.needsReview === false,
    });
  } catch (err) {
    console.error('[task-item labels POST]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '保存失败' },
      { status: 500 }
    );
  } finally {
    await client.query('ROLLBACK').catch(()=>{});
    client.release();
  }
}
