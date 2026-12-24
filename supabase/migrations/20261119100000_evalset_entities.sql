-- ===== 评测集实体化 (20261119100000) =====
-- 评测集数据组织：数据归属到某个评测集（先创建评测集，再把标注数据加入）
-- 支持单条加入 / 批量加入；一条标注数据可出现在多个评测集（多对多）
-- 关联粒度：task_item_id + turn_index（标注保存采用全量替换，label 行 id 会变，
-- 因此评测集成员引用稳定的 (任务项, 轮次) 而不是 label 行 id）

CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_evalsets (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  created_by  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_evalset_items (
  id           SERIAL PRIMARY KEY,
  evalset_id   INTEGER NOT NULL REFERENCES vbe44tzkgsjg_evalsets(id) ON DELETE CASCADE,
  task_item_id INTEGER NOT NULL REFERENCES vbe44tzkgsjg_task_items(id) ON DELETE CASCADE,
  turn_index   INTEGER NOT NULL,
  added_by     TEXT,
  added_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (evalset_id, task_item_id, turn_index)
);

CREATE INDEX IF NOT EXISTS idx_vbe44tzkgsjg_evalset_items_item
  ON vbe44tzkgsjg_evalset_items(task_item_id, turn_index);

-- 存量 in_evalset=true 的标注迁入「默认评测集」（仅首次）
INSERT INTO vbe44tzkgsjg_evalsets (name, description, created_by)
SELECT '默认评测集', '旧版评测集标记自动迁移', 'system'
WHERE NOT EXISTS (SELECT 1 FROM vbe44tzkgsjg_evalsets WHERE name = '默认评测集');

INSERT INTO vbe44tzkgsjg_evalset_items (evalset_id, task_item_id, turn_index, added_by)
SELECT e.id, l.task_item_id, l.turn_index, 'system'
FROM vbe44tzkgsjg_evalsets e
JOIN vbe44tzkgsjg_labels l ON l.in_evalset = TRUE
WHERE e.name = '默认评测集'
ON CONFLICT (evalset_id, task_item_id, turn_index) DO NOTHING;
