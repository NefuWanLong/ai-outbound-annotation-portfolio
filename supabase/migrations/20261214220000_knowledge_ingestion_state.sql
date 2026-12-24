-- Independent ingestion state; extraction result and identity remain immutable.
ALTER TABLE vbe44tzkgsjg_knowledge_extractions
 ADD COLUMN IF NOT EXISTS ingestion_status text NOT NULL DEFAULT 'pending' CHECK (ingestion_status IN ('pending','running','completed','failed')),
 ADD COLUMN IF NOT EXISTS ingestion_error text,
 ADD COLUMN IF NOT EXISTS ingestion_results jsonb;
