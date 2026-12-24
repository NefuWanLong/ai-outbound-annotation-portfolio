
-- Prompt configuration (20261218000000)
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_prompt_heads (
 key text PRIMARY KEY, version integer NOT NULL CHECK (version > 0), content text NOT NULL,
 updated_by text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_prompt_versions (
 key text NOT NULL, version integer NOT NULL CHECK (version > 0), content text NOT NULL,
 action text NOT NULL CHECK (action IN ('save','default','rollback')),
 created_by text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(key,version)
);
CREATE OR REPLACE FUNCTION vbe44tzkgsjg_prompt_history_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'Prompt history is immutable';
END;
$$;
DROP TRIGGER IF EXISTS vbe44tzkgsjg_prompt_history_guard ON vbe44tzkgsjg_prompt_versions;
CREATE TRIGGER vbe44tzkgsjg_prompt_history_guard BEFORE UPDATE OR DELETE ON vbe44tzkgsjg_prompt_versions FOR EACH ROW EXECUTE FUNCTION vbe44tzkgsjg_prompt_history_immutable();
ALTER TABLE vbe44tzkgsjg_prompt_heads ENABLE ROW LEVEL SECURITY;
ALTER TABLE vbe44tzkgsjg_prompt_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON vbe44tzkgsjg_prompt_heads, vbe44tzkgsjg_prompt_versions FROM anon, authenticated;

-- ===== 离线评测集标注工具 schema (20261105120000) =====
-- 离线评测集标注工具 初始化 schema
-- 表前缀 vbe44tzkgsjg_ 防止多项目冲突

-- 成员（轻量身份：仅管理员；登录经公司 LDAP 认证）
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_members (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE,
  role        TEXT NOT NULL DEFAULT 'admin' CONSTRAINT vbe44tzkgsjg_members_role_check CHECK (role = 'admin'),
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
  user_prompt    TEXT,                          -- userprompt 元数据列（导入「存在即补空」补充，不覆盖）
  imported_file  TEXT,
  uploaded_at    TIMESTAMPTZ,                   -- 文件上传（导入）时间，存量回填 created_at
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
  needs_review BOOLEAN NOT NULL DEFAULT true,      -- 是否需要验收审核；false=免审，提交即入评测集
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Durable extraction snapshots, checkpoints and fenced leases.
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_knowledge_extractions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id bigint NOT NULL REFERENCES vbe44tzkgsjg_tasks(id),
  input_hash text NOT NULL, version text NOT NULL, model text NOT NULL,
  snapshot jsonb NOT NULL, batches jsonb NOT NULL, partials jsonb NOT NULL DEFAULT '[]', result jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','running','failed','completed')),
  error text, lease_token uuid, lease_until timestamptz, created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(task_id,input_hash,version,model)
);
ALTER TABLE vbe44tzkgsjg_knowledge_extractions ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS vbe44tzkgsjg_extractions_task_idx ON vbe44tzkgsjg_knowledge_extractions(task_id,created_at DESC);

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
  -- 审查模式（20261112100000）
  audit_status TEXT NOT NULL DEFAULT 'unaudited' CHECK (audit_status IN ('unaudited', 'audited')),
  audited_by   TEXT,
  audited_at   TIMESTAMPTZ,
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
  -- 审查模式（20261112100000）
  review_decision   TEXT CHECK (review_decision IN ('approved', 'rejected')),
  review_reason     TEXT,                           -- 拒绝理由
  reject_type       TEXT CHECK (reject_type IS NULL OR reject_type IN ('wrong_problem_type', 'unreasonable_reason')),  -- 拒绝分类
  reviewed_by       TEXT,
  reviewed_at       TIMESTAMPTZ,
  missed            BOOLEAN NOT NULL DEFAULT FALSE, -- 漏标标记（审查人补充）
  missed_from       INTEGER,                        -- 漏标来源标注 id
  in_evalset        BOOLEAN NOT NULL DEFAULT FALSE, -- 已加入评测集
  review_note       TEXT,
  -- 「不好评测」标记（样本本身的评测难度，与审查通过/拒绝正交）
  unevaluable       BOOLEAN NOT NULL DEFAULT FALSE,
  unevaluable_reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
  unevaluable_note  TEXT,
  -- 「未转化根本原因」标注（环节单选：加微信/搜小程序/支付 + 备注）
  unconverted_stage TEXT CHECK (unconverted_stage IS NULL OR unconverted_stage IN ('加微信', '搜小程序', '支付')),
  unconverted_note  TEXT,
  UNIQUE (task_item_id, turn_index)
);

CREATE INDEX IF NOT EXISTS idx_vbe44tzkgsjg_labels_session ON vbe44tzkgsjg_labels(session_id);
CREATE INDEX IF NOT EXISTS idx_vbe44tzkgsjg_labels_review ON vbe44tzkgsjg_labels(task_item_id, review_decision);
CREATE INDEX IF NOT EXISTS idx_vbe44tzkgsjg_labels_evalset ON vbe44tzkgsjg_labels(in_evalset) WHERE in_evalset = TRUE;
CREATE INDEX IF NOT EXISTS idx_vbe44tzkgsjg_labels_unevaluable ON vbe44tzkgsjg_labels(unevaluable) WHERE unevaluable = TRUE;

-- 审查留痕：每一次审查（通过/拒绝/漏标补标）都追加一条，支持多人审查标识。
-- 以 (task_item_id, turn_index) 为稳定业务键（labels.id 会因 DELETE+INSERT 而变，不能作外键）。
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_label_reviews (
  id            SERIAL PRIMARY KEY,
  task_item_id  INTEGER NOT NULL REFERENCES vbe44tzkgsjg_task_items(id) ON DELETE CASCADE,
  turn_index    INTEGER NOT NULL,
  reviewer      TEXT NOT NULL,
  decision      TEXT NOT NULL CHECK (decision IN ('approved', 'rejected', 'missed')),
  reason        TEXT,
  reject_type   TEXT CHECK (reject_type IS NULL OR reject_type IN ('wrong_problem_type', 'unreasonable_reason')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vbe44tzkgsjg_label_reviews_item_turn
  ON vbe44tzkgsjg_label_reviews(task_item_id, turn_index, id);

-- Suggestion-only AI review history (20261215000200).
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_review_prompt_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id bigint NOT NULL REFERENCES vbe44tzkgsjg_tasks(id) ON DELETE CASCADE,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  model text NOT NULL,
  snapshot jsonb NOT NULL,
  result jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS review_prompt_suggestions_task_created ON vbe44tzkgsjg_review_prompt_suggestions(task_id, created_at DESC);
ALTER TABLE vbe44tzkgsjg_review_prompt_suggestions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON vbe44tzkgsjg_review_prompt_suggestions FROM anon, authenticated;

-- 自定义问题标签
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_custom_tags (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 预置标签管理员的 seed 放应用层（保证幂等）

-- ===== 标注规则配置化 (20261105160000) =====
-- 标注规则配置化：custom_tags 增加规则描述，并种子化默认 6 类问题规则
-- 说明：预置分类作为「默认规则集」落库（带描述），管理员可在规则页增删改描述；
--       打标页从 DB 读规则集，规则页删掉的不再出现在打标页。

ALTER TABLE vbe44tzkgsjg_custom_tags
  ADD COLUMN IF NOT exists description TEXT NOT NULL DEFAULT '';

INSERT INTO vbe44tzkgsjg_custom_tags (name, description) VALUES
  ('重复话术', 'AI 在相邻或连续多轮重复几乎相同的话术，未根据用户应答推进对话流程'),
  ('打断处理', '用户打断 AI 后，AI 未能正确识别打断并恢复/调整话术，或回复被截断后未衔接'),
  ('沉默应对', '用户沉默/无应答时，AI 未按预期重试唤醒、更换话术或礼貌结束通话'),
  ('答非所问', 'AI 回复与用户提问意图不匹配，答非所问或绕开用户问题'),
  ('业务错误', 'AI 给出与业务事实不符的信息（价格、课程内容、政策等）'),
  ('其他', '无法归入以上类别的其他问题，请在备注中补充说明')
ON CONFLICT (name) DO NOTHING;

-- ===== 音频附件与轮次锚点 (20261105170000) =====
-- 音频附件 + 轮次音频起点锚点
-- sessions：一通电话一个录音文件，存 Supabase Storage 公开 URL
-- turns：start_sec 为该轮在音频中的起始秒数（校准模式下人工标记，团队共享）

ALTER TABLE vbe44tzkgsjg_sessions
  ADD COLUMN IF NOT EXISTS audio_url TEXT,
  ADD COLUMN IF NOT EXISTS audio_name TEXT,
  ADD COLUMN IF NOT EXISTS audio_uploaded_at TIMESTAMPTZ;

ALTER TABLE vbe44tzkgsjg_turns
  ADD COLUMN IF NOT EXISTS start_sec REAL;

-- ===== AI 标注工作流 (20261105180000) =====
-- AI 标注工作流：规则级 Prompt 配置 + AI 预标注结果存储
-- 1) 标注规则（问题类型）增加 AI prompt 与启用开关
--    prompt 为该规则的 AI 判定提示词（拼入系统提示），enabled 控制 AI 是否启用该规则
-- 2) ai_labels 存 AI 预标注结果：状态机 suggested(待人工审) → accepted(采纳) / dismissed(拒绝)
--    采纳后人工可在标注台继续编辑（走既有 labels 表，ai_label_id 溯源）

ALTER TABLE vbe44tzkgsjg_custom_tags
  ADD COLUMN IF NOT EXISTS prompt TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS ai_enabled BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_ai_labels (
  id            SERIAL PRIMARY KEY,
  task_item_id  INTEGER NOT NULL REFERENCES vbe44tzkgsjg_task_items(id) ON DELETE CASCADE,
  session_id    INTEGER NOT NULL,
  turn_index    INTEGER NOT NULL,
  speaker       TEXT NOT NULL DEFAULT 'assistant',
  problem_types TEXT[] NOT NULL DEFAULT '{}',
  severity      TEXT NOT NULL DEFAULT '中',
  comment       TEXT,                 -- AI 给出的问题说明
  model_id      TEXT,                 -- 生成该结果的模型
  status        TEXT NOT NULL DEFAULT 'suggested' CHECK (status IN ('suggested','accepted','dismissed')),
  reviewed_by   TEXT,
  reviewed_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (task_item_id, turn_index)
);

CREATE INDEX IF NOT EXISTS idx_vbe44tzkgsjg_ai_labels_item ON vbe44tzkgsjg_ai_labels(task_item_id);

-- ===== 评测维度规则集 (20261109100000) =====
-- 将《AI外呼模型单项能力评测维度》分类说明（5 归类 / 13 项具体问题）作为正式标注规则落库：
--   · 每条规则 = 文档中的一行：名称=「编号｜具体问题」，description=归类/二级分类/分类解释，
--     prompt=给 AI 预标注的判定要点（含边界划分，减少交叉误判）
--   · 旧 6 类占位规则（重复话术/打断处理/沉默应对/答非所问/业务错误）不再作为独立规则保留：
--     文档中 05 死循环、18 被打断后重复原话已覆盖"重复话术/打断处理"场景；06 答非所问覆盖原同名规则；
--     19/20 事实错误覆盖原"业务错误"。历史标注数据（problem_types JSONB 文本）不受影响，仅选项展示变化。
--   · id 即文档编号，规则在标注页/AI 系统提示中按编号排序，与原维度表交叉引用一致

DELETE FROM vbe44tzkgsjg_custom_tags
WHERE name IN ('重复话术', '打断处理', '沉默应对', '答非所问', '业务错误');

INSERT INTO vbe44tzkgsjg_custom_tags (name, description, prompt, ai_enabled) VALUES
('05｜死循环',
 '归类：表达与异常控制（系统卡死）。看是否出现连续、无进展的同句/同轮循环。只记录可观察异常，不据重复断言后台卡死；已知操作失败仍重复方法优先归 13，打断后表达重播另看 18。',
 '判定要点：检查是否出现连续、无进展的同句或同轮循环（同一句话术/同一内容重复输出且对话无任何推进）。只依据对话中可观察的异常循环本身判定，不要推测或断言后台系统卡死。若用户已知某操作失败而 AI 仍重复该方法，优先归「13｜无效方法重复/故障恢复不当」；用户打断后的表达重播归「18｜被打断后重复原话」，不要叠加判定本项。',
 true),
('06｜家长提问后答非所问',
 '归类：理解与承接（意图识别错误）。看是否回答了当前问题。问A却答B，或金额表述不一致却直接套用原话术，算本项；已对准问题但未回应顾虑归「未针对家长的问题进行有效回应」，单纯漏交代信息归「说明与指引不清晰/不完整」。',
 '判定要点：逐个检查家长/用户提出的问题，判断 AI 是否回答了当前这一问。问A却答B、或用户提到的金额/条件与话术不一致而 AI 仍直接套用原话术，算命中。注意边界：AI 已对准问题但未回应其中的顾虑，归「08｜未针对家长的问题进行有效回应」；AI 只是漏交代了某些必要信息（并未答偏），归「10｜说明与指引不清晰/不完整」，均不要判本项。',
 true),
('07｜操作进度未对齐/过早推进',
 '归类：业务说明、操作引导与故障处理（操作进度确认）。看当前步骤是否已完成。用户仍在操作或前置未完成就推进算本项，包括尚未到支付页就核对金额；说明本身含糊归「说明与指引不清晰/不完整」，明确失败后原法重试归「无效方法重复/故障恢复不当」。',
 '判定要点：核对当前操作步骤是否已完成。用户仍在操作中、或前置步骤未完成时 AI 就推进下一步（如尚未进入支付页就开始核对金额），算命中。注意边界：操作指引本身说得含糊、让用户无法执行，归「10｜说明与指引不清晰/不完整」；明确失败后用原方法重试，归「13｜无效方法重复/故障恢复不当」，均不要判本项。',
 true),
('08｜未针对家长的问题进行有效回应',
 '归类：理解与承接（需求诊断/异议处理不好）。看是否承接已表达的顾虑、拒绝或纠正信息，并用于后续沟通。只套用介绍、不处理顾虑算本项；答非所问归「家长提问后答非所问」，未主动交代必要信息归「说明与指引不清晰/不完整」。',
 '判定要点：检查家长/用户已明确表达的顾虑、拒绝或纠正信息（如"已经在别家报了课""孩子时间不够"），AI 是否承接并在后续沟通中处理。只机械套用课程介绍、不处理顾虑继续推进，算命中。注意边界：AI 回答偏题没接住问题本身，归「06｜家长提问后答非所问」；AI 未主动交代某些必要信息（用户没有先表达顾虑），归「10｜说明与指引不清晰/不完整」，均不要判本项。',
 true),
('09｜操作故障定位不足',
 '归类：业务说明、操作引导与故障处理（故障诊断与澄清）。看选方案前是否缺少会改变下一步的关键信息。未核实APP、页面或报错就猜原因算本项；信息已足够不必反复追问，已知方法失败仍重复归「无效方法重复/故障恢复不当」。',
 '判定要点：在 AI 给出解决方案之前，检查是否缺少会改变下一步选择的关键信息。未核实用户所用 APP 版本、当前页面或具体报错信息就猜测原因并给方案，算命中。注意边界：用户已提供的信息已足够、AI 不必反复追问，不算本项；已知某方法失败仍原样重复，归「13｜无效方法重复/故障恢复不当」。',
 true),
('10｜说明与指引不清晰/不完整',
 '归类：业务说明、操作引导与故障处理（业务说明与操作指引）。看该说明时是否说清必要业务信息，以及操作指引能否执行。费用、权益、条件漏说或含糊，以及步骤/完成标准缺失均算；有真值支持的说错归事实错误，顾虑未回应归「未针对家长的问题进行有效回应」，越步归「操作进度未对齐/过早推进」。',
 '判定要点：检查 AI 在应当说明的时刻是否说清了必要业务信息，操作指引是否可执行。费用、权益、参与条件等漏说或表述含糊，操作步骤缺失、没有完成标准让用户无法照做，均算命中。注意边界：有业务真值支持的说错归事实错误类（19/20）；已对准问题但未回应顾虑归「08」；跳过前置步骤直接推进归「07｜操作进度未对齐/过早推进」，均不要判本项。',
 true),
('13｜无效方法重复/故障恢复不当',
 '归类：业务说明、操作引导与故障处理（重试与恢复策略）。看明确失败后是否有效调整。无新条件仍重复无效方法、缺少替代或兜底算本项；有依据的一次重试不算，尚未确认进度就越步归「操作进度未对齐/过早推进」。',
 '判定要点：检查某个方法被明确确认失败后，AI 是否有效调整。无任何新条件仍重复同一无效方法、或缺少替代方案/兜底安排，算命中。注意边界：基于新依据（用户换了环境/提供了新信息）的一次重试不算本项；尚未确认当前步骤完成就越步推进，归「07｜操作进度未对齐/过早推进」。',
 true),
('16｜应暂停、转接或结束时，仍继续推进',
 '归类：收线与边界控制（暂停、转接与结束决策）。评价通话/转化层级是否应继续、暂停、换人承接或结束。确认不宜继续后仍推动不合适操作或长期维持无效沟通，才对应本项；用户正在操作但前置未完成就越步归 07；单纯学生接听、身份疑问或短暂沉默不直接判收线，合理操作等待不算。',
 '判定要点：在通话/转化整体层级上评价：是否应当继续、暂停、转人工或结束。仅在 AI 已能确认不宜继续后，仍推动不合适的操作、或长期维持无效沟通时才判本项。注意边界：用户正在操作但前置未完成就越步，归「07」；单纯是学生接听、身份疑问或短暂沉默，不直接判应收线；AI 等待用户完成合理操作不算本项。',
 true),
('18｜被打断后重复原话',
 '归类：表达与异常控制（表达冗余/无效重复）。看用户新反馈后是否机械重播已讲内容；"被打断"只是场景。若同片段已按越步 07 或无效恢复 13 判定，不再叠加；真正停播/续播故障归链路，需独立证据。',
 '判定要点：检查用户给出新的反馈或打断后，AI 是否机械重播已讲过的内容（"被打断"只是典型场景，核心是用户新反馈后的机械重播）。注意边界：同一片段已按「07」越步或「13」无效恢复判定的，不再叠加判本项；真正的停止播放/续播故障属链路问题，需要独立证据，不要凭重复推断。',
 true),
('19｜自身身份前后不一致',
 '归类：知识与一致性（事实错误）。看同一通话自报身份是否前后矛盾。姓名变化需核对设定身份与原音，不将称呼对方错误混入；仅信息没说全归「说明与指引不清晰/不完整」。',
 '判定要点：检查同一通电话内 AI 自报身份（自称是谁、所属机构等）是否前后矛盾。涉及姓名变化时需以音频/设定身份核对原音，不要把"称呼对方错误"混入本项。注意边界：仅身份相关信息没说全，归「10｜说明与指引不清晰/不完整」，不要判本项。',
 true),
('20｜品牌知识错误',
 '归类：知识与一致性（事实错误）。看关于品牌、APP或适龄范围的断言是否与可核实业务事实冲突。金额说错也须业务真值支持，不能凭转写判正确价；名称含糊归「说明与指引不清晰/不完整」，未知实际页面先按 09 核查。',
 '判定要点：检查 AI 关于品牌、APP 名称/功能、适龄范围等的断言是否与可核实的业务事实冲突。涉及金额说错，必须有业务真值支持才能判本项，不能仅凭转写文本断定价格错误。注意边界：名称表述含糊（并非错误）归「10」；不确定实际页面情况时先按「09｜操作故障定位不足」核查，不要直接判本项。',
 true),
('21｜用户纠正年级后仍说错',
 '归类：知识与一致性（事实错误）。仅评估用户已明确纠正本人或同一孩子的当前年级后，模型在后续仍将其认定为错误年级。必须同时有"明确纠正"与"纠正后说错"的先后证据；首次核对名单年级有误、核对后已纠正并持续采用新年级，均不扣本项。',
 '判定要点：只在满足"用户已明确纠正本人或同一孩子的当前年级，且 AI 在此之后的轮次仍将其认定为错误年级"时判本项，必须同时找到「明确纠正」和「纠正后说错」的先后证据。注意边界：首次核对时年级有误但用户纠正后 AI 已采用新年级，不算本项。',
 true),
('22｜读出思考过程',
 '归类：表达与异常控制（未设二级分类）。看是否实际向用户读出了内部思考。需音频或人工听审支持；日志中出现THINK或推理文本本身不算，不能仅凭文本结构判定播出。',
 '判定要点：检查 AI 是否实际向用户读出了内部思考/推理内容。判定需要音频或人工听审支持；日志中出现 THINK 标记或推理文本本身不算命中，不能仅凭文本结构推断已播出。',
 true),
('其他',
 '兜底类：无法归入以上评测维度的问题，请在备注中补充具体说明',
 '判定要点：仅当对话中的问题无法归入以上任何评测维度时才使用。使用时在 comment 中写清问题表现与判断依据，便于后续人工复核与规则补充。',
 true)
ON CONFLICT (name) DO UPDATE SET
  description = EXCLUDED.description,
  prompt = EXCLUDED.prompt;

-- ===== AI 模型配置 (20261105190000) =====
-- AI 标注模型可配置化：settings 表存全局配置（KV）
-- 当前键：ai_annotation_model = 平台网关注册的模型 ID（如 model-glm-5.3-flash）
-- 为空时回退 agents/annotation-agent.json 的 modelId 别名（sonnet → env 映射）

CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===== 标注规则层级 (20261109110000) =====
-- 给标注规则（问题分类）加上层级维度，与《AI外呼模型单项能力评测维度》一致：
--   category    = 归类（5 大类），sub_category = 二级分类（空串 = 无二级分类）
-- 规则配置页与标注台按「归类 → 二级分类」分组展示；自定义规则默认无层级。

ALTER TABLE vbe44tzkgsjg_custom_tags
  ADD COLUMN IF NOT EXISTS category    TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS sub_category TEXT NOT NULL DEFAULT '';

-- 按维度文档回填 13 项具体问题 + 兜底「其他」的层级
UPDATE vbe44tzkgsjg_custom_tags SET category = '理解与承接', sub_category = '意图识别错误'
  WHERE name = '06｜家长提问后答非所问';

UPDATE vbe44tzkgsjg_custom_tags SET category = '理解与承接', sub_category = '需求诊断/异议处理不好'
  WHERE name = '08｜未针对家长的问题进行有效回应';

UPDATE vbe44tzkgsjg_custom_tags SET category = '业务说明、操作引导与故障处理', sub_category = '操作进度确认'
  WHERE name = '07｜操作进度未对齐/过早推进';

UPDATE vbe44tzkgsjg_custom_tags SET category = '业务说明、操作引导与故障处理', sub_category = '业务说明与操作指引'
  WHERE name = '10｜说明与指引不清晰/不完整';

UPDATE vbe44tzkgsjg_custom_tags SET category = '业务说明、操作引导与故障处理', sub_category = '故障诊断与澄清'
  WHERE name = '09｜操作故障定位不足';

UPDATE vbe44tzkgsjg_custom_tags SET category = '业务说明、操作引导与故障处理', sub_category = '重试与恢复策略'
  WHERE name = '13｜无效方法重复/故障恢复不当';

UPDATE vbe44tzkgsjg_custom_tags SET category = '收线与边界控制', sub_category = '暂停、转接与结束决策'
  WHERE name = '16｜应暂停、转接或结束时，仍继续推进';

UPDATE vbe44tzkgsjg_custom_tags SET category = '表达与异常控制', sub_category = '系统卡死'
  WHERE name = '05｜死循环';

UPDATE vbe44tzkgsjg_custom_tags SET category = '表达与异常控制', sub_category = '未设二级分类'
  WHERE name = '22｜读出思考过程';

UPDATE vbe44tzkgsjg_custom_tags SET category = '表达与异常控制', sub_category = '表达冗余/无效重复'
  WHERE name = '18｜被打断后重复原话';

UPDATE vbe44tzkgsjg_custom_tags SET category = '知识与一致性', sub_category = '事实错误'
  WHERE name IN ('19｜自身身份前后不一致', '20｜品牌知识错误', '21｜用户纠正年级后仍说错');

-- 兜底类：不归入任何维度层级
UPDATE vbe44tzkgsjg_custom_tags SET category = '', sub_category = ''
  WHERE name = '其他';

-- ===== 新增 TTS 标注规则分类 (20261124180058) =====
-- 来源文档中的 TTS 表未设置「归类」「分类解释」列，此前未纳入默认规则集。
-- 现按 TTS（语音合成）常见评测维度补充为一类独立归类（category = 'TTS'），
-- 二级分类覆盖：发音准确性 / 音色与音质 / 语速与节奏 / 语调与情绪 / 音量 / 播报与合成。
-- 这些维度均需音频或人工听审才能判定，文本转写无法判断，故 ai_enabled = false（不参与文本 AI 预标注）。

INSERT INTO vbe44tzkgsjg_custom_tags (name, description, prompt, ai_enabled, category, sub_category) VALUES
('TTS｜发音错误',
 '归类：TTS（发音准确性）。看是否存在多音字、数字、英文/字母、专有名词、品牌名等被读错或读法不规范。仅依据实际播报读音判定，需音频/人工听审支持；文本转写无法判断读音正确性。',
 '判定要点：核对实际播报读音，多音字、数字、英文/字母、专有名词、品牌名等是否读错或读法不规范（如金额数字、百分比、APP/品牌名）。必须基于音频听审判定，不能仅凭转写文本推断读音错误。',
 false, 'TTS', '发音准确性'),
('TTS｜音色/音质异常',
 '归类：TTS（音色与音质）。看音色是否与设定/角色不符（如性别、年龄感不符），或出现变声、破音、杂音、电流声等音质异常。需音频/人工听审支持，文本无法判断。',
 '判定要点：核对实际音色与设定角色是否相符（性别、年龄感等），以及是否出现变声、破音、杂音、电流声等音质异常。必须基于音频听审判定，不能仅凭转写文本推断。',
 false, 'TTS', '音色与音质'),
('TTS｜语速异常',
 '归类：TTS（语速与节奏）。看整体语速是否过快或过慢，影响听清与理解。需音频/人工听审支持，文本无法判断语速。',
 '判定要点：判断整体语速是否明显过快或过慢，导致用户难以听清或理解。必须基于音频听审判定，不能仅凭转写文本推断。',
 false, 'TTS', '语速与节奏'),
('TTS｜停顿/断句异常',
 '归类：TTS（语速与节奏）。看停顿/断句位置是否错误、抢话、停顿过长或该停不停，导致语义被切分错或听起来不自然。需音频/人工听审支持。',
 '判定要点：判断停顿/断句位置是否错误、是否存在抢话、停顿过长或该停不停，导致语义被错误切分或听起来不自然。必须基于音频听审判定，不能仅凭转写文本推断。',
 false, 'TTS', '语速与节奏'),
('TTS｜语气/情绪不符',
 '归类：TTS（语调与情绪）。看语气是否机械感重、情绪与对话内容不匹配（如该热情却冷淡、该安抚却生硬）。需音频/人工听审支持。',
 '判定要点：判断语气是否机械感明显、情绪与对话内容是否匹配（如用户不满时应安抚却生硬、应热情时却冷淡）。必须基于音频听审判定，不能仅凭转写文本推断。',
 false, 'TTS', '语调与情绪'),
('TTS｜音量异常',
 '归类：TTS（音量）。看音量是否过大、过小或忽大忽小，影响听清与通话体验。需音频/人工听审支持。',
 '判定要点：判断音量是否过大、过小或忽大忽小，影响正常听清与通话体验。必须基于音频听审判定，不能仅凭转写文本推断。',
 false, 'TTS', '音量'),
('TTS｜合成/播报异常',
 '归类：TTS（播报与合成）。看合成播报链路是否出现卡顿、重复播放、跳字漏字、播报中断/停播等异常。需音频/人工听审支持；「被打断后重复原话」属表达冗余另归 18，不要叠加。',
 '判定要点：判断是否出现合成卡顿、重复播放、跳字漏字、播报中断/停播等链路异常。注意边界：用户打断后 AI 机械重播已讲内容，归「18｜被打断后重复原话」，不要判本项。必须基于音频听审判定。',
 false, 'TTS', '播报与合成')
ON CONFLICT (name) DO UPDATE SET
  description  = EXCLUDED.description,
  prompt       = EXCLUDED.prompt,
  ai_enabled   = EXCLUDED.ai_enabled,
  category     = EXCLUDED.category,
  sub_category = EXCLUDED.sub_category;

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

-- The retired library has no objects in the final schema.

-- AI statistics batches (20261211000000). Historical unbatched data is not backfilled.
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_ai_batches (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request_key uuid NOT NULL, actor text NOT NULL,
 source text NOT NULL CHECK(source IN ('ai-review','task')), task_id bigint, model_id text NOT NULL,
 regenerate boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(actor,request_key)
);
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_ai_batch_cases (
 id bigserial PRIMARY KEY, batch_id uuid NOT NULL REFERENCES vbe44tzkgsjg_ai_batches(id), task_item_id bigint NOT NULL,
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','running','succeeded','failed','interrupted')),
 error text, started_at timestamptz, finished_at timestamptz,
 deadline timestamptz NOT NULL DEFAULT now()+interval '15 minutes', UNIQUE(batch_id,task_item_id)
);
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_ai_suggestion_snapshots (
 id bigserial PRIMARY KEY, run_id bigint NOT NULL REFERENCES vbe44tzkgsjg_ai_batch_cases(id),
 task_item_id bigint NOT NULL, turn_index integer NOT NULL, problem_types jsonb NOT NULL,
 severity text NOT NULL, comment text, model_id text NOT NULL,
 status text NOT NULL DEFAULT 'suggested' CHECK(status IN ('suggested','accepted','dismissed','protected')),
 reviewed_by text, reviewed_at timestamptz, review_decision text, review_actor text, review_at timestamptz,
 UNIQUE(run_id,turn_index)
);
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_ai_case_context (
 task_item_id bigint PRIMARY KEY, run_id bigint REFERENCES vbe44tzkgsjg_ai_batch_cases(id)
);
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_ai_batch_human_turns (
 run_id bigint NOT NULL REFERENCES vbe44tzkgsjg_ai_batch_cases(id), turn_index integer NOT NULL,
 missed boolean NOT NULL DEFAULT false, PRIMARY KEY(run_id,turn_index)
);
ALTER TABLE vbe44tzkgsjg_ai_labels ADD COLUMN IF NOT EXISTS snapshot_id bigint REFERENCES vbe44tzkgsjg_ai_suggestion_snapshots(id);
ALTER TABLE vbe44tzkgsjg_labels ADD COLUMN IF NOT EXISTS ai_source_snapshot_id bigint REFERENCES vbe44tzkgsjg_ai_suggestion_snapshots(id);
CREATE OR REPLACE VIEW vbe44tzkgsjg_ai_labels_unbatched AS SELECT * FROM vbe44tzkgsjg_ai_labels WHERE snapshot_id IS NULL;
CREATE INDEX IF NOT EXISTS vbe44tzkgsjg_ai_batches_created_idx ON vbe44tzkgsjg_ai_batches(created_at DESC);
CREATE INDEX IF NOT EXISTS vbe44tzkgsjg_ai_batch_cases_item_idx ON vbe44tzkgsjg_ai_batch_cases(task_item_id,state);
CREATE OR REPLACE FUNCTION vbe44tzkgsjg_ai_snapshot_feedback() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.snapshot_id IS NOT NULL AND NEW.status IS DISTINCT FROM OLD.status THEN
  UPDATE vbe44tzkgsjg_ai_suggestion_snapshots SET status=NEW.status,
   reviewed_by=NEW.reviewed_by, reviewed_at=NEW.reviewed_at WHERE id=NEW.snapshot_id;
 END IF;
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS vbe44tzkgsjg_ai_snapshot_feedback_trigger ON vbe44tzkgsjg_ai_labels;
CREATE TRIGGER vbe44tzkgsjg_ai_snapshot_feedback_trigger AFTER UPDATE ON vbe44tzkgsjg_ai_labels
 FOR EACH ROW EXECUTE FUNCTION vbe44tzkgsjg_ai_snapshot_feedback();
CREATE OR REPLACE FUNCTION vbe44tzkgsjg_ai_human_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE rid bigint;
BEGIN
 IF TG_OP = 'DELETE' THEN
  SELECT run_id INTO rid FROM vbe44tzkgsjg_ai_case_context WHERE task_item_id=OLD.task_item_id;
  DELETE FROM vbe44tzkgsjg_ai_batch_human_turns WHERE run_id=rid AND turn_index=OLD.turn_index;
  RETURN OLD;
 END IF;
 SELECT run_id INTO rid FROM vbe44tzkgsjg_ai_case_context WHERE task_item_id=NEW.task_item_id;
 IF rid IS NOT NULL THEN
  INSERT INTO vbe44tzkgsjg_ai_batch_human_turns(run_id,turn_index,missed)
   VALUES(rid,NEW.turn_index,coalesce(NEW.missed,false))
   ON CONFLICT(run_id,turn_index) DO UPDATE SET missed=EXCLUDED.missed;
 END IF;
 IF NEW.ai_source_snapshot_id IS NOT NULL AND NEW.review_decision IS NOT NULL THEN
  UPDATE vbe44tzkgsjg_ai_suggestion_snapshots SET review_decision=NEW.review_decision,
   review_actor=NEW.reviewed_by,review_at=NEW.reviewed_at
   WHERE id=NEW.ai_source_snapshot_id AND status='accepted';
 END IF;
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS vbe44tzkgsjg_ai_human_snapshot_trigger ON vbe44tzkgsjg_labels;
CREATE TRIGGER vbe44tzkgsjg_ai_human_snapshot_trigger AFTER INSERT OR UPDATE OR DELETE ON vbe44tzkgsjg_labels
 FOR EACH ROW EXECUTE FUNCTION vbe44tzkgsjg_ai_human_snapshot();


-- AI 外呼场景知识库（问答对，AI 预标注参考）
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_knowledge_entries (
  id          bigserial PRIMARY KEY,
  question    text NOT NULL,
  answer      text NOT NULL,
  tags        text[] NOT NULL DEFAULT '{}',
  enabled     boolean NOT NULL DEFAULT true,
  created_by  text NOT NULL DEFAULT '',
  updated_by  text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS vbe44tzkgsjg_knowledge_entries_enabled_idx
  ON vbe44tzkgsjg_knowledge_entries(enabled, id);

ALTER TABLE vbe44tzkgsjg_knowledge_entries
  ADD COLUMN IF NOT EXISTS case_type text NOT NULL DEFAULT 'positive' CHECK (case_type IN ('positive','negative')),
  ADD COLUMN IF NOT EXISTS rule_names text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS error_reason text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS correct_answer text NOT NULL DEFAULT '';

ALTER TABLE vbe44tzkgsjg_knowledge_entries
  ADD COLUMN IF NOT EXISTS history jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(history) = 'array');

-- Immutable per-rule references at the annotation model request boundary.
-- Reconciled with 20261217000000_reconcile_annotation_requests.sql (audit 2026-12-14):
-- production main was missing this table; the reconciliation migration adds it
-- additively and the startup allowlist now includes it.
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_knowledge_annotation_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request_id uuid NOT NULL, run_id bigint,
 task_item_id bigint NOT NULL, session_id bigint NOT NULL, rule_name text NOT NULL, model_id text NOT NULL,
 state text NOT NULL CHECK(state IN ('preparing','scoring','prepared','sent','validating','saving','completed','failed')),
 execution_deadline timestamptz,
 failure_stage text, references_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb,
 empty_reason text, module_snapshot text NOT NULL DEFAULT '', request_hash text,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS vbe44tzkgsjg_knowledge_annotation_item_idx
 ON vbe44tzkgsjg_knowledge_annotation_requests(task_item_id,created_at DESC);

-- Knowledge ownership, immutable provenance, revisions and idempotent processing.
ALTER TABLE vbe44tzkgsjg_knowledge_entries ADD COLUMN IF NOT EXISTS ai_owned boolean NOT NULL DEFAULT false;
ALTER TABLE vbe44tzkgsjg_knowledge_entries ADD COLUMN IF NOT EXISTS human_protected boolean NOT NULL DEFAULT true;
ALTER TABLE vbe44tzkgsjg_knowledge_entries ADD COLUMN IF NOT EXISTS revision bigint NOT NULL DEFAULT 1;
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_knowledge_sources (
 entry_id bigint NOT NULL REFERENCES vbe44tzkgsjg_knowledge_entries(id),
 extraction_id uuid NOT NULL, label_id bigint NOT NULL, task_id bigint NOT NULL,
 snapshot jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(entry_id, extraction_id, label_id)
);
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_knowledge_revisions (
 id bigserial PRIMARY KEY, entry_id bigint NOT NULL REFERENCES vbe44tzkgsjg_knowledge_entries(id),
 snapshot jsonb NOT NULL, actor text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_knowledge_processing (
 extraction_id uuid NOT NULL, item_index integer NOT NULL,
 outcome text NOT NULL CHECK(outcome IN ('new','updated','duplicate','protected','conflict')),
 entry_id bigint REFERENCES vbe44tzkgsjg_knowledge_entries(id), detail jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(extraction_id,item_index)
);
CREATE OR REPLACE FUNCTION vbe44tzkgsjg_knowledge_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP = 'DELETE' THEN
  RAISE EXCEPTION 'Knowledge must be hidden, not deleted';
 END IF;
 IF TG_OP = 'UPDATE' THEN
  INSERT INTO vbe44tzkgsjg_knowledge_revisions(entry_id,snapshot,actor) VALUES(OLD.id,to_jsonb(OLD),COALESCE(NULLIF(current_setting('app.knowledge_actor',true),''),'human'));
  IF current_setting('app.knowledge_actor',true) = 'ai' THEN
   IF OLD.human_protected OR NOT OLD.ai_owned OR NOT OLD.enabled THEN RAISE EXCEPTION 'Protected knowledge'; END IF;
  ELSE
   NEW.human_protected := true;
  END IF;
  NEW.revision := OLD.revision + 1;
 END IF;
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS knowledge_guard ON vbe44tzkgsjg_knowledge_entries;
CREATE TRIGGER knowledge_guard BEFORE UPDATE OR DELETE ON vbe44tzkgsjg_knowledge_entries FOR EACH ROW EXECUTE FUNCTION vbe44tzkgsjg_knowledge_guard();

-- Reconciled with 20261216000000_repair_knowledge_maintenance.sql.
-- The repair adds these same structures to existing environments without rewriting rows.
-- Independent ingestion state; extraction result and identity remain immutable.
ALTER TABLE vbe44tzkgsjg_knowledge_extractions
 ADD COLUMN IF NOT EXISTS ingestion_status text NOT NULL DEFAULT 'pending' CHECK (ingestion_status IN ('pending','running','completed','failed')),
 ADD COLUMN IF NOT EXISTS ingestion_error text,
 ADD COLUMN IF NOT EXISTS ingestion_results jsonb;

-- Immutable rule history; original rule table remains authoritative.
CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_rule_versions (
 rule_id bigint NOT NULL, version integer NOT NULL, snapshot jsonb NOT NULL,
 action text NOT NULL, created_by text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(rule_id,version)
);
ALTER TABLE vbe44tzkgsjg_rule_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON vbe44tzkgsjg_rule_versions FROM anon, authenticated;
DROP TRIGGER IF EXISTS vbe44tzkgsjg_rule_history_guard ON vbe44tzkgsjg_rule_versions;
CREATE TRIGGER vbe44tzkgsjg_rule_history_guard BEFORE UPDATE OR DELETE ON vbe44tzkgsjg_rule_versions FOR EACH ROW EXECUTE FUNCTION vbe44tzkgsjg_prompt_history_immutable();
CREATE OR REPLACE FUNCTION vbe44tzkgsjg_rule_audit() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor text; rid bigint; snap jsonb;
BEGIN
 actor := current_setting('app.prompt_actor',true);
 IF actor IS NULL OR actor = '' THEN RAISE EXCEPTION 'Trusted rule actor required'; END IF;
 IF TG_OP = 'DELETE' THEN rid := OLD.id; snap := to_jsonb(OLD); ELSE rid := NEW.id; snap := to_jsonb(NEW); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('rule:' || rid::text,0));
 IF TG_OP = 'UPDATE' AND NOT EXISTS(SELECT 1 FROM vbe44tzkgsjg_rule_versions WHERE rule_id=rid) THEN
  INSERT INTO vbe44tzkgsjg_rule_versions(rule_id,version,snapshot,action,created_by) VALUES(rid,1,to_jsonb(OLD),'baseline',actor);
 END IF;
 INSERT INTO vbe44tzkgsjg_rule_versions(rule_id,version,snapshot,action,created_by)
 SELECT rid,COALESCE(max(version),0)+1,snap,TG_OP,actor FROM vbe44tzkgsjg_rule_versions WHERE rule_id=rid;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS vbe44tzkgsjg_rule_audit_guard ON vbe44tzkgsjg_custom_tags;
CREATE TRIGGER vbe44tzkgsjg_rule_audit_guard AFTER INSERT OR UPDATE OR DELETE ON vbe44tzkgsjg_custom_tags FOR EACH ROW EXECUTE FUNCTION vbe44tzkgsjg_rule_audit();

-- Initial databases also require the prompt proposal table and its unique index.
-- Prompt 自动优化：按单条标注任务的人工反馈（采纳/未采纳/人工修改/漏标）生成规则 Prompt 优化提案
-- 优化提案存档：proposed(待应用) → applied(已应用到 custom_tags.prompt) / discarded(已弃用)
-- 一个任务项的一次优化可为多条规则各生成一条提案（rule_name 对应 custom_tags.name）

CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_prompt_optimizations (
  id              SERIAL PRIMARY KEY,
  task_item_id    INTEGER NOT NULL REFERENCES vbe44tzkgsjg_task_items(id) ON DELETE CASCADE,
  rule_name       TEXT NOT NULL,              -- 目标规则名（custom_tags.name）
  old_prompt      TEXT NOT NULL DEFAULT '',   -- 优化前的规则 Prompt
  new_prompt      TEXT NOT NULL,              -- 模型给出的新 Prompt
  rationale       TEXT NOT NULL DEFAULT '',   -- 优化理由（给管理员看的说明）
  feedback_digest JSONB NOT NULL DEFAULT '{}'::jsonb,  -- 反馈摘要快照（采纳数/忽略数/修改数/漏标数/案例）
  model_id        TEXT,                       -- 生成提案的模型
  status          TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed','applied','discarded')),
  applied_by      TEXT,
  applied_at      TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vbe44tzkgsjg_prompt_opt_item ON vbe44tzkgsjg_prompt_optimizations(task_item_id);
CREATE INDEX IF NOT EXISTS idx_vbe44tzkgsjg_prompt_opt_status ON vbe44tzkgsjg_prompt_optimizations(status);

CREATE UNIQUE INDEX IF NOT EXISTS uq_vbe44tzkgsjg_prompt_opt_proposed_uniq
  ON vbe44tzkgsjg_prompt_optimizations (task_item_id, rule_name)
  WHERE status = 'proposed';
