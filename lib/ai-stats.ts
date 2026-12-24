import { query, queryOne, TABLES } from '@/lib/db';

// AI 预标注准确率统计（全局总量口径，不区分批次）
// ================
// 链路：AI 预标注（ai_labels.suggested）→ 人工审核采纳（accepted）/ 拒绝（dismissed）
//       → 采纳结果进入人工标注 → 质检审查（label_reviews / labels.review_decision）
// 核心指标（分母口径详见各注释）：
// 1. 采纳   = accepted 总数
// 2. 未采纳 = dismissed 总数
// 3. 修改   = 采纳且同轮人工标注内容有差异（问题类型/严重度/标注原因任一不同）
// 4. 漏标   = AI 参与的任务项中，人工标了而 AI 没建议的轮次

export interface AiStatsOverview {
  // AI 建议总量与审核进度
  totalSuggestions: number;
  suggested: number;
  accepted: number;
  dismissed: number;
  // 口径 1：人工采纳率
  acceptRate: number | null; // 0~1，未有任何终审时 null
  // 修改：采纳且同轮人工内容有差异（采纳后人工调整）
  modified: number;
  // 口径 2：审查达标率（采纳的建议中，人工质检通过占比）
  acceptedReviewed: number; // 采纳且该轮有审查结论（approved）
  acceptedRejected: number; // 采纳且该轮被审查驳回（rejected）
  reviewPassRate: number | null; // 0~1，分母为 0 时 null
  // 口径 3：AI 漏标（AI 参与任务项中人工补标的轮次）
  aiInvolvedItems: number; // 有 AI 产出的任务项数
  missedTurns: number; // AI 参与 + 人工标了 AI 没标的轮次数
  humanOnlyTurns: number; // 其中非漏标审查的（普通人工补充），仅作参考
  missedByReview: number; // 其中审查人判定漏标（decision=missed）的
  // 覆盖面
  itemsWithAi: number;
  itemsTotal: number;
}

export interface AiStatsByRule {
  rule: string;
  suggested: number;
  accepted: number;
  dismissed: number;
  // 按规则展开 problem_types 计数（一条建议含多类型会分别计入）
  acceptRate: number | null;
}

export interface AiStatsByModel {
  modelId: string;
  total: number;
  accepted: number;
  dismissed: number;
  suggested: number;
  acceptRate: number | null;
}

// ---------- 查询 ----------

/** 总览：AI 建议 × 人工审核 × 质检审查 关联聚合（全局总量，不区分批次） */
export async function queryAiStatsOverview(): Promise<AiStatsOverview> {
  const ai = TABLES.aiLabels;
  const labels = TABLES.labels;
  const items = TABLES.taskItems;

  // 1) AI 建议状态分布（终审 = accepted + dismissed）
  const dist = await queryOne<{ total: string; suggested: string; accepted: string; dismissed: string }>(
    `SELECT count(*)::text AS total,
            count(*) FILTER (WHERE status = 'suggested')::text AS suggested,
            count(*) FILTER (WHERE status = 'accepted')::text AS accepted,
            count(*) FILTER (WHERE status = 'dismissed')::text AS dismissed
     FROM ${ai}`
  );
  const totalSuggestions = Number(dist?.total ?? 0);
  const suggested = Number(dist?.suggested ?? 0);
  const accepted = Number(dist?.accepted ?? 0);
  const dismissed = Number(dist?.dismissed ?? 0);
  const decided = accepted + dismissed;

  // 2) 采纳的建议 × 该轮人工标注内容对比 → 修改数；× 最新质检审查结论 → 通过/驳回
  //    采纳后建议写入 labels（同 turn_index），故按 (task_item_id, turn_index) 关联
  //    「修改」判定与 lib/prompt-optimizer.ts collectFeedback 一致：
  //    问题类型集合（无序）或严重度或标注原因（trim 后）任一不同即算修改
  const acceptJoin = await queryOne<{ modified: string; approved: string; rejected: string }>(
    `WITH latest_review AS (
       SELECT DISTINCT ON (r.task_item_id, r.turn_index)
              r.task_item_id, r.turn_index, r.decision
       FROM ${TABLES.labelReviews} r
       ORDER BY r.task_item_id, r.turn_index, r.id DESC
     ),
     accepted_human AS (
       SELECT a.task_item_id, a.turn_index,
              a.problem_types AS ai_types, a.severity AS ai_severity,
              COALESCE(a.comment, '') AS ai_comment,
              -- labels.problem_types 是 JSONB、ai_labels 是 text[]：统一归一为排序 text[] 再比较
              (SELECT array_agg(t ORDER BY t) FROM jsonb_array_elements_text(l.problem_types) AS t) AS h_types,
              l.severity AS h_severity,
              COALESCE(l.comment, '') AS h_comment,
              lr.decision AS review_decision
       FROM ${ai} a
       LEFT JOIN ${labels} l ON l.task_item_id = a.task_item_id AND l.turn_index = a.turn_index
       LEFT JOIN latest_review lr ON lr.task_item_id = a.task_item_id AND lr.turn_index = a.turn_index
       WHERE a.status = 'accepted'
     )
     SELECT
       count(*) FILTER (WHERE h_types IS NOT NULL AND NOT (
         ai_types <@ h_types AND h_types <@ ai_types
         AND h_severity = ai_severity AND btrim(h_comment) = btrim(ai_comment)
       ))::text AS modified,
       count(*) FILTER (WHERE review_decision = 'approved')::text AS approved,
       count(*) FILTER (WHERE review_decision = 'rejected')::text AS rejected
     FROM accepted_human`
  );
  const modified = Number(acceptJoin?.modified ?? 0);
  const acceptedReviewed = Number(acceptJoin?.approved ?? 0);
  const acceptedRejected = Number(acceptJoin?.rejected ?? 0);

  // 3) AI 漏标：AI 参与的任务项中，人工标了而 AI 没建议的轮次
  //    （missed 审查 = 审查人认定漏标；其余为普通人工补充，仅作参考）
  const miss = await queryOne<{ items: string; missed: string; humanOnly: string; missedByReview: string }>(
    `WITH ai_involved AS (
       SELECT DISTINCT task_item_id FROM ${ai}
     ),
     ai_turns AS (
       SELECT DISTINCT task_item_id, turn_index FROM ${ai}
     ),
     human_extra AS (
       SELECT l.task_item_id, l.turn_index,
              bool_or(COALESCE(l.missed, FALSE)) AS is_missed
       FROM ${labels} l
       JOIN ai_involved i ON i.task_item_id = l.task_item_id
       WHERE NOT EXISTS (
         SELECT 1 FROM ai_turns at
         WHERE at.task_item_id = l.task_item_id AND at.turn_index = l.turn_index
       )
       GROUP BY l.task_item_id, l.turn_index
     )
     SELECT
       (SELECT count(*) FROM ai_involved)::text AS items,
       (SELECT count(*) FROM human_extra)::text AS missed,
       (SELECT count(*) FROM human_extra WHERE NOT is_missed)::text AS "humanOnly",
       (SELECT count(*) FROM human_extra WHERE is_missed)::text AS "missedByReview"`
  );
  const aiInvolvedItems = Number(miss?.items ?? 0);
  const missedTurns = Number(miss?.missed ?? 0);
  const humanOnlyTurns = Number(miss?.humanOnly ?? 0);
  const missedByReview = Number(miss?.missedByReview ?? 0);

  // 4) 覆盖面：有 AI 产出的任务项 / 任务项总数
  const cover = await queryOne<{ withAi: string; total: string }>(
    `SELECT (SELECT count(DISTINCT task_item_id) FROM ${ai})::text AS "withAi",
            (SELECT count(*) FROM ${items})::text AS total`
  );

  const reviewedDen = acceptedReviewed + acceptedRejected;
  return {
    totalSuggestions,
    suggested,
    accepted,
    dismissed,
    acceptRate: decided > 0 ? accepted / decided : null,
    modified,
    acceptedReviewed,
    acceptedRejected,
    reviewPassRate: reviewedDen > 0 ? acceptedReviewed / reviewedDen : null,
    aiInvolvedItems,
    missedTurns,
    humanOnlyTurns,
    missedByReview,
    itemsWithAi: Number(cover?.withAi ?? 0),
    itemsTotal: Number(cover?.total ?? 0),
  };
}

/** 按规则统计：problem_types 展开（一条建议可含多规则，各类型分别计数） */
export async function queryAiStatsByRule(): Promise<AiStatsByRule[]> {
  const rows = await query<{
    rule: string;
    suggested: string;
    accepted: string;
    dismissed: string;
  }>(
    `SELECT pt AS rule,
            count(*)::text AS suggested,
            count(*) FILTER (WHERE a.status = 'accepted')::text AS accepted,
            count(*) FILTER (WHERE a.status = 'dismissed')::text AS dismissed
     FROM ${TABLES.aiLabels} a
     CROSS JOIN LATERAL unnest(a.problem_types) AS pt
     GROUP BY pt
     ORDER BY count(*) DESC, pt ASC`
  );
  return rows.map((r) => {
    const s = Number(r.suggested);
    const acc = Number(r.accepted);
    const dis = Number(r.dismissed);
    const decided = acc + dis;
    return {
      rule: r.rule,
      suggested: s,
      accepted: acc,
      dismissed: dis,
      acceptRate: decided > 0 ? acc / decided : null,
    };
  });
}

/** 按模型统计：对比不同 model_id 的采纳情况 */
export async function queryAiStatsByModel(): Promise<AiStatsByModel[]> {
  const rows = await query<{
    modelId: string | null;
    total: string;
    accepted: string;
    dismissed: string;
    suggested: string;
  }>(
    `SELECT COALESCE(model_id, 'unknown') AS "modelId",
            count(*)::text AS total,
            count(*) FILTER (WHERE status = 'accepted')::text AS accepted,
            count(*) FILTER (WHERE status = 'dismissed')::text AS dismissed,
            count(*) FILTER (WHERE status = 'suggested')::text AS suggested
     FROM ${TABLES.aiLabels}
     GROUP BY COALESCE(model_id, 'unknown')
     ORDER BY count(*) DESC`
  );
  return rows.map((r) => {
    const acc = Number(r.accepted);
    const dis = Number(r.dismissed);
    const decided = acc + dis;
    return {
      modelId: r.modelId ?? 'unknown',
      total: Number(r.total),
      accepted: acc,
      dismissed: dis,
      suggested: Number(r.suggested),
      acceptRate: decided > 0 ? acc / decided : null,
    };
  });
}

/** 一次拉全（overview + byRule + byModel），全局总量口径 */
export async function queryAiStats() {
  const [overview, byRule, byModel] = await Promise.all([
    queryAiStatsOverview(),
    queryAiStatsByRule(),
    queryAiStatsByModel(),
  ]);
  return { overview, byRule, byModel };
}
