-- Persistent prompt heads and append-only revisions. Application writes use transactions.
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_rule_versions (
 rule_id bigint NOT NULL, version integer NOT NULL, snapshot jsonb NOT NULL,
 action text NOT NULL, created_by text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(rule_id,version)
);
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_prompt_heads (
  key text PRIMARY KEY,
  version integer NOT NULL CHECK (version > 0),
  content text NOT NULL,
  updated_by text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_prompt_versions (
  key text NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  content text NOT NULL,
  action text NOT NULL CHECK (action IN ('save','default','rollback')),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (key,version)
);
CREATE OR REPLACE FUNCTION vbe44tzkgsjg_prompt_history_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Prompt history is immutable';
END;
$$;
DROP TRIGGER IF EXISTS vbe44tzkgsjg_prompt_history_guard ON vbe44tzkgsjg_prompt_versions;
CREATE TRIGGER vbe44tzkgsjg_prompt_history_guard BEFORE UPDATE OR DELETE ON vbe44tzkgsjg_prompt_versions FOR EACH ROW EXECUTE FUNCTION vbe44tzkgsjg_prompt_history_immutable();
ALTER TABLE vbe44tzkgsjg_prompt_heads ENABLE ROW LEVEL SECURITY;
ALTER TABLE vbe44tzkgsjg_prompt_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON vbe44tzkgsjg_prompt_heads, vbe44tzkgsjg_prompt_versions FROM anon, authenticated;
ALTER TABLE vbe44tzkgsjg_rule_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON vbe44tzkgsjg_rule_versions FROM anon, authenticated;
DROP TRIGGER IF EXISTS vbe44tzkgsjg_rule_history_guard ON vbe44tzkgsjg_rule_versions;
CREATE TRIGGER vbe44tzkgsjg_rule_history_guard BEFORE UPDATE OR DELETE ON vbe44tzkgsjg_rule_versions FOR EACH ROW EXECUTE FUNCTION vbe44tzkgsjg_prompt_history_immutable();
CREATE OR REPLACE FUNCTION vbe44tzkgsjg_rule_audit() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor text; rid bigint; snap jsonb;
BEGIN
 actor := current_setting('app.prompt_actor',true);
 IF actor IS NULL OR actor = '' THEN RAISE EXCEPTION 'Trusted rule actor required'; END IF;
 IF TG_OP = 'DELETE' THEN rid := OLD.id; snap := to_jsonb(OLD); ELSE rid := NEW.id; snap := to_jsonb(NEW); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('rule:' || rid::text,0));
 IF TG_OP = 'UPDATE' AND NOT EXISTS(SELECT 1 FROM vbe44tzkgsjg_rule_versions WHERE rule_id=rid) THEN
  INSERT INTO vbe44tzkgsjg_rule_versions(rule_id,version,snapshot,action,created_by) VALUES(rid,1,to_jsonb(OLD),'baseline',actor);
 END IF;
 INSERT INTO vbe44tzkgsjg_rule_versions(rule_id,version,snapshot,action,created_by)
 SELECT rid,COALESCE(max(version),0)+1,snap,TG_OP,actor FROM vbe44tzkgsjg_rule_versions WHERE rule_id=rid;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS vbe44tzkgsjg_rule_audit_guard ON vbe44tzkgsjg_custom_tags;
CREATE TRIGGER vbe44tzkgsjg_rule_audit_guard AFTER INSERT OR UPDATE OR DELETE ON vbe44tzkgsjg_custom_tags FOR EACH ROW EXECUTE FUNCTION vbe44tzkgsjg_rule_audit();
