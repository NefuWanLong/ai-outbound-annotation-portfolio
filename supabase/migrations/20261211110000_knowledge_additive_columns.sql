-- Add missing manual-library columns only. Never replay the rebuild migration.
-- Existing identifiers, constraints, values and column types remain unchanged.
-- New columns are nullable: historical records must not receive invented content.
DO $$
DECLARE r record; actual text;
BEGIN
 IF to_regclass('public.vbe44tzkgsjg_knowledge') IS NULL THEN
  RAISE EXCEPTION 'Knowledge table missing; manual investigation required';
 END IF;
 FOR r IN SELECT * FROM (VALUES
  ('case_type','text'),('status','text'),('rule_name','text'),
  ('user_utterance','text'),('ai_reply','text'),('explanation','text'),
  ('problem_tags','jsonb'),('severity','text'),('correct_reply','text'),
  ('source','text'),('created_by','text'),
  ('created_at','timestamp with time zone'),('updated_at','timestamp with time zone')
 ) AS expected(name,typ)
 LOOP
  SELECT format_type(atttypid,atttypmod) INTO actual FROM pg_attribute
   WHERE attrelid='public.vbe44tzkgsjg_knowledge'::regclass
    AND attname=r.name AND attnum>0 AND NOT attisdropped;
  IF actual IS NOT NULL AND actual<>r.typ THEN
   RAISE EXCEPTION 'Incompatible knowledge column %: %, expected %. No conversion allowed',r.name,actual,r.typ;
  END IF;
 END LOOP;
END $$;
ALTER TABLE public.vbe44tzkgsjg_knowledge
 ADD COLUMN IF NOT EXISTS case_type text,
 ADD COLUMN IF NOT EXISTS status text,
 ADD COLUMN IF NOT EXISTS rule_name text,
 ADD COLUMN IF NOT EXISTS user_utterance text,
 ADD COLUMN IF NOT EXISTS ai_reply text,
 ADD COLUMN IF NOT EXISTS explanation text,
 ADD COLUMN IF NOT EXISTS problem_tags jsonb,
 ADD COLUMN IF NOT EXISTS severity text,
 ADD COLUMN IF NOT EXISTS correct_reply text,
 ADD COLUMN IF NOT EXISTS source text,
 ADD COLUMN IF NOT EXISTS created_by text,
 ADD COLUMN IF NOT EXISTS created_at timestamptz,
 ADD COLUMN IF NOT EXISTS updated_at timestamptz;
