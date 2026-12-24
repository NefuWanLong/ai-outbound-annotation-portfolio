-- Independent administrator-authored positive FAQ sources and durable jobs.
ALTER TABLE vbe44tzkgsjg_knowledge ALTER COLUMN task_item_id DROP NOT NULL;
ALTER TABLE vbe44tzkgsjg_knowledge ADD COLUMN IF NOT EXISTS entry_kind text NOT NULL DEFAULT 'case';
ALTER TABLE vbe44tzkgsjg_knowledge ADD COLUMN IF NOT EXISTS source_type text NOT NULL DEFAULT 'review';
ALTER TABLE vbe44tzkgsjg_knowledge ADD COLUMN IF NOT EXISTS positive boolean NOT NULL DEFAULT false;
ALTER TABLE vbe44tzkgsjg_knowledge ADD COLUMN IF NOT EXISTS created_by text;
ALTER TABLE vbe44tzkgsjg_knowledge ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE vbe44tzkgsjg_knowledge ADD COLUMN IF NOT EXISTS manual_key text;
CREATE UNIQUE INDEX IF NOT EXISTS vbe44tzkgsjg_manual_faq_key ON vbe44tzkgsjg_knowledge(manual_key);
ALTER TABLE vbe44tzkgsjg_knowledge_jobs ALTER COLUMN task_item_id DROP NOT NULL;
ALTER TABLE vbe44tzkgsjg_knowledge_jobs ADD COLUMN IF NOT EXISTS manual_knowledge_id bigint REFERENCES vbe44tzkgsjg_knowledge(id);
CREATE UNIQUE INDEX IF NOT EXISTS vbe44tzkgsjg_manual_faq_job ON vbe44tzkgsjg_knowledge_jobs(manual_knowledge_id);
