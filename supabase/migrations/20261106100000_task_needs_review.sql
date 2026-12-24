-- ===== 任务级审核开关 (20261106100000) =====
-- 发布任务时可配置「是否需要审核」：
--   needs_review = true  （默认）：标注提交后进入 pending_review，管理员验收通过才汇入评测集
--   needs_review = false（免审）：标注提交后直接置为 approved，标注立即进入评测集
-- reviewed_by 记录为 'auto'，reviewed_at = 提交时间，保证审计一致

ALTER TABLE vbe44tzkgsjg_tasks
  ADD COLUMN IF NOT EXISTS needs_review BOOLEAN NOT NULL DEFAULT true;
