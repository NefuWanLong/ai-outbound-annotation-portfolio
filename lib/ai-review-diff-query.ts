import { queryOne, TABLES } from '@/lib/db';
import { KNOWLEDGE_REVIEW_CONDITION } from '@/lib/evalset';
import { alignReviewDiff, summarizeDiff, type DiffLabel, type Coverage } from './ai-review-diff';

export async function readReviewDiff(taskId: number) {
  // One database statement gives a consistent, untruncated read snapshot. No model or writes.
  const result = await queryOne<{ai: DiffLabel[]; human: DiffLabel[]; coverage: Coverage[]}>(`
    WITH items AS (SELECT * FROM ${TABLES.taskItems} WHERE task_id=$1),
    suggestions AS (
      SELECT 's:'||s.id AS id, s.task_item_id AS "taskItemId", i.session_id AS "sessionId",
        s.turn_index AS "turnIndex", s.problem_types AS "problemTypes", s.severity,s.comment,s.status,
        s.run_id::text AS "runId", s.review_decision AS "reviewDecision",s.reviewed_by,s.reviewed_at
      FROM vbe44tzkgsjg_ai_suggestion_snapshots s JOIN items i ON i.id=s.task_item_id
      UNION ALL
      SELECT 'a:'||a.id,a.task_item_id,a.session_id,a.turn_index,to_jsonb(a.problem_types),a.severity,a.comment,a.status,
        NULL::text,NULL::text,a.reviewed_by,a.reviewed_at
      FROM ${TABLES.aiLabels} a JOIN items i ON i.id=a.task_item_id AND i.session_id=a.session_id
      WHERE a.snapshot_id IS NULL
    ), humans AS (
      SELECT 'h:'||l.id AS id,l.task_item_id AS "taskItemId",l.session_id AS "sessionId",
        l.turn_index AS "turnIndex",l.problem_types AS "problemTypes",l.severity,l.comment,
        's:'||l.ai_source_snapshot_id AS "sourceId", (${KNOWLEDGE_REVIEW_CONDITION}) AS valid,
        l.review_decision AS "reviewDecision",i.status,i.audit_status,l.missed,l.review_reason,
        COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) FROM ${TABLES.labelReviews} r
          WHERE r.task_item_id=l.task_item_id AND r.turn_index=l.turn_index),'[]'::jsonb) AS reviews
      FROM ${TABLES.labels} l JOIN items i ON i.id=l.task_item_id AND i.session_id=l.session_id
      JOIN ${TABLES.tasks} t ON t.id=i.task_id
    ) SELECT
      COALESCE((SELECT jsonb_agg(to_jsonb(suggestions)) FROM suggestions),'[]'::jsonb) AS ai,
      COALESCE((SELECT jsonb_agg(to_jsonb(humans)) FROM humans),'[]'::jsonb) AS human,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('taskItemId',c.task_item_id,'runId',c.id::text,'state',c.state))
        FROM vbe44tzkgsjg_ai_batch_cases c JOIN items i ON i.id=c.task_item_id),'[]'::jsonb) AS coverage`, [taskId]);
  const data = result ?? {ai:[],human:[],coverage:[]};
  const rows = alignReviewDiff(data.ai,data.human,data.coverage);
  return {rows, counts:summarizeDiff(rows), aiSuggestions:data.ai.length,
    handling: Object.fromEntries(['accepted','dismissed','suggested','protected'].map(s=>[s,data.ai.filter(a=>a.status===s).length])),
    coverage:data.coverage, types:[...new Set(rows.flatMap(r=>[...r.ai?.problemTypes ?? [],...r.human?.problemTypes ?? []]))].sort()};
}
