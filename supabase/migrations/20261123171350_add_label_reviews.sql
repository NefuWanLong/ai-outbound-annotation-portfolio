-- 审查留痕：每一次审查（通过/拒绝/漏标补标）都追加一条记录，支持「多人审查」标识。
--
-- 关键设计：以 (task_item_id, turn_index) 为稳定业务键，而非 labels.id ——
-- 因为 labels 在「标注保存/审查保存」时是 DELETE + 重新 INSERT 的，label id 会变；
-- 若用外键关联 labels.id 并 ON DELETE CASCADE，审查历史会在每次保存时被误清空。
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_label_reviews (
  id            SERIAL PRIMARY KEY,
  task_item_id  INTEGER NOT NULL REFERENCES vbe44tzkgsjg_task_items(id) ON DELETE CASCADE,
  turn_index    INTEGER NOT NULL,
  reviewer      TEXT NOT NULL,
  decision      TEXT NOT NULL CHECK (decision IN ('approved', 'rejected', 'missed')),
  reason        TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vbe44tzkgsjg_label_reviews_item_turn
  ON vbe44tzkgsjg_label_reviews(task_item_id, turn_index, id);

-- 回填既有审查记录：每条已审查标注生成一条历史（漏标映射为 missed）。
-- 幂等：该轮已存在任何审查记录时跳过（本表创建前为空，首次执行全量回填）。
INSERT INTO vbe44tzkgsjg_label_reviews (task_item_id, turn_index, reviewer, decision, reason, created_at)
SELECT l.task_item_id, l.turn_index, l.reviewed_by,
       CASE WHEN l.missed THEN 'missed' ELSE l.review_decision END,
       l.review_reason, l.reviewed_at
FROM vbe44tzkgsjg_labels l
WHERE l.review_decision IS NOT NULL AND l.reviewed_by IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM vbe44tzkgsjg_label_reviews r
    WHERE r.task_item_id = l.task_item_id AND r.turn_index = l.turn_index
  );
