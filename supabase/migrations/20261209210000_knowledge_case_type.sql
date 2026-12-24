-- Independent case semantics; absence of evidence is never an AI mistake.
ALTER TABLE vbe44tzkgsjg_knowledge ADD COLUMN IF NOT EXISTS case_type text NOT NULL DEFAULT 'unclassified' CHECK (case_type IN ('goodcase','badcase','unclassified'));
ALTER TABLE vbe44tzkgsjg_knowledge ADD COLUMN IF NOT EXISTS comparison_evidence jsonb NOT NULL DEFAULT '{}';
-- Only administrator-authored rule FAQs have reliable historical positive provenance.
UPDATE vbe44tzkgsjg_knowledge SET case_type='goodcase' WHERE source_type='manual' AND entry_kind='faq' AND positive=true AND case_type='unclassified';
-- Legacy positive is a compatibility projection, not a second classification source.
CREATE OR REPLACE FUNCTION vbe44tzkgsjg_project_knowledge_positive() RETURNS trigger AS $$
BEGIN
 NEW.positive := NEW.case_type='goodcase';
 RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS vbe44tzkgsjg_knowledge_positive_projection ON vbe44tzkgsjg_knowledge;
CREATE TRIGGER vbe44tzkgsjg_knowledge_positive_projection BEFORE INSERT OR UPDATE ON vbe44tzkgsjg_knowledge FOR EACH ROW EXECUTE FUNCTION vbe44tzkgsjg_project_knowledge_positive();
UPDATE vbe44tzkgsjg_knowledge SET positive=(case_type='goodcase') WHERE positive IS DISTINCT FROM (case_type='goodcase');
CREATE INDEX IF NOT EXISTS vbe44tzkgsjg_knowledge_case_type_idx ON vbe44tzkgsjg_knowledge(case_type,status);
