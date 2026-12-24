-- Persist real worker phases and independent administrator edits.
ALTER TABLE vbe44tzkgsjg_knowledge_jobs ADD COLUMN IF NOT EXISTS phase text;
ALTER TABLE vbe44tzkgsjg_knowledge_jobs ADD COLUMN IF NOT EXISTS phase_at timestamptz;
ALTER TABLE vbe44tzkgsjg_knowledge ADD COLUMN IF NOT EXISTS manual_edit boolean NOT NULL DEFAULT false;
ALTER TABLE vbe44tzkgsjg_knowledge ADD COLUMN IF NOT EXISTS conditions text NOT NULL DEFAULT '';
ALTER TABLE vbe44tzkgsjg_knowledge ADD COLUMN IF NOT EXISTS source_note text NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_knowledge_edits (
 id bigserial PRIMARY KEY, knowledge_id bigint NOT NULL, actor text NOT NULL,
 before_value jsonb NOT NULL, after_value jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
