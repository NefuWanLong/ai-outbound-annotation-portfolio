-- 数据管理：增加「上传时间」字段，记录文件上传（导入）时间
-- 存量数据用 created_at（首次入库时间）回填
ALTER TABLE vbe44tzkgsjg_sessions
  ADD COLUMN IF NOT EXISTS uploaded_at TIMESTAMPTZ;

UPDATE vbe44tzkgsjg_sessions SET uploaded_at = created_at WHERE uploaded_at IS NULL;
