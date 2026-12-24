-- Durable automatic knowledge processing, enabled for every dataset.
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_knowledge_jobs (
 id bigserial PRIMARY KEY, task_item_id bigint NOT NULL UNIQUE,
 revision bigint NOT NULL DEFAULT 1, processed_revision bigint NOT NULL DEFAULT 0,
 status text NOT NULL DEFAULT 'pending', attempts integer NOT NULL DEFAULT 0,
 available_at timestamptz NOT NULL DEFAULT now(), error text,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_knowledge (
 id bigserial PRIMARY KEY, task_item_id bigint NOT NULL, turn_index integer NOT NULL,
 tags jsonb NOT NULL DEFAULT '[]', content text NOT NULL, conclusion text, resolution text,
 status text NOT NULL DEFAULT 'doubt', sources jsonb NOT NULL DEFAULT '[]',
 updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(task_item_id,turn_index)
);
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_knowledge_logs (
 id bigserial PRIMARY KEY, job_id bigint, message text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS vbe44tzkgsjg_knowledge_ready ON vbe44tzkgsjg_knowledge_jobs(status,available_at);
CREATE INDEX IF NOT EXISTS vbe44tzkgsjg_knowledge_search ON vbe44tzkgsjg_knowledge USING gin(to_tsvector('simple',content));
CREATE OR REPLACE FUNCTION vbe44tzkgsjg_queue_knowledge() RETURNS trigger AS $$
DECLARE item_id bigint;
BEGIN
 IF TG_TABLE_NAME = 'vbe44tzkgsjg_task_items' THEN item_id := NEW.id;
 ELSIF TG_OP = 'DELETE' THEN item_id := OLD.task_item_id;
 ELSE item_id := NEW.task_item_id;
 END IF;
 UPDATE vbe44tzkgsjg_knowledge SET status='doubt',resolution=NULL,updated_at=now()
 WHERE task_item_id=item_id OR sources @> jsonb_build_array(jsonb_build_object('taskItemId',item_id));
 UPDATE vbe44tzkgsjg_knowledge_jobs SET revision=revision+1,status='unchanged',updated_at=now() WHERE task_item_id=item_id;
 IF EXISTS (SELECT 1 FROM vbe44tzkgsjg_task_items WHERE id=item_id AND audit_status='audited')
 AND NOT EXISTS (SELECT 1 FROM vbe44tzkgsjg_labels WHERE task_item_id=item_id AND review_decision IS NULL) THEN
 INSERT INTO vbe44tzkgsjg_knowledge_jobs(task_item_id) VALUES(item_id)
 ON CONFLICT(task_item_id) DO UPDATE SET revision=vbe44tzkgsjg_knowledge_jobs.revision+1,
 status='pending',attempts=0,available_at=now(),updated_at=now();
 END IF;
 RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS vbe44tzkgsjg_knowledge_review ON vbe44tzkgsjg_task_items;
CREATE TRIGGER vbe44tzkgsjg_knowledge_review AFTER UPDATE OF audited_at ON vbe44tzkgsjg_task_items FOR EACH ROW EXECUTE FUNCTION vbe44tzkgsjg_queue_knowledge();
DROP TRIGGER IF EXISTS vbe44tzkgsjg_knowledge_source ON vbe44tzkgsjg_labels;
CREATE TRIGGER vbe44tzkgsjg_knowledge_source AFTER INSERT OR UPDATE OR DELETE ON vbe44tzkgsjg_labels FOR EACH ROW EXECUTE FUNCTION vbe44tzkgsjg_queue_knowledge();
