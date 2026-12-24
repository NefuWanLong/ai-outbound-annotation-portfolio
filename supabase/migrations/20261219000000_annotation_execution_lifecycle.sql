-- Explicit deadlines apply only to new executions; never infer historical failure.
ALTER TABLE vbe44tzkgsjg_knowledge_annotation_requests
 ADD COLUMN IF NOT EXISTS execution_deadline timestamptz;
ALTER TABLE vbe44tzkgsjg_knowledge_annotation_requests
 DROP CONSTRAINT IF EXISTS vbe44tzkgsjg_knowledge_annotation_requests_state_check;
ALTER TABLE vbe44tzkgsjg_knowledge_annotation_requests
 ADD CONSTRAINT vbe44tzkgsjg_knowledge_annotation_requests_state_check
 CHECK (state IN ('preparing','scoring','prepared','sent','validating','saving','completed','failed'));
