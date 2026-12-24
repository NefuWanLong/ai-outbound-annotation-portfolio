-- Prompt 优化提案：同一任务项内每条规则最多允许一条 proposed 提案
-- 背景：模型可能为同一规则输出多条提案，逐条「应用到规则」时会相互覆盖（后者覆盖前者）。
-- 方案：三层约束 —— 元 prompt 只许出一条；解析层按规则名去重；落库层先弃用旧 proposed
--       再写入，并由本迁移的部分唯一索引兜底（applied/discarded 历史记录不受影响）。

-- 1) 清洗历史重复：同一 (task_item_id, rule_name) 的 proposed 只保留最新一条，其余弃用
WITH ranked AS (
  SELECT id,
         ROW_NUMBER() OVER (
           PARTITION BY task_item_id, rule_name
           ORDER BY created_at DESC, id DESC
         ) AS rn
  FROM vbe44tzkgsjg_prompt_optimizations
  WHERE status = 'proposed'
)
UPDATE vbe44tzkgsjg_prompt_optimizations
SET status = 'discarded'
WHERE status = 'proposed'
  AND id IN (SELECT id FROM ranked WHERE rn > 1);

-- 2) 部分唯一索引兜底：并发/重复插入时走 ON CONFLICT 覆盖更新，保证每规则仅一条 proposed
CREATE UNIQUE INDEX IF NOT EXISTS uq_vbe44tzkgsjg_prompt_opt_proposed_uniq
  ON vbe44tzkgsjg_prompt_optimizations (task_item_id, rule_name)
  WHERE status = 'proposed';
