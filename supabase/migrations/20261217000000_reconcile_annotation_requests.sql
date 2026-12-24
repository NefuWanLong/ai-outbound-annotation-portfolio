-- Reconciliation migration: add the only structure still missing from the
-- production main catalog as of 2026-12-14 (full audit in
-- .planning/database-migration-audit/production-catalog-before.json).
-- Adds the knowledge annotation-request audit table and its index. Everything
-- is additive and idempotent; no existing table, row, or trigger is touched.
-- Structure is identical to 20261215000100_knowledge_preannotation_requests.sql.
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_knowledge_annotation_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_id uuid NOT NULL,
 run_id bigint,
 task_item_id bigint NOT NULL,
 session_id bigint NOT NULL,
 rule_name text NOT NULL,
 model_id text NOT NULL,
 state text NOT NULL CHECK(state IN ('preparing','prepared','sent','completed','failed')),
 failure_stage text,
 references_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb,
 empty_reason text,
 module_snapshot text NOT NULL DEFAULT '',
 request_hash text,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS vbe44tzkgsjg_knowledge_annotation_item_idx
 ON vbe44tzkgsjg_knowledge_annotation_requests(task_item_id,created_at DESC);
