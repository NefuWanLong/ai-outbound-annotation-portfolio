-- Add only missing maintenance structures; never rewrite existing knowledge.
ALTER TABLE vbe44tzkgsjg_knowledge_entries
 ADD COLUMN IF NOT EXISTS ai_owned boolean NOT NULL DEFAULT false,
 ADD COLUMN IF NOT EXISTS human_protected boolean NOT NULL DEFAULT true,
 ADD COLUMN IF NOT EXISTS revision bigint NOT NULL DEFAULT 1,
 ADD COLUMN IF NOT EXISTS history jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(history) = 'array');
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_knowledge_extractions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 task_id bigint NOT NULL REFERENCES vbe44tzkgsjg_tasks(id),
 input_hash text NOT NULL, version text NOT NULL, model text NOT NULL,
 snapshot jsonb NOT NULL, batches jsonb NOT NULL, partials jsonb NOT NULL DEFAULT '[]',
 result jsonb, status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','running','failed','completed')),
 error text, lease_token uuid, lease_until timestamptz,
 created_by text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(task_id,input_hash,version,model)
);
ALTER TABLE vbe44tzkgsjg_knowledge_extractions ENABLE ROW LEVEL SECURITY;
ALTER TABLE vbe44tzkgsjg_knowledge_extractions
 ADD COLUMN IF NOT EXISTS ingestion_status text NOT NULL DEFAULT 'pending' CHECK (ingestion_status IN ('pending','running','completed','failed')),
 ADD COLUMN IF NOT EXISTS ingestion_error text,
 ADD COLUMN IF NOT EXISTS ingestion_results jsonb;
CREATE INDEX IF NOT EXISTS vbe44tzkgsjg_extractions_task_idx ON vbe44tzkgsjg_knowledge_extractions(task_id,created_at DESC);
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_knowledge_sources (
 entry_id bigint NOT NULL REFERENCES vbe44tzkgsjg_knowledge_entries(id),
 extraction_id uuid NOT NULL, label_id bigint NOT NULL, task_id bigint NOT NULL,
 snapshot jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(entry_id,extraction_id,label_id)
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
-- Install only absent protection objects, leaving deployed definitions untouched.
DO $repair$
BEGIN
 IF to_regprocedure('public.vbe44tzkgsjg_knowledge_guard()') IS NULL THEN
 EXECUTE $ddl$CREATE FUNCTION public.vbe44tzkgsjg_knowledge_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
 BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Knowledge must be hidden, not deleted'; END IF;
  IF TG_OP = 'UPDATE' THEN
   INSERT INTO public.vbe44tzkgsjg_knowledge_revisions(entry_id,snapshot,actor)
    VALUES(OLD.id,to_jsonb(OLD),COALESCE(NULLIF(current_setting('app.knowledge_actor',true),''),'human'));
   IF current_setting('app.knowledge_actor',true) = 'ai' THEN
    IF OLD.human_protected OR NOT OLD.ai_owned OR NOT OLD.enabled THEN RAISE EXCEPTION 'Protected knowledge'; END IF;
   ELSE NEW.human_protected := true;
   END IF;
   NEW.revision := OLD.revision + 1;
  END IF;
  RETURN NEW;
 END;
 $guard$$ddl$;
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.vbe44tzkgsjg_knowledge_entries'::regclass AND tgname='knowledge_guard' AND NOT tgisinternal) THEN
  CREATE TRIGGER knowledge_guard BEFORE UPDATE OR DELETE ON public.vbe44tzkgsjg_knowledge_entries FOR EACH ROW EXECUTE FUNCTION public.vbe44tzkgsjg_knowledge_guard();
 END IF;
END;
$repair$;
