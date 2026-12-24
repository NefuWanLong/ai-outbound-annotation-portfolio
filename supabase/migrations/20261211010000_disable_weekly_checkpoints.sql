-- Retire only the two checkpoint writers dedicated to weekly versions.
-- Preserve trigger definitions, functions, historical tables and all records.
-- Do not alter legacy optimizer or knowledge queue/audit triggers.
ALTER TABLE public.vbe44tzkgsjg_custom_tags DISABLE TRIGGER vbe44tzkgsjg_checkpoint_prompts;
ALTER TABLE public.vbe44tzkgsjg_knowledge DISABLE TRIGGER vbe44tzkgsjg_checkpoint_knowledge;
