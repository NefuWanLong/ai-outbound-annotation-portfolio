-- Generation fencing and final-state weekly snapshots.
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_knowledge_state (
 id integer PRIMARY KEY CHECK(id=1), generation bigint NOT NULL DEFAULT 1, paused boolean NOT NULL DEFAULT false
);
INSERT INTO vbe44tzkgsjg_knowledge_state(id) VALUES(1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_knowledge_checkpoints (
 id bigserial PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 prompts jsonb NOT NULL, knowledge jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_knowledge_snapshots (
 id bigserial PRIMARY KEY, week_start date NOT NULL UNIQUE, week_end timestamptz NOT NULL,
 prompts jsonb NOT NULL, knowledge jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO vbe44tzkgsjg_knowledge_checkpoints(prompts,knowledge)
SELECT COALESCE((SELECT jsonb_agg(jsonb_build_object('id',id,'prompt',prompt)) FROM vbe44tzkgsjg_custom_tags),'[]'),
 COALESCE((SELECT jsonb_agg(to_jsonb(k)) FROM vbe44tzkgsjg_knowledge k WHERE status='active'),'[]')
WHERE NOT EXISTS(SELECT 1 FROM vbe44tzkgsjg_knowledge_checkpoints);

-- Track every effective write, including manual rule edits and source invalidation.
CREATE OR REPLACE FUNCTION vbe44tzkgsjg_knowledge_checkpoint() RETURNS trigger AS $$
BEGIN
 INSERT INTO vbe44tzkgsjg_knowledge_checkpoints(prompts,knowledge)
 SELECT COALESCE((SELECT jsonb_agg(jsonb_build_object('id',id,'prompt',prompt)) FROM vbe44tzkgsjg_custom_tags),'[]'),
 COALESCE((SELECT jsonb_agg(to_jsonb(k)) FROM vbe44tzkgsjg_knowledge k WHERE status='active'),'[]');
 RETURN NULL;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS vbe44tzkgsjg_checkpoint_prompts ON vbe44tzkgsjg_custom_tags;
CREATE TRIGGER vbe44tzkgsjg_checkpoint_prompts AFTER INSERT OR UPDATE OR DELETE ON vbe44tzkgsjg_custom_tags FOR EACH STATEMENT EXECUTE FUNCTION vbe44tzkgsjg_knowledge_checkpoint();
DROP TRIGGER IF EXISTS vbe44tzkgsjg_checkpoint_knowledge ON vbe44tzkgsjg_knowledge;
CREATE TRIGGER vbe44tzkgsjg_checkpoint_knowledge AFTER INSERT OR UPDATE OR DELETE ON vbe44tzkgsjg_knowledge FOR EACH STATEMENT EXECUTE FUNCTION vbe44tzkgsjg_knowledge_checkpoint();
