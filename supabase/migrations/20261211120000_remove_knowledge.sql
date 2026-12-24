-- Contract migration: deploy the library-free application before production execution.
-- Execute this file only; never replay earlier migrations. No cascading deletes.
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';
DROP TRIGGER IF EXISTS vbe44tzkgsjg_knowledge_review ON public.vbe44tzkgsjg_task_items;
DROP TRIGGER IF EXISTS vbe44tzkgsjg_knowledge_item_review ON public.vbe44tzkgsjg_task_items;
DROP TRIGGER IF EXISTS vbe44tzkgsjg_knowledge_source ON public.vbe44tzkgsjg_labels;
DROP TRIGGER IF EXISTS vbe44tzkgsjg_knowledge_label_edit ON public.vbe44tzkgsjg_labels;
DROP TRIGGER IF EXISTS vbe44tzkgsjg_checkpoint_prompts ON public.vbe44tzkgsjg_custom_tags;
DROP TRIGGER IF EXISTS vbe44tzkgsjg_knowledge_prompt_snapshot ON public.vbe44tzkgsjg_custom_tags;
DROP TABLE IF EXISTS public.vbe44tzkgsjg_knowledge_jobs,
 public.vbe44tzkgsjg_knowledge_sources, public.vbe44tzkgsjg_knowledge_conflicts,
 public.vbe44tzkgsjg_knowledge_logs, public.vbe44tzkgsjg_knowledge_state,
 public.vbe44tzkgsjg_knowledge_checkpoints, public.vbe44tzkgsjg_knowledge_snapshots,
 public.vbe44tzkgsjg_knowledge_snapshots_final, public.vbe44tzkgsjg_knowledge_edits,
 public.vbe44tzkgsjg_knowledge_cases, public.vbe44tzkgsjg_knowledge_control,
 public.vbe44tzkgsjg_knowledge;
DROP FUNCTION IF EXISTS public.vbe44tzkgsjg_queue_knowledge();
DROP FUNCTION IF EXISTS public.vbe44tzkgsjg_knowledge_checkpoint();
DROP FUNCTION IF EXISTS public.vbe44tzkgsjg_knowledge_snapshot_compatibility();
DROP FUNCTION IF EXISTS public.vbe44tzkgsjg_project_knowledge_positive();
DROP FUNCTION IF EXISTS public.vbe44tzkgsjg_capture_knowledge_snapshot();
DROP FUNCTION IF EXISTS public.vbe44tzkgsjg_knowledge_review_trigger();
DROP FUNCTION IF EXISTS public.vbe44tzkgsjg_enqueue_knowledge(bigint);
DELETE FROM public.vbe44tzkgsjg_settings
 WHERE left(key, 10) = 'knowledge_';
