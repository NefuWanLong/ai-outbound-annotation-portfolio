-- Prompt 自动优化：按单条标注任务的人工反馈（采纳/未采纳/人工修改/漏标）生成规则 Prompt 优化提案
-- 优化提案存档：proposed(待应用) → applied(已应用到 custom_tags.prompt) / discarded(已弃用)
-- 一个任务项的一次优化可为多条规则各生成一条提案（rule_name 对应 custom_tags.name）

CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_prompt_optimizations (
  id              SERIAL PRIMARY KEY,
  task_item_id    INTEGER NOT NULL REFERENCES vbe44tzkgsjg_task_items(id) ON DELETE CASCADE,
  rule_name       TEXT NOT NULL,              -- 目标规则名（custom_tags.name）
  old_prompt      TEXT NOT NULL DEFAULT '',   -- 优化前的规则 Prompt
  new_prompt      TEXT NOT NULL,              -- 模型给出的新 Prompt
  rationale       TEXT NOT NULL DEFAULT '',   -- 优化理由（给管理员看的说明）
  feedback_digest JSONB NOT NULL DEFAULT '{}'::jsonb,  -- 反馈摘要快照（采纳数/忽略数/修改数/漏标数/案例）
  model_id        TEXT,                       -- 生成提案的模型
  status          TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed','applied','discarded')),
  applied_by      TEXT,
  applied_at      TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vbe44tzkgsjg_prompt_opt_item ON vbe44tzkgsjg_prompt_optimizations(task_item_id);
CREATE INDEX IF NOT EXISTS idx_vbe44tzkgsjg_prompt_opt_status ON vbe44tzkgsjg_prompt_optimizations(status);
