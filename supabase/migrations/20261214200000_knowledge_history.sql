ALTER TABLE vbe44tzkgsjg_knowledge_entries
  ADD COLUMN IF NOT EXISTS history jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(history) = 'array');
