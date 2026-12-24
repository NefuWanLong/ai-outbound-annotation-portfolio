-- 审查模式（替代原验收台）：
-- 1) 标注级审查：逐条通过/拒绝（拒绝必须给理由），支持新增漏标标记
-- 2) 任务项级审查状态：unaudited（未审查）/ audited（已审查）
-- 3) 评测集：加入评测集的标注带标记（与「审查通过」路径产出的样本区分）

-- 标注表：审查相关字段
ALTER TABLE vbe44tzkgsjg_labels
  ADD COLUMN IF NOT EXISTS review_decision TEXT CHECK (review_decision IN ('approved', 'rejected')),
  ADD COLUMN IF NOT EXISTS review_reason TEXT,
  ADD COLUMN IF NOT EXISTS reviewed_by TEXT,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  -- 漏标标记：审查人认为该处应标注但标注员漏标；missed_from = 漏标问题来源的标注 id（可空）
  ADD COLUMN IF NOT EXISTS missed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS missed_from INTEGER,
  -- 评测集标记：该条标注已被显式加入评测集（含工作台「加入评测集」或审查通过自动入库）
  ADD COLUMN IF NOT EXISTS in_evalset BOOLEAN NOT NULL DEFAULT FALSE,
  -- 漏标标注的补充上下文同正式标注；来源标注 id（missed_from 已有）

  -- 审查撤销原因/备注（通过后可补理由，可空）
  ADD COLUMN IF NOT EXISTS review_note TEXT;

CREATE INDEX IF NOT EXISTS idx_vbe44tzkgsjg_labels_review
  ON vbe44tzkgsjg_labels(task_item_id, review_decision);
CREATE INDEX IF NOT EXISTS idx_vbe44tzkgsjg_labels_evalset
  ON vbe44tzkgsjg_labels(in_evalset) WHERE in_evalset = TRUE;

-- 任务项表：审查状态 + 审查人/时间
ALTER TABLE vbe44tzkgsjg_task_items
  ADD COLUMN IF NOT EXISTS audit_status TEXT NOT NULL DEFAULT 'unaudited'
    CHECK (audit_status IN ('unaudited', 'audited')),
  ADD COLUMN IF NOT EXISTS audited_by TEXT,
  ADD COLUMN IF NOT EXISTS audited_at TIMESTAMPTZ;

-- 历史数据迁移：已验收通过（approved）的旧数据视为已审查
UPDATE vbe44tzkgsjg_task_items SET audit_status = 'audited', audited_at = reviewed_at
WHERE status = 'approved' AND audit_status = 'unaudited';
-- 历史 approved 标注视为已通过且已入评测集
UPDATE vbe44tzkgsjg_labels l SET review_decision = 'approved', in_evalset = TRUE,
  reviewed_at = i.reviewed_at, reviewed_by = i.reviewed_by
FROM vbe44tzkgsjg_task_items i
WHERE l.task_item_id = i.id AND i.status = 'approved' AND l.review_decision IS NULL;

-- 全量 schema 同步（full-schema.sql 由后续步骤更新）
