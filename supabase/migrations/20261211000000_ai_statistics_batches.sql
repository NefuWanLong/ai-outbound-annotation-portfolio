-- Independent AI annotation runs. Never backfill unbatched historical results.
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_ai_batches (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_key uuid NOT NULL,
 actor text NOT NULL,
 source text NOT NULL CHECK (source IN ('ai-review','task')),
 task_id bigint,
 model_id text NOT NULL,
 regenerate boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(actor, request_key)
);
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_ai_batch_cases (
 id bigserial PRIMARY KEY,
 batch_id uuid NOT NULL REFERENCES vbe44tzkgsjg_ai_batches(id),
 task_item_id bigint NOT NULL,
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','running','succeeded','failed','interrupted')),
 error text,
 started_at timestamptz,
 finished_at timestamptz,
 deadline timestamptz NOT NULL DEFAULT now() + interval '15 minutes',
 UNIQUE(batch_id,task_item_id)
);
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_ai_suggestion_snapshots (
 id bigserial PRIMARY KEY,
 run_id bigint NOT NULL REFERENCES vbe44tzkgsjg_ai_batch_cases(id),
 task_item_id bigint NOT NULL,
 turn_index integer NOT NULL,
 problem_types jsonb NOT NULL,
 severity text NOT NULL,
 comment text,
 model_id text NOT NULL,
 status text NOT NULL DEFAULT 'suggested' CHECK(status IN ('suggested','accepted','dismissed','protected')),
 reviewed_by text,
 reviewed_at timestamptz,
 review_decision text,
 review_actor text,
 review_at timestamptz,
 UNIQUE(run_id,turn_index)
);
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_ai_case_context (
 task_item_id bigint PRIMARY KEY,
 run_id bigint REFERENCES vbe44tzkgsjg_ai_batch_cases(id)
);
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_ai_batch_human_turns (
 run_id bigint NOT NULL REFERENCES vbe44tzkgsjg_ai_batch_cases(id),
 turn_index integer NOT NULL,
 missed boolean NOT NULL DEFAULT false,
 PRIMARY KEY(run_id,turn_index)
);
ALTER TABLE vbe44tzkgsjg_ai_labels ADD COLUMN IF NOT EXISTS snapshot_id bigint REFERENCES vbe44tzkgsjg_ai_suggestion_snapshots(id);
ALTER TABLE vbe44tzkgsjg_labels ADD COLUMN IF NOT EXISTS ai_source_snapshot_id bigint REFERENCES vbe44tzkgsjg_ai_suggestion_snapshots(id);
CREATE OR REPLACE VIEW vbe44tzkgsjg_ai_labels_unbatched AS SELECT * FROM vbe44tzkgsjg_ai_labels WHERE snapshot_id IS NULL;
CREATE INDEX IF NOT EXISTS vbe44tzkgsjg_ai_batches_created_idx ON vbe44tzkgsjg_ai_batches(created_at DESC);
CREATE INDEX IF NOT EXISTS vbe44tzkgsjg_ai_batch_cases_item_idx ON vbe44tzkgsjg_ai_batch_cases(task_item_id,state);
-- Feedback follows an exact suggestion identity, not a latest case/turn join.
CREATE OR REPLACE FUNCTION vbe44tzkgsjg_ai_snapshot_feedback() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.snapshot_id IS NOT NULL AND NEW.status IS DISTINCT FROM OLD.status THEN
  UPDATE vbe44tzkgsjg_ai_suggestion_snapshots SET status=NEW.status,
   reviewed_by=NEW.reviewed_by, reviewed_at=NEW.reviewed_at WHERE id=NEW.snapshot_id;
 END IF;
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS vbe44tzkgsjg_ai_snapshot_feedback_trigger ON vbe44tzkgsjg_ai_labels;
CREATE TRIGGER vbe44tzkgsjg_ai_snapshot_feedback_trigger AFTER UPDATE ON vbe44tzkgsjg_ai_labels
 FOR EACH ROW EXECUTE FUNCTION vbe44tzkgsjg_ai_snapshot_feedback();
-- Human coverage belongs to the currently displayed successful run. Old runs freeze on rerun.
CREATE OR REPLACE FUNCTION vbe44tzkgsjg_ai_human_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE rid bigint;
BEGIN
 IF TG_OP = 'DELETE' THEN
  SELECT run_id INTO rid FROM vbe44tzkgsjg_ai_case_context WHERE task_item_id=OLD.task_item_id;
  DELETE FROM vbe44tzkgsjg_ai_batch_human_turns WHERE run_id=rid AND turn_index=OLD.turn_index;
  RETURN OLD;
 END IF;
 SELECT run_id INTO rid FROM vbe44tzkgsjg_ai_case_context WHERE task_item_id=NEW.task_item_id;
 IF rid IS NOT NULL THEN
  INSERT INTO vbe44tzkgsjg_ai_batch_human_turns(run_id,turn_index,missed)
   VALUES(rid,NEW.turn_index,coalesce(NEW.missed,false))
   ON CONFLICT(run_id,turn_index) DO UPDATE SET missed=EXCLUDED.missed;
 END IF;
 IF NEW.ai_source_snapshot_id IS NOT NULL AND NEW.review_decision IS NOT NULL THEN
  UPDATE vbe44tzkgsjg_ai_suggestion_snapshots SET review_decision=NEW.review_decision,
   review_actor=NEW.reviewed_by,review_at=NEW.reviewed_at
   WHERE id=NEW.ai_source_snapshot_id AND status='accepted';
 END IF;
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS vbe44tzkgsjg_ai_human_snapshot_trigger ON vbe44tzkgsjg_labels;
CREATE TRIGGER vbe44tzkgsjg_ai_human_snapshot_trigger AFTER INSERT OR UPDATE OR DELETE ON vbe44tzkgsjg_labels
 FOR EACH ROW EXECUTE FUNCTION vbe44tzkgsjg_ai_human_snapshot();
