-- AI 外呼场景知识库：问题-答案对，供 AI 预标注作为模型参考。
-- 契约约束：只增（CREATE TABLE IF NOT EXISTS + ADD COLUMN IF NOT EXISTS）、
-- 不删不改任何已有对象、无级联、无种子数据；可随应用启动安全重放。
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_knowledge_entries (
  id          bigserial PRIMARY KEY,
  question    text NOT NULL,
  answer      text NOT NULL,
  tags        text[] NOT NULL DEFAULT '{}',
  enabled     boolean NOT NULL DEFAULT true,
  created_by  text NOT NULL DEFAULT '',
  updated_by  text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE vbe44tzkgsjg_knowledge_entries
  ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}';

CREATE INDEX IF NOT EXISTS vbe44tzkgsjg_knowledge_entries_enabled_idx
  ON vbe44tzkgsjg_knowledge_entries(enabled, id);
