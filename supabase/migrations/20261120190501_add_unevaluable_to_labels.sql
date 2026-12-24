-- 「不好评测」标记：样本本身的评测难度（通话数据异常、需文本外信息判定等），
-- 与审查「通过/拒绝」正交。打在标注行（labels）上，随评测集导出传给下游评测平台。
ALTER TABLE vbe44tzkgsjg_labels
  ADD COLUMN IF NOT EXISTS unevaluable BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS unevaluable_reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS unevaluable_note TEXT;

CREATE INDEX IF NOT EXISTS idx_vbe44tzkgsjg_labels_unevaluable
  ON vbe44tzkgsjg_labels(unevaluable) WHERE unevaluable = TRUE;
