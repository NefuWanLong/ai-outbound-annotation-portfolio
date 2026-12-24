-- 审查「不通过」分类：问题分类不通过 / 标注原因不合理
-- labels 记录当前标注的拒绝分类；label_reviews 记录每次审查动作的拒绝分类（留痕）
ALTER TABLE vbe44tzkgsjg_labels
  ADD COLUMN IF NOT EXISTS reject_type TEXT
  CHECK (reject_type IS NULL OR reject_type IN ('wrong_problem_type', 'unreasonable_reason'));

ALTER TABLE vbe44tzkgsjg_label_reviews
  ADD COLUMN IF NOT EXISTS reject_type TEXT
  CHECK (reject_type IS NULL OR reject_type IN ('wrong_problem_type', 'unreasonable_reason'));
