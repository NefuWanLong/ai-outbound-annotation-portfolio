-- Durable extraction snapshots, checkpoints and fenced leases.
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_knowledge_extractions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id bigint NOT NULL REFERENCES vbe44tzkgsjg_tasks(id),
  input_hash text NOT NULL,
  version text NOT NULL,
  model text NOT NULL,
  snapshot jsonb NOT NULL,
  batches jsonb NOT NULL,
  partials jsonb NOT NULL DEFAULT '[]',
  result jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','running','failed','completed')),
  error text,
  lease_token uuid,
  lease_until timestamptz,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(task_id,input_hash,version,model)
);
ALTER TABLE vbe44tzkgsjg_knowledge_extractions ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS vbe44tzkgsjg_extractions_task_idx ON vbe44tzkgsjg_knowledge_extractions(task_id,created_at DESC);
