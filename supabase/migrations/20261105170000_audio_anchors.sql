-- 音频附件 + 轮次音频起点锚点
-- sessions：一通电话一个录音文件，存 Supabase Storage 公开 URL
-- turns：start_sec 为该轮在音频中的起始秒数（校准模式下人工标记，团队共享）

ALTER TABLE vbe44tzkgsjg_sessions
  ADD COLUMN IF NOT EXISTS audio_url TEXT,
  ADD COLUMN IF NOT EXISTS audio_name TEXT,
  ADD COLUMN IF NOT EXISTS audio_uploaded_at TIMESTAMPTZ;

ALTER TABLE vbe44tzkgsjg_turns
  ADD COLUMN IF NOT EXISTS start_sec REAL;
