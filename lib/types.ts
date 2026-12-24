// 共享类型定义

export type TurnRole = 'assistant' | 'user';
export type TurnFlag = 'wait' | 'interrupted' | 'silence';

export interface Turn {
  turnIndex: number;
  role: TurnRole;
  text: string;
  flags: TurnFlag[];
  waitMs: number | null;
  /** 该轮在音频中的起点秒数（校准模式标记，可为空） */
  startSec?: number | null;
}

export interface SessionInfo {
  id: number;
  sessionKey: string;
  userId: string;
  robotId: string | null;
  leadsSourceId: string | null;
  leadsSource: string | null;
  callTime: string | null;
  durationSec: number | null;
  wechatStatus: string | null;
  convertStatus: string | null;
  convertTime: string | null;
  recordUrl: string | null;
  importedFile: string | null;
  /** 用户提供的需求/诉求（来自 CSV 的 userprompt 列，仅补空不覆盖） */
  userPrompt?: string | null;
  /** 文件上传（导入）时间 yyyy-mm-dd hh:mm:ss */
  uploadedAt?: string | null;
  /** 音频附件（Supabase Storage 公开 URL） */
  audioUrl?: string | null;
  audioName?: string | null;
  audioUploadedAt?: string | null;
  turnCount?: number;
  /** 是否存在于未完成任务项中（非 approved）；列表查询时附带 */
  inTask?: boolean;
}

/** 系统仅保留管理员角色（登录经公司 LDAP 认证，成员即管理员） */
export type MemberRole = 'admin';

export interface Member {
  id: number;
  name: string;
  role: MemberRole;
}

export type TaskItemStatus =
  | 'pending'
  | 'in_progress'
  | 'pending_review'
  | 'approved'
  | 'rejected';

export interface Task {
  id: number;
  title: string;
  deadline: string | null;
  perDay: number;
  /** 是否需要验收审核；false = 免审任务，标注提交后直接进入评测集 */
  needsReview: boolean;
  status: 'active' | 'closed';
  createdAt: string;
  /** 已标注任务项数（有实际标注数据的条数，含待验收/已通过） */
  annotated?: number;
}

export interface TaskItem {
  id: number;
  taskId: number;
  sessionId: number;
  assignee: string;
  status: TaskItemStatus;
  rejectNote: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  // 联查附带
  taskTitle?: string;
  deadline?: string | null;
  sessionInfo?: {
    userId: string;
    userPrompt?: string | null;
    leadsSource: string | null;
    callTime: string | null;
    durationSec: number | null;
  };
  labelCount?: number;
  /** 无问题提交：已提交（submitted_at 非空）但没有任何问题标注（业务结论 = 该会话无问题） */
  noProblem?: boolean;
}

export type ContextRangeMode = 'full' | 'last_n';

export interface ContextRange {
  mode: ContextRangeMode;
  n?: number;
}

export interface LabelRow {
  id: number;
  taskItemId: number;
  sessionId: number;
  turnIndex: number;
  speaker: TurnRole;
  problemTypes: string[];
  severity: '低' | '中' | '高';
  comment: string | null;
  expectedBehavior: string | null;
  contextRange: ContextRange;
  context: { turn: number; role: TurnRole; text: string }[];
  annotator: string;
  createdAt: string;
  // 联查附带
  taskTitle?: string;
  reviewStatus?: TaskItemStatus;
  // 审查「不通过」分类：问题分类不通过 / 标注原因不合理
  rejectType?: RejectType | null;
  // 「不好评测」标记：样本本身的评测难度（与审查通过/拒绝正交）
  unevaluable?: boolean;
  unevaluableReasons?: string[];
  unevaluableNote?: string | null;
  // 审查留痕：每一次审查记录 + 去重后的审查人（多人审查时全部标识）
  reviewHistory?: LabelReviewRecord[];
  reviewers?: string[];
  // 「未转化根本原因」标注：未转化环节（单选）+ 备注
  unconvertedStage?: UnconvertedStage | null;
  unconvertedNote?: string | null;
}

/** 单条审查记录（审查留痕） */
export interface LabelReviewRecord {
  reviewer: string;
  decision: 'approved' | 'rejected' | 'missed';
  reason: string | null;
  rejectType?: RejectType | null;
  createdAt: string;
}

/** 审查「不通过」分类：问题分类不通过 / 标注原因不合理 */
export type RejectType = 'wrong_problem_type' | 'unreasonable_reason';

export const REJECT_TYPE_LABELS: Record<RejectType, string> = {
  wrong_problem_type: '问题分类不通过',
  unreasonable_reason: '标注原因不合理',
};

/** 审查决策文案 */
export const LABEL_REVIEW_DECISION_LABELS: Record<string, string> = {
  approved: '通过',
  rejected: '拒绝',
  missed: '补标漏标',
};

/** 「不好评测」原因枚举：样本本身导致下游新模型评测不可靠的类别 */
export interface UnevaluableReason {
  key: string;
  label: string;
}

export const UNEVALUABLE_REASONS: UnevaluableReason[] = [
  { key: 'data_incomplete', label: '通话数据不完整/异常' },
  { key: 'needs_nontext_info', label: '需文本外信息判定' },
  { key: 'subjective', label: '主观/无明确对错' },
];

export const UNEVALUABLE_REASON_LABELS: Record<string, string> = Object.fromEntries(
  UNEVALUABLE_REASONS.map((r) => [r.key, r.label])
);

/** 「未转化根本原因」环节（单选）：通话未转化的漏斗阶段 */
export const UNCONVERTED_STAGES = ['加微信', '搜小程序', '支付'] as const;
export type UnconvertedStage = (typeof UNCONVERTED_STAGES)[number];

/**
 * 默认规则集 = 《AI外呼模型单项能力评测维度》（5 归类 / 13 项具体问题）+ 兜底「其他」
 * + TTS 语音合成评测归类（7 项，需音频听审，不参与文本 AI 预标注）。
 * 名称即 DB 种子（supabase/migrations/20261109100000_eval_dimension_rules.sql、
 * supabase/migrations/20261124180058_add_tts_rules.sql），「恢复默认规则」按此清单补回。
 * 判定说明与 AI Prompt 以 DB 中的完整版为准。
 */
export const DEFAULT_PROBLEM_TYPES = [
  '05｜死循环',
  '06｜家长提问后答非所问',
  '07｜操作进度未对齐/过早推进',
  '08｜未针对家长的问题进行有效回应',
  '09｜操作故障定位不足',
  '10｜说明与指引不清晰/不完整',
  '13｜无效方法重复/故障恢复不当',
  '16｜应暂停、转接或结束时，仍继续推进',
  '18｜被打断后重复原话',
  '19｜自身身份前后不一致',
  '20｜品牌知识错误',
  '21｜用户纠正年级后仍说错',
  '22｜读出思考过程',
  'TTS｜发音错误',
  'TTS｜音色/音质异常',
  'TTS｜语速异常',
  'TTS｜停顿/断句异常',
  'TTS｜语气/情绪不符',
  'TTS｜音量异常',
  'TTS｜合成/播报异常',
  '其他',
] as const;

/**
 * 默认规则集的层级（归类 → 二级分类）。
 * 「恢复默认规则」补回缺失规则时按此回填层级；已存在的自定义层级不被覆盖。
 */
export const DEFAULT_RULE_HIERARCHY: Record<
  string,
  { category: string; subCategory: string }
> = {
  '05｜死循环': { category: '表达与异常控制', subCategory: '系统卡死' },
  '06｜家长提问后答非所问': { category: '理解与承接', subCategory: '意图识别错误' },
  '07｜操作进度未对齐/过早推进': { category: '业务说明、操作引导与故障处理', subCategory: '操作进度确认' },
  '08｜未针对家长的问题进行有效回应': { category: '理解与承接', subCategory: '需求诊断/异议处理不好' },
  '09｜操作故障定位不足': { category: '业务说明、操作引导与故障处理', subCategory: '故障诊断与澄清' },
  '10｜说明与指引不清晰/不完整': { category: '业务说明、操作引导与故障处理', subCategory: '业务说明与操作指引' },
  '13｜无效方法重复/故障恢复不当': { category: '业务说明、操作引导与故障处理', subCategory: '重试与恢复策略' },
  '16｜应暂停、转接或结束时，仍继续推进': { category: '收线与边界控制', subCategory: '暂停、转接与结束决策' },
  '18｜被打断后重复原话': { category: '表达与异常控制', subCategory: '表达冗余/无效重复' },
  '19｜自身身份前后不一致': { category: '知识与一致性', subCategory: '事实错误' },
  '20｜品牌知识错误': { category: '知识与一致性', subCategory: '事实错误' },
  '21｜用户纠正年级后仍说错': { category: '知识与一致性', subCategory: '事实错误' },
  '22｜读出思考过程': { category: '表达与异常控制', subCategory: '未设二级分类' },
  '其他': { category: '', subCategory: '' },
  // TTS（20261124180058）
  'TTS｜发音错误': { category: 'TTS', subCategory: '发音准确性' },
  'TTS｜音色/音质异常': { category: 'TTS', subCategory: '音色与音质' },
  'TTS｜语速异常': { category: 'TTS', subCategory: '语速与节奏' },
  'TTS｜停顿/断句异常': { category: 'TTS', subCategory: '语速与节奏' },
  'TTS｜语气/情绪不符': { category: 'TTS', subCategory: '语调与情绪' },
  'TTS｜音量异常': { category: 'TTS', subCategory: '音量' },
  'TTS｜合成/播报异常': { category: 'TTS', subCategory: '播报与合成' },
};

/** 评测集实体：标注数据按归属组织到某个评测集 */
export interface Evalset {
  id: number;
  name: string;
  description: string;
  createdBy: string | null;
  createdAt: string;
  /** 关联样本数（列表接口附带） */
  itemCount?: number;
}

/** 评测集内的一条样本 = 某个任务项会话的某个标注轮次 */
export interface EvalsetSample {
  /** label 行 id（仅用于展示定位，成员关系以 taskItemId+turnIndex 为准） */
  id: number;
  taskItemId: number;
  sessionId: number;
  turnIndex: number;
  speaker: TurnRole;
  problemTypes: string[];
  severity: '低' | '中' | '高';
  comment: string | null;
  expectedBehavior: string | null;
  contextTurns: number;
  annotator: string;
  createdAt: string;
  missed: boolean;
  taskId: number;
  taskTitle: string;
  sessionUserId: string;
  userPrompt?: string | null;
  addedAt?: string | null;
}

/** 评测集问题分布统计：按问题类型聚合（一条标注可含多个问题类型，各类型计数之和 ≥ 样本数） */
export interface EvalsetTypeStat {
  problemType: string;
  /** 该问题类型出现的标注条数 */
  count: number;
  /** 严重度细分 */
  low: number;
  mid: number;
  high: number;
  /** 规则层级（custom_tags 联查，空串 = 未归类） */
  category: string;
  subCategory: string;
}

export const SEVERITIES = ['低', '中', '高'] as const;

export const STATUS_LABELS: Record<TaskItemStatus, string> = {
  pending: '待标注',
  in_progress: '进行中',
  pending_review: '待验收',
  approved: '已通过',
  rejected: '已驳回',
};
