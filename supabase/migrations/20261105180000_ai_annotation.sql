-- AI 标注工作流：规则级 Prompt 配置 + AI 预标注结果存储
-- 1) 标注规则（问题类型）增加 AI prompt 与启用开关
--    prompt 为该规则的 AI 判定提示词（拼入系统提示），enabled 控制 AI 是否启用该规则
-- 2) ai_labels 存 AI 预标注结果：状态机 suggested(待人工审) → accepted(采纳) / dismissed(拒绝)
--    采纳后人工可在标注台继续编辑（走既有 labels 表，ai_label_id 溯源）

ALTER TABLE vbe44tzkgsjg_custom_tags
  ADD COLUMN IF NOT EXISTS prompt TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS ai_enabled BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_ai_labels (
  id            SERIAL PRIMARY KEY,
  task_item_id  INTEGER NOT NULL REFERENCES vbe44tzkgsjg_task_items(id) ON DELETE CASCADE,
  session_id    INTEGER NOT NULL,
  turn_index    INTEGER NOT NULL,
  speaker       TEXT NOT NULL DEFAULT 'assistant',
  problem_types TEXT[] NOT NULL DEFAULT '{}',
  severity      TEXT NOT NULL DEFAULT '中',
  comment       TEXT,                 -- AI 给出的问题说明
  model_id      TEXT,                 -- 生成该结果的模型
  status        TEXT NOT NULL DEFAULT 'suggested' CHECK (status IN ('suggested','accepted','dismissed')),
  reviewed_by   TEXT,
  reviewed_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (task_item_id, turn_index)
);

CREATE INDEX IF NOT EXISTS idx_vbe44tzkgsjg_ai_labels_item ON vbe44tzkgsjg_ai_labels(task_item_id);
