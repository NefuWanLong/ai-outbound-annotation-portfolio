-- Suggestions only: never linked to the legacy apply/publish workflow.
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_review_prompt_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id bigint NOT NULL REFERENCES vbe44tzkgsjg_tasks(id) ON DELETE CASCADE,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  model text NOT NULL,
  snapshot jsonb NOT NULL,
  result jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS review_prompt_suggestions_task_created ON vbe44tzkgsjg_review_prompt_suggestions(task_id, created_at DESC);
ALTER TABLE vbe44tzkgsjg_review_prompt_suggestions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON vbe44tzkgsjg_review_prompt_suggestions FROM anon, authenticated;
