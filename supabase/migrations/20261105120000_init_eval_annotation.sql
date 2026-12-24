-- 离线评测集标注工具 初始化 schema
-- 表前缀 vbe44tzkgsjg_ 防止多项目冲突

-- 成员（轻量身份：管理员/标注员）
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_members (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE,
  role        TEXT NOT NULL DEFAULT 'annotator' CHECK (role IN ('admin', 'annotator')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 会话池（一通电话 = 一个会话）
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_sessions (
  id             SERIAL PRIMARY KEY,
  session_key    TEXT NOT NULL UNIQUE,          -- 用户ID+接通时间 防重复导入
  user_id        TEXT NOT NULL,
  robot_id       TEXT,
  leads_source_id TEXT,
  leads_source   TEXT,
  call_time      TIMESTAMPTZ,
  duration_sec   INTEGER,
  wechat_status  TEXT,
  convert_status TEXT,
  convert_time   TIMESTAMPTZ,
  record_url     TEXT,
  imported_file  TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vbe44tzkgsjg_sessions_user ON vbe44tzkgsjg_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_vbe44tzkgsjg_sessions_time ON vbe44tzkgsjg_sessions(call_time);

-- 会话轮次
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_turns (
  id          SERIAL PRIMARY KEY,
  session_id  INTEGER NOT NULL REFERENCES vbe44tzkgsjg_sessions(id) ON DELETE CASCADE,
  turn_index  INTEGER NOT NULL,
  role        TEXT NOT NULL CHECK (role IN ('assistant', 'user')),
  text        TEXT NOT NULL,
  flags       JSONB NOT NULL DEFAULT '[]'::jsonb,   -- ["wait","interrupted","silence"]
  wait_ms     INTEGER,
  UNIQUE (session_id, turn_index)
);

CREATE INDEX IF NOT EXISTS idx_vbe44tzkgsjg_turns_session ON vbe44tzkgsjg_turns(session_id);

-- 任务
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_tasks (
  id          SERIAL PRIMARY KEY,
  title       TEXT NOT NULL,
  deadline    TIMESTAMPTZ,
  per_day     INTEGER NOT NULL DEFAULT 5,           -- 每人每日配额（展示用）
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 任务项（任务 x 会话 x 指派人）
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_task_items (
  id          SERIAL PRIMARY KEY,
  task_id     INTEGER NOT NULL REFERENCES vbe44tzkgsjg_tasks(id) ON DELETE CASCADE,
  session_id  INTEGER NOT NULL REFERENCES vbe44tzkgsjg_sessions(id) ON DELETE CASCADE,
  assignee    TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending', 'in_progress', 'pending_review', 'approved', 'rejected')),
  reject_note TEXT,
  submitted_at TIMESTAMPTZ,
  reviewed_at  TIMESTAMPTZ,
  reviewed_by  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (task_id, session_id, assignee)
);

-- 防冲突：同一会话同一任务只派给一个人（DB 层兜底）
CREATE UNIQUE INDEX IF NOT EXISTS uniq_vbe44tzkgsjg_taskitem_session
  ON vbe44tzkgsjg_task_items(task_id, session_id);

CREATE INDEX IF NOT EXISTS idx_vbe44tzkgsjg_taskitems_assignee ON vbe44tzkgsjg_task_items(assignee, status);

-- 标注（一条标注 = 某任务项会话的某轮次）
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_labels (
  id                SERIAL PRIMARY KEY,
  task_item_id      INTEGER NOT NULL REFERENCES vbe44tzkgsjg_task_items(id) ON DELETE CASCADE,
  session_id        INTEGER NOT NULL REFERENCES vbe44tzkgsjg_sessions(id) ON DELETE CASCADE,
  turn_index        INTEGER NOT NULL,
  speaker           TEXT NOT NULL,                  -- assistant / user（标注对象）
  problem_types     JSONB NOT NULL DEFAULT '[]'::jsonb,
  severity          TEXT NOT NULL DEFAULT '中' CHECK (severity IN ('低', '中', '高')),
  comment           TEXT,
  expected_behavior TEXT,
  context_range     JSONB NOT NULL DEFAULT '{"mode":"full"}'::jsonb,  -- {"mode":"full"} | {"mode":"last_n","n":5}
  context           JSONB NOT NULL DEFAULT '[]'::jsonb,
  annotator         TEXT NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (task_item_id, turn_index)
);

CREATE INDEX IF NOT EXISTS idx_vbe44tzkgsjg_labels_session ON vbe44tzkgsjg_labels(session_id);

-- 自定义问题标签
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_custom_tags (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 预置标签管理员的 seed 放应用层（保证幂等）
