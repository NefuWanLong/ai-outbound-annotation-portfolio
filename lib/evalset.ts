import { query, TABLES } from '@/lib/db';
import { normalizeProblemTypes } from '@/lib/normalize';
import type { EvalsetSample, EvalsetTypeStat } from '@/lib/types';

/**
 * 评测集样本取数口径（与旧版 /api/evalset 导出一致）：
 * - 免审任务（needs_review = false）：全部标注
 * - 需审查任务：审查通过的标注 + 漏标标记（纯被拒绝的不展示）
 */
export const ELIGIBLE_CONDITION = `(t.needs_review = FALSE OR l.review_decision = 'approved' OR l.missed = TRUE)`;

export interface SampleFilters {
  taskId?: number;
  severity?: string;
  problemType?: string;
  /** 关键词：任务名 / 用户ID / 标注备注 */
  q?: string;
  /** 排除已属于该评测集的样本（用于添加数据选择器） */
  excludeEvalsetId?: number;
}

interface RawSample
  extends Omit<EvalsetSample, 'problemTypes' | 'speaker' | 'severity'> {
  speaker: string;
  severity: string;
  problemTypes: unknown;
}

function mapSampleRow(r: RawSample): EvalsetSample {
  return {
    ...r,
    speaker: r.speaker as EvalsetSample['speaker'],
    severity: (['低', '中', '高'] as const).includes(r.severity as EvalsetSample['severity'])
      ? (r.severity as EvalsetSample['severity'])
      : '中',
    problemTypes: normalizeProblemTypes(r.problemTypes),
  };
}

const SAMPLE_COLUMNS = `
  l.id, l.task_item_id AS "taskItemId", l.session_id AS "sessionId",
  l.turn_index AS "turnIndex", l.speaker,
  l.problem_types AS "problemTypes", l.severity, l.comment,
  l.expected_behavior AS "expectedBehavior", l.context_range AS "contextRange",
  l.annotator, l.created_at AS "createdAt", l.missed,
  i.task_id AS "taskId",
  t.title AS "taskTitle", s.user_id AS "sessionUserId",
  to_jsonb(s)->>'user_prompt' AS "userPrompt",
  fc.prior_turns AS "contextTurns"`;

const SAMPLE_JOINS = `
  JOIN ${TABLES.taskItems} i ON i.id = l.task_item_id
  JOIN ${TABLES.tasks} t ON t.id = i.task_id
  JOIN ${TABLES.sessions} s ON s.id = l.session_id
  LEFT JOIN LATERAL (
    SELECT count(*)::int AS prior_turns
    FROM ${TABLES.turns} t2
    WHERE t2.session_id = l.session_id AND t2.turn_index < l.turn_index
  ) fc ON TRUE`;

function applyFilters(
  conditions: string[],
  params: unknown[],
  f: SampleFilters
): void {
  if (f.taskId != null) {
    params.push(f.taskId);
    conditions.push(`i.task_id = $${params.length}`);
  }
  if (f.severity) {
    params.push(f.severity);
    conditions.push(`l.severity = $${params.length}`);
  }
  if (f.problemType) {
    params.push(`%${f.problemType}%`);
    conditions.push(`l.problem_types::text ILIKE $${params.length}`);
  }
  if (f.q) {
    params.push(`%${f.q}%`);
    conditions.push(
      `(t.title ILIKE $${params.length} OR s.user_id ILIKE $${params.length} OR l.comment ILIKE $${params.length})`
    );
  }
  if (f.excludeEvalsetId != null) {
    params.push(f.excludeEvalsetId);
    conditions.push(
      `NOT EXISTS (SELECT 1 FROM ${TABLES.evalsetItems} ei2
        WHERE ei2.evalset_id = $${params.length}
          AND ei2.task_item_id = l.task_item_id
          AND ei2.turn_index = l.turn_index)`
    );
  }
}

/** 候选池（验收通过的数据），用于「把标注数据加入评测集」选择器 */
export async function queryCandidateSamples(
  filters: SampleFilters = {},
  limit = 500
): Promise<EvalsetSample[]> {
  const conditions = [ELIGIBLE_CONDITION];
  const params: unknown[] = [];
  applyFilters(conditions, params, filters);
  const where = `WHERE ${conditions.join(' AND ')}`;
  const rows = await query<RawSample>(
    `SELECT ${SAMPLE_COLUMNS}, NULL::timestamptz AS "addedAt"
     FROM ${TABLES.labels} l
     ${SAMPLE_JOINS}
     ${where}
     ORDER BY l.id DESC
     LIMIT ${Math.max(1, Math.min(limit, 500))}`,
    params
  );
  return rows.map(mapSampleRow);
}

/** 只读复盘：独立于宽松候选池，按正式提交/最终人工审查确认逐标签判断。
 * 审查补标历史上写成 rejected；仅保留最新审查动作仍为 missed 的原始补标状态。
 * needs_review 是任务配置，不代表是否实际发生审查（免审任务也可能人工审查）。
 */
export const KNOWLEDGE_REVIEW_CONDITION = `
  COALESCE(i.reject_note, '') !~ '原始数据.*无效' AND (
    (t.needs_review = FALSE AND i.status = 'approved' AND i.submitted_at IS NOT NULL
      AND l.review_decision IS DISTINCT FROM 'rejected')
    OR (i.status IN ('approved', 'rejected')
      AND i.audit_status = 'audited' AND (
        l.review_decision = 'approved'
        OR (l.missed = TRUE AND l.review_decision = 'rejected'
          AND l.reject_type IS NULL AND l.review_reason = '漏标（审查人标记）'
          AND l.reviewed_by IS NOT NULL AND l.reviewed_at IS NOT NULL
          AND (SELECT lr.decision FROM ${TABLES.labelReviews} lr
               WHERE lr.task_item_id = l.task_item_id AND lr.turn_index = l.turn_index
               ORDER BY lr.id DESC LIMIT 1) = 'missed')
      ))
  )`;

export async function queryKnowledgeReview(taskId: number, page = 1, problemType = '') {
  // 全量有效集合先聚合再分页，不沿用候选池展示的 500 条截断。
  const rows = await query<{
    total: number; eligibleCalls: number; types: string[]; filteredTotal: number;
    samples: RawSample[];
  }>(`WITH eligible AS (
    SELECT ${SAMPLE_COLUMNS}, text_types.types AS "textTypes"
    FROM ${TABLES.labels} l ${SAMPLE_JOINS}
    CROSS JOIN LATERAL (
      SELECT COALESCE(jsonb_agg(pt), '[]'::jsonb) AS types
      FROM jsonb_array_elements_text(
        CASE WHEN jsonb_typeof(l.problem_types) = 'array' THEN l.problem_types ELSE '[]'::jsonb END
      ) pt
      WHERE btrim(pt) <> '' AND pt !~* '^TTS([｜|:： /-]|$)'
        AND NOT EXISTS (SELECT 1 FROM ${TABLES.customTags} ct
                        WHERE ct.name = pt AND upper(btrim(ct.category)) = 'TTS')
    ) text_types
    WHERE i.task_id = $1 AND ${KNOWLEDGE_REVIEW_CONDITION}
      AND jsonb_array_length(text_types.types) > 0
  ), filtered AS (
    SELECT * FROM eligible WHERE $2 = '' OR "textTypes" ? $2
  ), paged AS (
    SELECT * FROM filtered ORDER BY id DESC LIMIT 30 OFFSET $3
  ) SELECT
    (SELECT count(*)::int FROM eligible) AS total,
    (SELECT count(DISTINCT "sessionId")::int FROM eligible) AS "eligibleCalls",
    (SELECT COALESCE(jsonb_agg(pt ORDER BY pt), '[]'::jsonb)
      FROM (SELECT DISTINCT jsonb_array_elements_text("textTypes") AS pt FROM eligible) types) AS types,
    (SELECT count(*)::int FROM filtered) AS "filteredTotal",
    (SELECT COALESCE(jsonb_agg(to_jsonb(paged) ORDER BY id DESC), '[]'::jsonb) FROM paged) AS samples`,
    [taskId, problemType, (page - 1) * 30]);
  const result = rows[0];
  return { ...result, samples: result.samples.map((r) => mapSampleRow({
    ...r, problemTypes: (r as RawSample & { textTypes: unknown }).textTypes,
  })) };
}

/**
 * 某个评测集的问题类型分布统计：
 * 以评测集成员 (task_item_id, turn_index) 为口径，展开 labels.problem_types (jsonb 数组)
 * 按问题类型计数；一条标注含多个类型时各类型分别计数（总和 ≥ 样本数）。
 * 联查 custom_tags 附带规则层级（归类/二级分类），前端按归类分组展示。
 */
export async function queryEvalsetTypeStats(evalsetId: number): Promise<EvalsetTypeStat[]> {
  const rows = await query<{
    problemType: string;
    count: number;
    low: number;
    mid: number;
    high: number;
    category: string;
    subCategory: string;
  }>(
    `SELECT pt AS "problemType",
            count(*)::int AS count,
            count(*) FILTER (WHERE l.severity = '低')::int AS low,
            count(*) FILTER (WHERE l.severity = '中')::int AS mid,
            count(*) FILTER (WHERE l.severity = '高')::int AS high,
            COALESCE(ct.category, '') AS category,
            COALESCE(ct.sub_category, '') AS "subCategory"
     FROM ${TABLES.evalsetItems} ei
     JOIN ${TABLES.labels} l
       ON l.task_item_id = ei.task_item_id AND l.turn_index = ei.turn_index
     CROSS JOIN LATERAL jsonb_array_elements_text(l.problem_types) AS pt
     LEFT JOIN ${TABLES.customTags} ct ON ct.name = pt
     WHERE ei.evalset_id = $1
     GROUP BY pt, ct.category, ct.sub_category
     ORDER BY count DESC, pt ASC`,
    [evalsetId]
  );
  return rows.map((r) => ({ ...r, count: Number(r.count) || 0 }));
}

/** 某个评测集内的样本列表（成员关系为 (task_item_id, turn_index)） */
export async function queryEvalsetSamples(
  evalsetId: number,
  filters: SampleFilters = {},
  limit = 500
): Promise<EvalsetSample[]> {
  const conditions = [`ei.evalset_id = $1`];
  const params: unknown[] = [evalsetId];
  applyFilters(conditions, params, filters);
  const where = `WHERE ${conditions.join(' AND ')}`;
  const rows = await query<RawSample>(
    `SELECT ${SAMPLE_COLUMNS}, ei.added_at AS "addedAt"
     FROM ${TABLES.evalsetItems} ei
     JOIN ${TABLES.labels} l
       ON l.task_item_id = ei.task_item_id AND l.turn_index = ei.turn_index
     ${SAMPLE_JOINS}
     ${where}
     ORDER BY ei.added_at DESC, l.id DESC
     LIMIT ${Math.max(1, Math.min(limit, 500))}`,
    params
  );
  return rows.map(mapSampleRow);
}
