-- Knowledge ownership, immutable provenance, revisions and idempotent processing.
ALTER TABLE vbe44tzkgsjg_knowledge_entries ADD COLUMN IF NOT EXISTS ai_owned boolean NOT NULL DEFAULT false;
ALTER TABLE vbe44tzkgsjg_knowledge_entries ADD COLUMN IF NOT EXISTS human_protected boolean NOT NULL DEFAULT true;
ALTER TABLE vbe44tzkgsjg_knowledge_entries ADD COLUMN IF NOT EXISTS revision bigint NOT NULL DEFAULT 1;
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_knowledge_sources (
 entry_id bigint NOT NULL REFERENCES vbe44tzkgsjg_knowledge_entries(id),
 extraction_id uuid NOT NULL, label_id bigint NOT NULL, task_id bigint NOT NULL,
 snapshot jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(entry_id, extraction_id, label_id)
);
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_knowledge_revisions (
 id bigserial PRIMARY KEY, entry_id bigint NOT NULL REFERENCES vbe44tzkgsjg_knowledge_entries(id),
 snapshot jsonb NOT NULL, actor text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_knowledge_processing (
 extraction_id uuid NOT NULL, item_index integer NOT NULL,
 outcome text NOT NULL CHECK(outcome IN ('new','updated','duplicate','protected','conflict')),
 entry_id bigint REFERENCES vbe44tzkgsjg_knowledge_entries(id), detail jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(extraction_id,item_index)
);
CREATE OR REPLACE FUNCTION vbe44tzkgsjg_knowledge_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP = 'DELETE' THEN
  RAISE EXCEPTION 'Knowledge must be hidden, not deleted';
 END IF;
 IF TG_OP = 'UPDATE' THEN
  INSERT INTO vbe44tzkgsjg_knowledge_revisions(entry_id,snapshot,actor) VALUES(OLD.id,to_jsonb(OLD),COALESCE(NULLIF(current_setting('app.knowledge_actor',true),''),'human'));
  IF current_setting('app.knowledge_actor',true) = 'ai' THEN
   IF OLD.human_protected OR NOT OLD.ai_owned OR NOT OLD.enabled THEN RAISE EXCEPTION 'Protected knowledge'; END IF;
  ELSE
   NEW.human_protected := true;
  END IF;
  NEW.revision := OLD.revision + 1;
 END IF;
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS knowledge_guard ON vbe44tzkgsjg_knowledge_entries;
CREATE TRIGGER knowledge_guard BEFORE UPDATE OR DELETE ON vbe44tzkgsjg_knowledge_entries FOR EACH ROW EXECUTE FUNCTION vbe44tzkgsjg_knowledge_guard();
