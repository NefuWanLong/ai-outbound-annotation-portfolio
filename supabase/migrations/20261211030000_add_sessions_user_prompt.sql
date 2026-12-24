-- 会话池新增 user_prompt 元数据列（2026-12-11）
-- 背景：已上传数据需要补充 userprompt 字段，但不允许删除重传（已标注数据必须保留）。
-- 方案三：导入 API 升级为「存在即补空」——session_key 已存在时仅在该列为空时补写，
-- 绝不覆盖已有值，不触碰 turns / 标注链路。本迁移只加列，幂等可重复执行。
ALTER TABLE vbe44tzkgsjg_sessions ADD COLUMN IF NOT EXISTS user_prompt TEXT;
