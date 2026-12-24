-- Independent visibility control; never inferred from classification or review status.
ALTER TABLE vbe44tzkgsjg_knowledge ADD COLUMN IF NOT EXISTS enabled boolean NOT NULL DEFAULT true;
COMMENT ON COLUMN vbe44tzkgsjg_knowledge.enabled IS 'Administrator controlled usage switch; hidden entries remain manageable';
CREATE INDEX IF NOT EXISTS vbe44tzkgsjg_knowledge_enabled_idx ON vbe44tzkgsjg_knowledge(enabled,status);
