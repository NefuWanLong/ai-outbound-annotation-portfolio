-- AI 标注模型可配置化：settings 表存全局配置（KV）
-- 当前键：ai_annotation_model = 平台网关注册的模型 ID（如 model-glm-5.3-flash）
-- 为空时回退 agents/annotation-agent.json 的 modelId 别名（sonnet → env 映射）

CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
