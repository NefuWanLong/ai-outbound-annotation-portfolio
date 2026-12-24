import { NextResponse } from 'next/server';
import { query, queryOne, getClient, TABLES } from '@/lib/db';
import type { QueryResultRow } from 'pg';
import { sessionLdapFromRequest } from '@/lib/auth';
import { normalizeProblemTypes } from '@/lib/normalize';
import type { Turn } from '@/lib/types';

export const runtime = 'nodejs';

/**
 * 标注审查 API（审查模式，替代原验收台）
 *
 * POST /api/task-items/[id]/label-review
 * body:
 *   decisions: { labelId, decision: 'approved' | 'rejected', reason?: string }[]
 *   missed: { turnIndex, speaker, problemTypes, severity, comment?, contextRange }[]  // 漏标标记
 *   finish: boolean  // true = 完成审查（置任务项 audit_status=audited）
 *
 * 语义：
 * - approved / rejected 结论写入标注（in_evalset 旧标记不再使用，评测集归属改为显式成员关系）
 * - rejected 必须附理由（供标注人查看）
 * - missed 标记写入 labels 表（missed=true），同样参与通过/拒绝流程，默认未决策
 */

interface DecisionBody {
  labelId: number;
  decision: 'approved' | 'rejected';
  reason?: string;
  /** 拒绝分类：问题分类不通过 / 标注原因不合理（拒绝时必填） */
  rejectType?: 'wrong_problem_type' | 'unreasonable_reason';
}

interface MissedBody {
  turnIndex: number;
  speaker?: 'assistant' | 'user';
  problemTypes: string[];
  severity?: '低' | '中' | '高';
  comment?: string;
  expectedBehavior?: string;
  contextRange?: { mode: 'full' } | { mode: 'last_n'; n: number };
}

/**
 * 写入口运行时校验：problemTypes 归一化为非空数组，非法输入返回 null（由调用方报 400）。
 * 兼容误传字符串（如 "a, b"）或数组混入非字符串项。
 */
function parseProblemTypesInput(input: unknown): string[] | null {
  if (typeof input === 'string') {
    const arr = input
      .split(/[,、;；\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    return arr.length > 0 ? arr : null;
  }
  if (Array.isArray(input)) {
    const arr = input.filter((t): t is string => typeof t === 'string' && t.trim() !== '');
    return arr.length > 0 ? arr : null;
  }
  return null;
}

interface ReviewRequestBody {
  decisions?: DecisionBody[];
  missed?: MissedBody[];
  finish?: boolean;
}

// GET：拉取任务项的全部标注（含审查状态）+ 已有漏标，供审查页展示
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
      status: string;
      auditStatus: string;
      auditedBy: string | null;
      auditedAt: string | null;
      taskTitle: string;
      assignee: string;
      sessionUserId: string;
    }>(
      `SELECT i.id, i.status, i.audit_status AS "auditStatus", i.audited_by AS "auditedBy",
              i.audited_at AS "auditedAt", t.title AS "taskTitle", i.assignee,
              s.user_id AS "sessionUserId"
       FROM ${TABLES.taskItems} i
       JOIN ${TABLES.tasks} t ON t.id = i.task_id
       JOIN ${TABLES.sessions} s ON s.id = i.session_id
       WHERE i.id = $1`,
      [itemId]
    );
    if (!item) {
      return NextResponse.json({ success: false, error: '任务项不存在' }, { status: 404 });
    }
    const labels = (
      await query<{
        id: number;
        turnIndex: number;
        speaker: string;
        problemTypes: unknown;
        severity: string;
        comment: string | null;
        expectedBehavior: string | null;
        annotator: string;
        missed: boolean;
        missedFrom: number | null;
        reviewDecision: 'approved' | 'rejected' | null;
        reviewReason: string | null;
        rejectType: 'wrong_problem_type' | 'unreasonable_reason' | null;
        reviewedBy: string | null;
        inEvalset: boolean;
      }>(
        `SELECT id, turn_index AS "turnIndex", speaker, problem_types AS "problemTypes",
              severity, comment, expected_behavior AS "expectedBehavior", annotator,
              missed, missed_from AS "missedFrom",
              review_decision AS "reviewDecision", review_reason AS "reviewReason",
              reject_type AS "rejectType",
              reviewed_by AS "reviewedBy",
              EXISTS (SELECT 1 FROM ${TABLES.evalsetItems} ei
                      WHERE ei.task_item_id = l.task_item_id AND ei.turn_index = l.turn_index) AS "inEvalset"
       FROM ${TABLES.labels} l WHERE task_item_id = $1 ORDER BY turn_index ASC, id ASC`,
        [itemId]
      )
    ).map((l) => ({ ...l, problemTypes: normalizeProblemTypes(l.problemTypes) }));
    // 审查留痕：按轮次聚合每次审查记录与去重审查人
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
    return NextResponse.json({ success: true, item, labels: labelsWithHistory });
  } catch (err) {
    console.error('[label-review GET]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '查询失败' },
      { status: 500 }
    );
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const client = await getClient();
  const query = async <T extends QueryResultRow = QueryResultRow>(sql: string, args: unknown[] = []): Promise<T[]> => (await client.query<T>(sql,args)).rows;
  const queryOne = async <T extends QueryResultRow = QueryResultRow>(sql: string, args: unknown[] = []): Promise<T|null> => (await query<T>(sql,args))[0] ?? null;
  const execute = (sql:string,args:unknown[]=[]) => client.query(sql,args);
  try {
    await client.query('BEGIN');
    const ldap = sessionLdapFromRequest(request);
    const member = ldap ? await queryOne<{role:string}>(`SELECT role FROM ${TABLES.members} WHERE name=$1`,[ldap]) : null;
    if(member?.role !== 'admin') return NextResponse.json({error:'仅管理员可审查或修改已审结果'},{status:403});
    const { id } = await params;
    const itemId = Number.parseInt(id, 10);
    if (Number.isNaN(itemId)) {
      return NextResponse.json({ success: false, error: '无效的任务项 ID' }, { status: 400 });
    }
    const body = (await request.json()) as ReviewRequestBody;
    const item = await queryOne<{ id: number; status: string; sessionId: number }>(
      `SELECT id, status, session_id AS "sessionId" FROM ${TABLES.taskItems} WHERE id = $1 FOR UPDATE`,
      [itemId]
    );
    if (!item) {
      return NextResponse.json({ success: false, error: '任务项不存在' }, { status: 404 });
    }
    // 审查对象：已提交的任务项（待审查/已通过/已拒绝均可再次审查）
    if (!['pending_review', 'approved', 'rejected'].includes(item.status)) {
      return NextResponse.json(
        { success: false, error: '该任务项尚未提交标注，无法审查' },
        { status: 409 }
      );
    }
    const reviewer = sessionLdapFromRequest(request)?.slice(0, 50) ?? '管理员';

    // 1) 逐条决策
    for (const d of body.decisions ?? []) {
      const reason = (d.reason ?? '').trim() || null;
      if (d.decision === 'rejected') {
        if (!reason) {
          return NextResponse.json(
            { success: false, error: `标注 #${d.labelId} 拒绝必须填写理由` },
            { status: 400 }
          );
        }
        if (d.rejectType !== 'wrong_problem_type' && d.rejectType !== 'unreasonable_reason') {
          return NextResponse.json(
            { success: false, error: `标注 #${d.labelId} 拒绝必须选择拒绝分类（问题分类不通过 / 标注原因不合理）` },
            { status: 400 }
          );
        }
      }
      // 校验标注归属
      const lb = await queryOne<{ id: number; taskItemId: number; turnIndex: number }>(
        `SELECT id, task_item_id AS "taskItemId", turn_index AS "turnIndex" FROM ${TABLES.labels} WHERE id = $1`,
        [d.labelId]
      );
      if (!lb || lb.taskItemId !== itemId) {
        return NextResponse.json(
          { success: false, error: `标注 #${d.labelId} 不属于该任务项` },
          { status: 400 }
        );
      }
      const rejectType = d.decision === 'rejected' ? d.rejectType! : null;
      // 「标注原因不合理」：审查人重新填写标注原因，直接覆盖 comment
      if (rejectType === 'unreasonable_reason') {
        await execute(
          `UPDATE ${TABLES.labels}
           SET review_decision = 'rejected',
               review_reason = $2,
               reject_type = 'unreasonable_reason',
               comment = $2,
               reviewed_by = $3,
               reviewed_at = now()
           WHERE id = $1`,
          [d.labelId, reason, reviewer]
        );
      } else {
        await execute(
          `UPDATE ${TABLES.labels}
           SET review_decision = $2,
               review_reason = $3,
               reject_type = $4,
               reviewed_by = $5,
               reviewed_at = now()
           WHERE id = $1`,
          [d.labelId, d.decision, reason, rejectType, reviewer]
        );
      }
      // 审查留痕：每次审查决策追加一条历史，支持多人审查标识
      await execute(
        `INSERT INTO ${TABLES.labelReviews}
          (task_item_id, turn_index, reviewer, decision, reason, reject_type, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, now())`,
        [itemId, lb.turnIndex, reviewer, d.decision, reason, rejectType]
      );
    }

    // 2) 新增漏标标记（写入 labels 表，missed=true；同轮已存在则跳过）
    if (body.missed && body.missed.length > 0) {
      const allTurns = await query<Turn>(
        `SELECT turn_index AS "turnIndex", role, text FROM ${TABLES.turns}
         WHERE session_id = $1 ORDER BY turn_index ASC`,
        [item.sessionId]
      );
      for (const m of body.missed) {
        // 运行时校验：problemTypes 必须归一化为非空数组（挡住误传字符串等非法请求体）
        const types = parseProblemTypesInput(m.problemTypes);
        if (!types) {
          return NextResponse.json(
            { success: false, error: `漏标轮次 ${m.turnIndex} 的问题类型无效（需非空数组或分隔字符串）` },
            { status: 400 }
          );
        }
        // 同轮已有标注（含漏标）则不重复插入
        const dup = await queryOne<{ id: number }>(
          `SELECT id FROM ${TABLES.labels} WHERE task_item_id = $1 AND turn_index = $2`,
          [itemId, m.turnIndex]
        );
        if (dup) continue;
        // 校验轮次存在
        const idx = allTurns.findIndex((t) => t.turnIndex === m.turnIndex);
        if (idx < 0) continue;
        // 按 contextRange 构造上下文（与标注保存逻辑一致）
        let contextTurns = allTurns.slice(0, idx);
        const cr = m.contextRange;
        if (cr && cr.mode === 'last_n' && cr.n && cr.n > 0) {
          contextTurns = contextTurns.slice(-cr.n);
        }
        await execute(
          `INSERT INTO ${TABLES.labels}
            (task_item_id, session_id, turn_index, speaker, problem_types, severity,
             comment, expected_behavior, context_range, context, annotator,
             missed, review_decision, review_reason, reviewed_by, reviewed_at, in_evalset)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,
                   TRUE, 'rejected', $12, $13, now(), FALSE)`,
          [
            itemId,
            item.sessionId,
            m.turnIndex,
            m.speaker ?? 'assistant',
            JSON.stringify(types),
            m.severity ?? '中',
            m.comment ?? null,
            m.expectedBehavior ?? null,
            JSON.stringify(cr ?? { mode: 'full' }),
            JSON.stringify(
              contextTurns.map((t) => ({ turn: t.turnIndex, role: t.role, text: t.text }))
            ),
            reviewer,
            `漏标（审查人标记）`,
            reviewer,
          ]
        );
        // 审查留痕：漏标补标也是一次审查动作
        await execute(
          `INSERT INTO ${TABLES.labelReviews}
            (task_item_id, turn_index, reviewer, decision, reason, created_at)
           VALUES ($1, $2, $3, 'missed', $4, now())`,
          [itemId, m.turnIndex, reviewer, `漏标（审查人标记）`]
        );
      }
    }

    // 3) 完成审查：置任务项 audit_status = audited
    if (body.finish) {
      // 完成前检查：是否还有未决策的标注
      const undecided = await queryOne<{ cnt: string }>(
        `SELECT count(*) AS cnt FROM ${TABLES.labels}
         WHERE task_item_id = $1 AND review_decision IS NULL`,
        [itemId]
      );
      if (Number(undecided?.cnt ?? 0) > 0) {
        return NextResponse.json(
          { success: false, error: `还有 ${undecided?.cnt} 条标注未决策（通过或拒绝），不能完成审查` },
          { status: 400 }
        );
      }
      // 有任一拒绝或漏标 → 打回重标（rejected）；全部通过且无漏标 → 通过（approved）
      const stats = await queryOne<{ rejected: string; missed: string }>(
        `SELECT count(*) FILTER (WHERE review_decision = 'rejected' AND NOT missed) AS rejected,
                count(*) FILTER (WHERE missed) AS missed
         FROM ${TABLES.labels} WHERE task_item_id = $1`,
        [itemId]
      );
      const rejectedCnt = Number(stats?.rejected ?? 0);
      const missedCnt = Number(stats?.missed ?? 0);
      const newStatus = rejectedCnt > 0 || missedCnt > 0 ? 'rejected' : 'approved';

      await execute(
        `UPDATE ${TABLES.taskItems}
         SET audit_status = 'audited', audited_by = $2, audited_at = now(),
             status = $3, reviewed_at = now(), reviewed_by = $2
         WHERE id = $1`,
        [itemId, reviewer, newStatus]
      );
      await client.query('COMMIT');
      return NextResponse.json({
        success: true,
        finished: true,
        itemStatus: newStatus,
        // 打回时附提示
        reworkRequired: newStatus === 'rejected',
      });
    }

    await client.query('COMMIT');
    return NextResponse.json({ success: true, finished: false });
  } catch (err) {
    console.error('[label-review POST]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '审查操作失败' },
      { status: 500 }
    );
  } finally {
    // Validation early returns must not commit partial decisions or queue entries.
    await client.query('ROLLBACK').catch(() => {});
    client.release();
  }
}
