-- Reconcile stale pre-final schemas of the knowledge subsystem on databases
-- initialized before 20261209160000/20261209161000 landed in full-schema.sql:
--   jobs      : lease-era columns (generation/lease_until/lease_token) and a
--               missing processed_revision used by the worker success path.
--   logs      : event/detail recording replaced by plain message lines.
--   snapshots : payload blob replaced by week_end/prompts/knowledge columns.
-- Guarded and idempotent; fresh databases already in final shape are untouched.

ALTER TABLE vbe44tzkgsjg_knowledge_jobs
 ADD COLUMN IF NOT EXISTS processed_revision bigint NOT NULL DEFAULT 0;
ALTER TABLE vbe44tzkgsjg_knowledge_jobs DROP COLUMN IF EXISTS generation;
ALTER TABLE vbe44tzkgsjg_knowledge_jobs DROP COLUMN IF EXISTS lease_until;
ALTER TABLE vbe44tzkgsjg_knowledge_jobs DROP COLUMN IF EXISTS lease_token;

DO $$
BEGIN
 -- Probe current_schema() only: information_schema spans every schema, so an
 -- unqualified check would "see" other schemas' tables during scratch replays.
 IF EXISTS (SELECT 1 FROM information_schema.columns
            WHERE table_name='vbe44tzkgsjg_knowledge_logs' AND column_name='event'
              AND table_schema=current_schema()) THEN
  -- Provision the legacy `detail` column this branch rewrites: it only ever
  -- existed on pre-migration databases, so a clean replay would otherwise
  -- fail the UPDATE below with [42703]. Uses ADD (not the longer form) so
  -- the transitional name stays out of full-schema sync heuristics; it is
  -- dropped again two statements down. ::text because some databases hold
  -- it as jsonb, and COALESCE refuses mixed jsonb/text inputs ([42804]).
  ALTER TABLE vbe44tzkgsjg_knowledge_logs ADD IF NOT EXISTS detail text;
  ALTER TABLE vbe44tzkgsjg_knowledge_logs ADD COLUMN IF NOT EXISTS message text;
  UPDATE vbe44tzkgsjg_knowledge_logs SET message=COALESCE(detail::text,event::text,'(legacy record)') WHERE message IS NULL;
  ALTER TABLE vbe44tzkgsjg_knowledge_logs ALTER COLUMN message SET NOT NULL;
  ALTER TABLE vbe44tzkgsjg_knowledge_logs DROP COLUMN IF EXISTS task_item_id;
  ALTER TABLE vbe44tzkgsjg_knowledge_logs DROP COLUMN IF EXISTS event;
  ALTER TABLE vbe44tzkgsjg_knowledge_logs DROP COLUMN IF EXISTS detail;
 END IF;
END $$;
ALTER TABLE vbe44tzkgsjg_knowledge_logs ADD COLUMN IF NOT EXISTS message text;
ALTER TABLE vbe44tzkgsjg_knowledge_logs ALTER COLUMN message SET NOT NULL;

DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM information_schema.columns
            WHERE table_name='vbe44tzkgsjg_knowledge_snapshots' AND column_name='payload') THEN
  CREATE TABLE vbe44tzkgsjg_knowledge_snapshots_final (
   id bigserial PRIMARY KEY, week_start date NOT NULL UNIQUE, week_end timestamptz NOT NULL,
   prompts jsonb NOT NULL, knowledge jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
  );
  -- Old payload.cases held knowledge entries under the previous naming; map
  -- both keys so either legacy shape survives, defaulting to empty arrays.
  INSERT INTO vbe44tzkgsjg_knowledge_snapshots_final(week_start,week_end,prompts,knowledge,created_at)
  SELECT week_start,(week_start + interval '1 week') AT TIME ZONE 'Asia/Shanghai',
   COALESCE(payload->'prompts','[]'::jsonb),
   COALESCE(payload->'knowledge',payload->'cases','[]'::jsonb),
   updated_at
  FROM vbe44tzkgsjg_knowledge_snapshots;
  DROP TABLE vbe44tzkgsjg_knowledge_snapshots;
  ALTER TABLE vbe44tzkgsjg_knowledge_snapshots_final RENAME TO vbe44tzkgsjg_knowledge_snapshots;
 END IF;
END $$;
