ALTER TABLE vbe44tzkgsjg_knowledge_entries
  ADD COLUMN IF NOT EXISTS case_type text NOT NULL DEFAULT 'positive' CHECK (case_type IN ('positive','negative')),
  ADD COLUMN IF NOT EXISTS rule_names text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS error_reason text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS correct_answer text NOT NULL DEFAULT '';
