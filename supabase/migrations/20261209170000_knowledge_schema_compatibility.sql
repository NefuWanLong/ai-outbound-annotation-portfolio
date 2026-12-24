-- Expand legacy knowledge tables without removing legacy columns or records.
ALTER TABLE vbe44tzkgsjg_knowledge_jobs
 ADD COLUMN IF NOT EXISTS processed_revision bigint NOT NULL DEFAULT 0;
ALTER TABLE vbe44tzkgsjg_knowledge_jobs ADD COLUMN IF NOT EXISTS generation bigint NOT NULL DEFAULT 1;
ALTER TABLE vbe44tzkgsjg_knowledge_jobs ALTER COLUMN generation SET DEFAULT 1;
ALTER TABLE vbe44tzkgsjg_knowledge_logs ADD COLUMN IF NOT EXISTS message text;
ALTER TABLE vbe44tzkgsjg_knowledge_logs ADD COLUMN IF NOT EXISTS event text NOT NULL DEFAULT 'knowledge';
ALTER TABLE vbe44tzkgsjg_knowledge_logs ALTER COLUMN event SET DEFAULT 'knowledge';
ALTER TABLE vbe44tzkgsjg_knowledge_snapshots
 ADD COLUMN IF NOT EXISTS id bigserial,
 ADD COLUMN IF NOT EXISTS week_end timestamptz,
 ADD COLUMN IF NOT EXISTS prompts jsonb NOT NULL DEFAULT '[]',
 ADD COLUMN IF NOT EXISTS knowledge jsonb NOT NULL DEFAULT '[]',
 ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
-- Preserve legacy payloads. Legacy cases are not interchangeable with new knowledge entries.
ALTER TABLE vbe44tzkgsjg_knowledge_snapshots ADD COLUMN IF NOT EXISTS payload jsonb NOT NULL DEFAULT '{}';
ALTER TABLE vbe44tzkgsjg_knowledge_snapshots ALTER COLUMN payload SET DEFAULT '{}';
UPDATE vbe44tzkgsjg_knowledge_snapshots
 SET week_end=(week_start::timestamp+interval '1 week') AT TIME ZONE 'Asia/Shanghai',
 prompts=COALESCE(payload->'prompts','[]'::jsonb)
 WHERE week_end IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS vbe44tzkgsjg_knowledge_snapshot_id
 ON vbe44tzkgsjg_knowledge_snapshots(id);
CREATE OR REPLACE FUNCTION vbe44tzkgsjg_knowledge_snapshot_compatibility() RETURNS trigger AS $$
BEGIN
 IF NEW.week_end IS NULL THEN
  NEW.week_end := (NEW.week_start::timestamp+interval '1 week') AT TIME ZONE 'Asia/Shanghai';
 END IF;
 RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS vbe44tzkgsjg_knowledge_snapshot_compatibility ON vbe44tzkgsjg_knowledge_snapshots;
CREATE TRIGGER vbe44tzkgsjg_knowledge_snapshot_compatibility
 BEFORE INSERT ON vbe44tzkgsjg_knowledge_snapshots FOR EACH ROW
 EXECUTE FUNCTION vbe44tzkgsjg_knowledge_snapshot_compatibility();
