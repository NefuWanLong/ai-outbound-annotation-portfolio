-- Rebuild the knowledge library as a pure manual case library.
-- The automatic prompt-optimization loop (SOP) is removed entirely: queue worker,
-- review triggers, weekly checkpoints/snapshots, model configs and proposals.
-- Old knowledge data is deleted without backup by explicit product decision.
-- Historical migration files are kept unchanged; this file converges every
-- database shape (including pre-migration direct-SQL prototypes) to one state.

-- 1. Drop every trigger on surviving business tables that feeds the old loop.
DROP TRIGGER IF EXISTS vbe44tzkgsjg_knowledge_review ON public.vbe44tzkgsjg_task_items;
DROP TRIGGER IF EXISTS vbe44tzkgsjg_knowledge_item_review ON public.vbe44tzkgsjg_task_items;
DROP TRIGGER IF EXISTS vbe44tzkgsjg_knowledge_source ON public.vbe44tzkgsjg_labels;
DROP TRIGGER IF EXISTS vbe44tzkgsjg_knowledge_label_edit ON public.vbe44tzkgsjg_labels;
DROP TRIGGER IF EXISTS vbe44tzkgsjg_checkpoint_prompts ON public.vbe44tzkgsjg_custom_tags;
DROP TRIGGER IF EXISTS vbe44tzkgsjg_knowledge_prompt_snapshot ON public.vbe44tzkgsjg_custom_tags;

-- Safety net for prototypes created by direct SQL on individual databases:
-- drop any remaining trigger whose function body references a dropped object.
DO $$
DECLARE r record;
BEGIN
 FOR r IN
  SELECT t.oid AS tgoid, n.nspname AS schema_name, c.relname AS table_name, t.tgname
  FROM pg_trigger t
  JOIN pg_class c ON c.oid = t.tgrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_proc p ON p.oid = t.tgfoid
  WHERE NOT t.tgisinternal
   AND n.nspname = current_schema()
   AND c.relname NOT LIKE 'vbe44tzkgsjg\_knowledge%' AND c.relname NOT LIKE 'vbe44tzkgsjg\_prompt\_opt%'
   AND (p.prosrc ~ 'vbe44tzkgsjg_knowledge' OR p.prosrc ~ 'vbe44tzkgsjg_prompt_optimizations'
        OR p.proname ~ '^vbe44tzkgsjg_(knowledge|enqueue_knowledge|capture_knowledge_snapshot)')
 LOOP
  EXECUTE format('DROP TRIGGER %I ON %I.%I', r.tgname, r.schema_name, r.table_name);
  RAISE NOTICE 'dropped legacy trigger %.% -> %', r.schema_name, r.table_name, r.tgname;
 END LOOP;
END $$;

-- 2. Drop the old knowledge/optimizer tables (their triggers and indexes go with them).
-- Referencing tables first: jobs -> knowledge, sources -> cases; then the rest.
DROP TABLE IF EXISTS public.vbe44tzkgsjg_knowledge_jobs;
DROP TABLE IF EXISTS public.vbe44tzkgsjg_knowledge_sources;
DROP TABLE IF EXISTS public.vbe44tzkgsjg_knowledge_conflicts;
DROP TABLE IF EXISTS public.vbe44tzkgsjg_knowledge_logs;
DROP TABLE IF EXISTS public.vbe44tzkgsjg_knowledge_state;
DROP TABLE IF EXISTS public.vbe44tzkgsjg_knowledge_checkpoints;
DROP TABLE IF EXISTS public.vbe44tzkgsjg_knowledge_snapshots;
DROP TABLE IF EXISTS public.vbe44tzkgsjg_knowledge_edits;
DROP TABLE IF EXISTS public.vbe44tzkgsjg_prompt_optimizations;
DROP TABLE IF EXISTS public.vbe44tzkgsjg_knowledge_cases;
DROP TABLE IF EXISTS public.vbe44tzkgsjg_knowledge_control;
DROP TABLE IF EXISTS public.vbe44tzkgsjg_knowledge;

-- 3. Drop the old loop's functions, including pre-migration prototype names.
DROP FUNCTION IF EXISTS public.vbe44tzkgsjg_queue_knowledge();
DROP FUNCTION IF EXISTS public.vbe44tzkgsjg_knowledge_checkpoint();
DROP FUNCTION IF EXISTS public.vbe44tzkgsjg_knowledge_snapshot_compatibility();
DROP FUNCTION IF EXISTS public.vbe44tzkgsjg_project_knowledge_positive();
DROP FUNCTION IF EXISTS public.vbe44tzkgsjg_capture_knowledge_snapshot();
DROP FUNCTION IF EXISTS public.vbe44tzkgsjg_knowledge_review_trigger();
DROP FUNCTION IF EXISTS public.vbe44tzkgsjg_enqueue_knowledge(p_item bigint);
DROP FUNCTION IF EXISTS public.vbe44tzkgsjg_enqueue_knowledge(bigint);

-- 4. Remove old settings keys (three model configs, repair channel, optimizer config).
DELETE FROM public.vbe44tzkgsjg_settings
 WHERE key LIKE 'knowledge\_model\_%' ESCAPE '\'
    OR key = 'knowledge_migrate_last_run'
    OR key = 'prompt_optimizer_config';

-- 5. New single-table manual case library. Both case types describe the
-- evaluated outbound AI model: goodcase = it replied correctly, badcase = a
-- human reviewer confirmed it replied wrongly. A badcase's ai_reply is the
-- wrong reply kept only for comparison; correct_reply is the optional reference.
CREATE TABLE IF NOT EXISTS public.vbe44tzkgsjg_knowledge (
 id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 case_type       TEXT NOT NULL CHECK (case_type IN ('goodcase','badcase')),
 status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disputed','disabled')),
 rule_name       TEXT,
 user_utterance  TEXT NOT NULL,
 ai_reply        TEXT NOT NULL,
 explanation     TEXT NOT NULL,
 problem_tags    JSONB NOT NULL DEFAULT '[]'::jsonb,
 severity        TEXT CHECK (severity IS NULL OR severity IN ('低','中','高')),
 correct_reply   TEXT,
 source          TEXT,
 created_by      TEXT,
 created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
 updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.vbe44tzkgsjg_knowledge IS 'Manual knowledge library of evaluated outbound AI cases; no automatic processing';
COMMENT ON COLUMN public.vbe44tzkgsjg_knowledge.case_type IS 'goodcase: outbound AI replied correctly; badcase: human confirmed the reply is wrong';
COMMENT ON COLUMN public.vbe44tzkgsjg_knowledge.ai_reply IS 'Actual outbound AI reply; for badcase it is the confirmed wrong reply, reference only';
COMMENT ON COLUMN public.vbe44tzkgsjg_knowledge.status IS 'active entries are retrieved; disputed/disabled entries are not';

CREATE INDEX IF NOT EXISTS vbe44tzkgsjg_knowledge_status_idx ON public.vbe44tzkgsjg_knowledge(status);
CREATE INDEX IF NOT EXISTS vbe44tzkgsjg_knowledge_case_type_idx ON public.vbe44tzkgsjg_knowledge(case_type, status);
CREATE INDEX IF NOT EXISTS vbe44tzkgsjg_knowledge_rule_idx ON public.vbe44tzkgsjg_knowledge(rule_name);
CREATE INDEX IF NOT EXISTS vbe44tzkgsjg_knowledge_tags_idx ON public.vbe44tzkgsjg_knowledge USING gin(problem_tags jsonb_path_ops);
CREATE INDEX IF NOT EXISTS vbe44tzkgsjg_knowledge_search_idx ON public.vbe44tzkgsjg_knowledge
 USING gin(to_tsvector('simple', user_utterance || ' ' || ai_reply || ' ' || explanation));

-- 6. Kill switch for the AI pre-labeling knowledge lookup; on by default.
INSERT INTO public.vbe44tzkgsjg_settings(key, value, updated_at)
 VALUES('knowledge_lookup_enabled', 'true', now())
 ON CONFLICT(key) DO NOTHING;
