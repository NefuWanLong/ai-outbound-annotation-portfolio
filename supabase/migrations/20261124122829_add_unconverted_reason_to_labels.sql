-- 「未转化根本原因」标注：记录该轮标注对应的未转化环节（单选）+ 备注。
-- 环节为漏斗阶段：加微信 / 搜小程序 / 支付；未填写时为 NULL。
ALTER TABLE vbe44tzkgsjg_labels
  ADD COLUMN IF NOT EXISTS unconverted_stage TEXT
    CHECK (unconverted_stage IS NULL OR unconverted_stage IN ('加微信', '搜小程序', '支付')),
  ADD COLUMN IF NOT EXISTS unconverted_note TEXT;
