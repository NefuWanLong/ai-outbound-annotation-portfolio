// Prompt 自动优化引擎：
// 1) collectFeedback —— 按单条标注任务项（task_item）把 AI 预标注与人工最终标注逐轮配对，
//    归纳五类反馈：accepted（采纳）/ dismissed（未采纳）/ modified（采纳后人工修改）/
//    missed（漏标，人工补标）/ review_rejected（审查驳回，人工标注被审查人否决）
//    ※ 漏标成立前提：该任务项确实有 AI 预标注产出（ai_labels 非空）。AI 未参与（未运行或
//      零产出）时，「人工有、AI 无」只是正常人工标注流程，不构成 AI 漏标证据；
//    ※ 审查优先原则：审查结论才是最终 GT —— 被审查驳回的轮次，人工标注内容不作正确答案，
//      也不可当作「AI 漏标」证据，以审查理由为准绳。
// 2) buildMetaPrompt —— 把规则当前 Prompt + 分组反馈案例 + 人工逐条备注组装成「优化 Prompt 的 Prompt」
//    （元提示词可被全局自定义配置覆盖：getOptimizerPromptConfig / saveOptimizerPromptConfig /
//      clearOptimizerPromptConfig，存 settings 表，规则页「优化 Prompt 配置」按钮维护）
// 3) parseProposals —— 解析模型输出的 JSON 提案数组（严格校验规则名/类型）
import type { Turn } from '@/lib/types';
import { queryOne, execute, TABLES } from '@/lib/db';

/** 审查人补标漏标时写入的固定理由（label-review 路由约定） */
export const MISSED_MARK_REASON = '漏标（审查人标记）';

export type ReviewDecision = 'approved' | 'rejected' | 'missed';
export type ReviewRejectType = 'wrong_problem_type' | 'unreasonable_reason';

/** 某一轮的最终审查结论（由 buildReviewVerdicts 从审查留痕 + labels 同步字段归并而来） */
export interface ReviewVerdict {
  turnIndex: number;
  /** 最终（最新一次）审查结论：通过 / 驳回 / 审查人补标漏标 */
  decision: ReviewDecision;
  /** 审查理由（rejected 必填；补标漏标固定为「漏标（审查人标记）」） */
  reason: string | null;
  /** 拒绝分类：问题分类不通过 / 标注原因不合理 */
  rejectType: ReviewRejectType | null;
  reviewer: string;
  /** 该轮人工标注是否为审查人补标（labels.missed = true） */
  reviewerMissed: boolean;
  /** 该轮完整审查轨迹（含多次审查，按时间升序） */
  history: { reviewer: string; decision: string; reason: string | null; rejectType: ReviewRejectType | null }[];
}

/** labels 表的审查同步字段（路由查询时带上即可，均为可选） */
export interface HumanLabelReviewInfo {
  turnIndex: number;
  missed?: boolean;
  reviewDecision?: string | null;
  reviewReason?: string | null;
  rejectType?: string | null;
  reviewedBy?: string | null;
}

/** label_reviews 表的留痕行 */
export interface ReviewHistoryRow {
  turnIndex: number;
  reviewer: string;
  decision: string;
  reason: string | null;
  rejectType: ReviewRejectType | null;
}

/**
 * 归并每轮的最终审查结论：
 * - 优先取审查留痕（label_reviews）最后一条作为最新结论；无留痕时回退 labels 同步字段（兼容旧数据）
 * - 审查人补标漏标的「rejected + 漏标（审查人标记）」归一化为 decision='missed'（是补标动作而非驳回）
 */
export function buildReviewVerdicts(
  humanLabels: HumanLabelReviewInfo[],
  reviewRows: ReviewHistoryRow[]
): ReviewVerdict[] {
  const labelByTurn = new Map(humanLabels.map((l) => [l.turnIndex, l]));
  const historyByTurn = new Map<number, ReviewVerdict['history']>();
  for (const r of reviewRows) {
    const arr = historyByTurn.get(r.turnIndex) ?? [];
    arr.push({ reviewer: r.reviewer, decision: r.decision, reason: r.reason, rejectType: r.rejectType });
    historyByTurn.set(r.turnIndex, arr);
  }
  const turnSet = new Set<number>([...labelByTurn.keys(), ...historyByTurn.keys()]);
  const out: ReviewVerdict[] = [];
  for (const turnIndex of turnSet) {
    const label = labelByTurn.get(turnIndex);
    const history = historyByTurn.get(turnIndex) ?? [];
    let decision: ReviewDecision | null = null;
    let reason: string | null = null;
    let rejectType: ReviewRejectType | null = null;
    let reviewer = '';
    const last = history[history.length - 1];
    if (last) {
      decision = last.decision === 'missed' ? 'missed' : (last.decision as ReviewDecision);
      reason = last.reason;
      rejectType = last.rejectType;
      reviewer = last.reviewer;
    } else if (label?.reviewDecision) {
      decision = label.reviewDecision as ReviewDecision;
      reason = label.reviewReason ?? null;
      rejectType = (label.rejectType as ReviewRejectType) ?? null;
      reviewer = label.reviewedBy ?? '';
    }
    if (!decision) continue;
    // 「rejected + 漏标（审查人标记）」是审查人补标动作，不是驳回
    if (decision === 'rejected' && rejectType == null && reason === MISSED_MARK_REASON) {
      decision = 'missed';
    }
    out.push({
      turnIndex,
      decision,
      reason,
      rejectType,
      reviewer,
      reviewerMissed: label?.missed === true,
      history,
    });
  }
  out.sort((a, b) => a.turnIndex - b.turnIndex);
  return out;
}

export interface FeedbackCase {
  /** 反馈类型（review_rejected = 审查驳回：人工标注被审查人否决，内容不作正确答案） */
  kind: 'accepted' | 'dismissed' | 'modified' | 'missed' | 'review_rejected';
  turnIndex: number;
  /** 对应 ai_labels.id（missed / 审查驳回的补标案例无 AI 建议，为 undefined）——前端备注 key 与后端匹配共用 */
  aiLabelId?: number;
  /** AI 侧原始建议（missed / 补标被驳回时为 null） */
  ai: {
    problemTypes: string[];
    severity: string;
    comment: string | null;
    status: string;
  } | null;
  /** 人工最终标注（采纳未改动时与 ai 内容一致；missed 时为人工补标内容；review_rejected 时为被驳回的标注内容） */
  human: {
    problemTypes: string[];
    severity: string;
    comment: string | null;
  } | null;
  /** 内容是否被人工修改（kind=modified 时为 diff 摘要） */
  humanDiff?: string;
  /** 该轮的最终审查结论（有审查记录时存在） */
  review?: ReviewVerdict;
  /** 人工在反馈确认界面对这条 AI 标注填写的备注（可选） */
  note?: string;
  /** true = AI 未参与该任务（ai_labels 为空），本案例仅作中性参考，不构成人工反馈 */
  aiNotInvolved?: boolean;
}

export interface FeedbackSummary {
  total: number;
  accepted: number;
  dismissed: number;
  modified: number;
  missed: number;
  reviewRejected: number;
  /** 涉及的规则名 → 各类反馈计数（用于告诉模型哪些规则最需要修） */
  byRule: Record<string, { accepted: number; dismissed: number; modified: number; missed: number; reviewRejected: number }>;
}

export interface CollectedFeedback {
  cases: FeedbackCase[];
  summary: FeedbackSummary;
  /** 该任务项的对话轮次（供优化模型看原始上下文） */
  turns: Pick<Turn, 'turnIndex' | 'role' | 'text'>[];
}

interface AiLabelRow {
  id: number;
  turnIndex: number;
  problemTypes: string[];
  severity: string;
  comment: string | null;
  status: string;
}

interface LabelRow extends HumanLabelReviewInfo {
  turnIndex: number;
  problemTypes: unknown;
  severity: string;
  comment: string | null;
}

/** 归一化 labels.problem_types（jsonb 可能返回 string[] 或未知形态） */
function normTypes(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.filter((t): t is string => typeof t === 'string' && t.trim() !== '');
}

/** 比较两组问题类型集合是否等价（无序） */
function sameTypes(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(b);
  return a.every((t) => set.has(t));
}

/** 生成人工修改的 diff 摘要（只列有变化的字段） */
function diffSummary(
  ai: { problemTypes: string[]; severity: string; comment: string | null },
  human: { problemTypes: string[]; severity: string; comment: string | null }
): string {
  const parts: string[] = [];
  if (!sameTypes(ai.problemTypes, human.problemTypes)) {
    parts.push(`问题类型：AI=[${ai.problemTypes.join('、')}] → 人工=[${human.problemTypes.join('、')}]`);
  }
  if (ai.severity !== human.severity) {
    parts.push(`严重程度：AI=${ai.severity} → 人工=${human.severity}`);
  }
  const aiC = (ai.comment ?? '').trim();
  const huC = (human.comment ?? '').trim();
  if (aiC !== huC) {
    parts.push(`标注原因：AI="${aiC.slice(0, 80)}" → 人工="${huC.slice(0, 80)}"`);
  }
  return parts.join('；');
}

/** 把人工标注行归一化为案例的 human 形态 */
function toHuman(l: LabelRow): FeedbackCase['human'] {
  return { problemTypes: normTypes(l.problemTypes), severity: l.severity, comment: l.comment };
}

/**
 * 按任务项收集反馈：ai_labels（AI 建议）× labels（人工最终）逐轮配对，审查结论优先。
 * - 该轮最新审查结论为「驳回」→ 一律归为 review_rejected：被驳回的人工标注不作正确答案，
 *   也不可当作「AI 漏标」证据；审查理由（含审查人重写的标注原因）才是权威反馈
 * - 审查「通过」的轮次按原逻辑归类（accepted/dismissed/modified），并附上审查结论佐证 GT
 * - 审查人补标漏标（decision=missed）的轮次按 missed 归类，附审查结论（最强 GT 信号）
 * - accepted 且同轮人工内容有差异 → modified；labels 有而 ai_labels 无的轮次 → missed
 */
export function collectFeedback(
  aiLabels: AiLabelRow[],
  humanLabels: LabelRow[],
  turns: Pick<Turn, 'turnIndex' | 'role' | 'text'>[],
  reviewVerdicts: ReviewVerdict[] = []
): CollectedFeedback {
  const cases: FeedbackCase[] = [];
  const byRule: FeedbackSummary['byRule'] = {};
  const bump = (rule: string, kind: keyof FeedbackSummary['byRule'][string]) => {
    byRule[rule] ??= { accepted: 0, dismissed: 0, modified: 0, missed: 0, reviewRejected: 0 };
    byRule[rule][kind] += 1;
  };

  const humanByTurn = new Map(humanLabels.map((l) => [l.turnIndex, l]));
  const verdictByTurn = new Map(reviewVerdicts.map((v) => [v.turnIndex, v]));

  for (const ai of aiLabels) {
    const human = humanByTurn.get(ai.turnIndex);
    const verdict = verdictByTurn.get(ai.turnIndex);
    // 审查优先：该轮人工标注被审查驳回 → 标注内容不可作正确答案，单列 review_rejected
    if (verdict?.decision === 'rejected') {
      cases.push({
        kind: 'review_rejected',
        turnIndex: ai.turnIndex,
        aiLabelId: ai.id,
        ai: { ...ai },
        human: human ? toHuman(human) : null,
        review: verdict,
      });
      for (const t of ai.problemTypes) bump(t, 'reviewRejected');
      continue;
    }
    if (ai.status === 'dismissed') {
      // 未采纳 ≠ 人工未标注：标注员拒绝 AI 建议后通常会自行补标该轮，人工反标（往往与 AI 判断
      // 完全不同）正是「正确答案」的最强信号，必须带上 —— 否则卡片只剩 AI 建议 + 审查结论，
      // 「未采纳却审查通过」看起来自相矛盾（其实通过的是人工反标，不是 AI 建议）
      cases.push({ kind: 'dismissed', turnIndex: ai.turnIndex, aiLabelId: ai.id, ai: { ...ai }, human: human ? toHuman(human) : null, review: verdict });
      for (const t of ai.problemTypes) bump(t, 'dismissed');
      continue;
    }
    if (ai.status === 'suggested') {
      // 待审的建议也纳入（作为 AI 当前行为的证据），但不算人工反馈
      cases.push({ kind: 'accepted', turnIndex: ai.turnIndex, aiLabelId: ai.id, ai: { ...ai }, human: human ? toHuman(human) : null, review: verdict });
      for (const t of ai.problemTypes) bump(t, 'accepted');
      continue;
    }
    // accepted：与同轮人工标注对比，判断「采纳未改」还是「采纳后人工修改」
    if (human) {
      const hTypes = normTypes(human.problemTypes);
      const diff = diffSummary(
        { problemTypes: ai.problemTypes, severity: ai.severity, comment: ai.comment },
        { problemTypes: hTypes, severity: human.severity, comment: human.comment }
      );
      if (diff) {
        cases.push({
          kind: 'modified',
          turnIndex: ai.turnIndex,
          aiLabelId: ai.id,
          ai: { ...ai },
          human: toHuman(human),
          humanDiff: diff,
          review: verdict,
        });
        for (const t of new Set([...ai.problemTypes, ...hTypes])) bump(t, 'modified');
      } else {
        cases.push({
          kind: 'accepted',
          turnIndex: ai.turnIndex,
          aiLabelId: ai.id,
          ai: { ...ai },
          human: toHuman(human),
          review: verdict,
        });
        for (const t of ai.problemTypes) bump(t, 'accepted');
      }
    } else {
      // 采纳但人工标注被删/未落（罕见）：按采纳计
      cases.push({ kind: 'accepted', turnIndex: ai.turnIndex, aiLabelId: ai.id, ai: { ...ai }, human: null, review: verdict });
      for (const t of ai.problemTypes) bump(t, 'accepted');
    }
  }

  // 漏标：人工标了、AI 没建议。前提：该任务项确实有 AI 预标注产出（ai_labels 非空）——
  // AI 未参与（未运行或零产出）时不存在「AI 漏报」，这些轮次只是正常人工标注流程，
  // 归为中性参考案例（aiNotInvolved），不计入任何反馈类型、不进 byRule 统计。
  // 例外：审查人补标漏标（verdict decision=missed 或 labels.missed=true）是审查人权威
  // 认定的漏标行为，无论 AI 是否参与都构成真实漏标证据，计入漏标统计与 byRule。
  // 审查驳回的轮次无论何种情况都不作漏标证据。
  const aiByTurn = new Set(aiLabels.map((a) => a.turnIndex));
  const aiInvolved = aiLabels.length > 0;
  for (const l of humanLabels) {
    if (!aiByTurn.has(l.turnIndex)) {
      const verdict = verdictByTurn.get(l.turnIndex);
      if (verdict?.decision === 'rejected') {
        cases.push({ kind: 'review_rejected', turnIndex: l.turnIndex, ai: null, human: toHuman(l), review: verdict });
        for (const t of normTypes(l.problemTypes)) bump(t, 'reviewRejected');
        continue;
      }
      const reviewerMissed = verdict?.decision === 'missed' || l.missed === true;
      if (!aiInvolved && !reviewerMissed) {
        cases.push({
          kind: 'missed',
          turnIndex: l.turnIndex,
          ai: null,
          human: toHuman(l),
          review: verdict,
          aiNotInvolved: true,
        });
        continue;
      }
      cases.push({ kind: 'missed', turnIndex: l.turnIndex, ai: null, human: toHuman(l), review: verdict });
      for (const t of normTypes(l.problemTypes)) bump(t, 'missed');
    }
  }

  cases.sort((a, b) => a.turnIndex - b.turnIndex);
  return {
    cases,
    summary: {
      total: cases.length,
      accepted: cases.filter((c) => c.kind === 'accepted').length,
      dismissed: cases.filter((c) => c.kind === 'dismissed').length,
      modified: cases.filter((c) => c.kind === 'modified').length,
      missed: cases.filter((c) => c.kind === 'missed' && !c.aiNotInvolved).length,
      reviewRejected: cases.filter((c) => c.kind === 'review_rejected').length,
      byRule,
    },
    turns,
  };
}

const REVIEW_DECISION_TEXT: Record<ReviewDecision, string> = {
  approved: '通过',
  rejected: '拒绝',
  missed: '审查人补标漏标',
};

const REVIEW_REJECT_TYPE_TEXT: Record<ReviewRejectType, string> = {
  wrong_problem_type: '问题分类不通过',
  unreasonable_reason: '标注原因不合理',
};

/** 反馈案例的紧凑文本形态（拼入元 prompt） */
function formatCase(c: FeedbackCase): string {
  const head = `- 轮次 ${c.turnIndex}`;
  const aiPart = c.ai
    ? `AI判断：[${c.ai.problemTypes.join('、') || '无'}] 严重度=${c.ai.severity} 说明="${(c.ai.comment ?? '').slice(0, 120)}"`
    : c.kind === 'review_rejected'
      ? 'AI判断：（该轮 AI 未输出）'
      : c.aiNotInvolved
        ? 'AI判断：（AI 未参与本任务，无预标注产出）'
        : 'AI判断：（漏标，AI 未输出该轮）';
  const huPart = c.human
    ? `人工最终：[${c.human.problemTypes.join('、') || '无'}] 严重度=${c.human.severity} 说明="${(c.human.comment ?? '').slice(0, 120)}"`
    : c.kind === 'dismissed'
      ? '人工最终：（标注员未标注该轮，仅忽略 AI 建议）'
      : '人工最终：（人工未标注该轮，仅忽略/待审）';
  const kindText = {
    accepted: '【采纳（人工认可 AI 判断）】',
    dismissed: '【未采纳（人工认为 AI 判断错误）】',
    modified: '【采纳后人工修改】',
    missed: c.aiNotInvolved
      ? '【中性参考（AI 未参与本任务，仅为人工正常标注，不构成 AI 漏标证据）】'
      : '【漏标（人工补标，AI 未发现）】',
    review_rejected: '【审查驳回（人工标注被审查人否决，该标注内容不可作为正确答案）】',
  }[c.kind];
  const lines = [`${head} ${kindText}`, `  ${aiPart}`, `  ${huPart}`];
  if (c.humanDiff) lines.push(`  修改点：${c.humanDiff}`);
  if (c.review) {
    const v = c.review;
    const rt = v.rejectType ? `（${REVIEW_REJECT_TYPE_TEXT[v.rejectType]}）` : '';
    lines.push(`  审查结论：${REVIEW_DECISION_TEXT[v.decision]}${rt} 审查人=${v.reviewer} 理由="${(v.reason ?? '').slice(0, 120)}"`);
    if (v.history.length > 1) {
      lines.push(
        `  审查轨迹：${v.history
          .map((h) => `${h.reviewer}:${REVIEW_DECISION_TEXT[h.decision as ReviewDecision] ?? h.decision}`)
          .join(' → ')}`
      );
    }
  }
  if (c.note?.trim()) lines.push(`  人工备注：${c.note.trim().slice(0, 200)}`);
  return lines.join('\n');
}

export interface MetaPromptInput {
  /** 参与优化的规则（含当前 prompt） */
  rules: { name: string; description: string; prompt: string }[];
  feedback: CollectedFeedback;
  /** 人工逐条备注已并入 feedback.cases[].note */
  /** 自定义元提示词（全局配置覆盖默认值；undefined/空串用默认） */
  metaPromptOverride?: string;
}

/** 默认元提示词（系统部分）。规则页「优化 Prompt 配置」可整体覆盖此文本 */
export const DEFAULT_OPTIMIZER_SYSTEM_PROMPT = `你是资深的 Prompt 优化专家。你面前的材料是：一套「对话质量标注规则」的当前判定 Prompt，以及人工标注员/审查员对这些规则在某一条标注任务上的真实反馈（采纳/拒绝/修改/漏标/审查驳回案例）。

你的任务：针对反馈与审查揭示的判别缺陷，改写相关规则的判定 Prompt，让 AI 下次预标注更接近人工与审查的最终判断。

优化原则：
1. 审查结论是最终 GT：只有审查「通过」的标注才是可信的正确答案。被审查「驳回」的轮次，其人工标注内容不可作为正确答案，也不可当作「AI 漏标」证据；一切以审查理由为准绳——「标注原因不合理」时审查理由（或审查人重写的标注原因）就是正确原因的表述，「问题分类不通过」时审查理由指出了正确的分类方向。
2. 只改写「有反馈证据」的规则；没有反馈涉及的规则不要输出。
3. 改写要具体可执行：从案例中提炼判别边界（什么算/什么不算、易混淆情形的区分标准、严重度定级依据），写成明确的判定条件，而不是泛泛地说"更仔细"。
4. 【归纳模式 + 允许举例，不必完全抽象】先从案例中提炼共性判别模式（触发条件、边界情形、易混淆对照），判别条件主体仍须是普适规则——对该类问题的任意未来对话样本都成立。在此基础上允许不完全抽象：可摘取少量代表性例子（典型话术或原句片段，用引号标出）写进 newPrompt，用来具体说明判别边界。例句可保留原句措辞（含其中的人名/数字等），优先选跨案例的共性表现，不要堆砌；例子是判别条件的补充说明，不能只列例子不写条件。仍然严禁把轮次编号（如"第 5 轮"）写进 newPrompt——它在新任务里没有意义。自检标准：条件部分套到全新的同类任务上仍然成立，例子能让判别边界更直观，才算合格。
5. 保留原 Prompt 中仍然正确的部分，做增量修正；不要推倒重来。
6. 每条规则的 rationale 用一两句话说明"反馈揭示了什么共性问题模式、这次如何修正判别条件（或补充了哪类示例）"。
7. Prompt 长度控制在 800 字以内（含例句；不含例句时尽量 ≤500 字），用中文。
8. 【硬性约束】每条规则最多输出一条提案（该规则的最终版本）：同一规则的所有反馈案例必须
   汇总归纳进这一条 Prompt 里，绝不允许为同一规则输出多条提案——提案应用时会直接写回规则，
   多条会相互覆盖。

## 输出要求
只输出一个 JSON 数组，不要输出任何其它文字。每个元素：
{"ruleName": "<规则名>", "newPrompt": "<优化后的完整判定 Prompt>", "rationale": "<优化理由>"}
数组内 ruleName 不得重复。
【ruleName 必须写全】ruleName 只能逐字复制「标注规则集」中给出的规则名完整原文
（格式为「数字｜名称」，如「10｜说明与指引不清晰/不完整」），严禁只写编号（如「10」）、
漏写「｜」分隔符或只写名称片段——提案按规则名精确匹配回写，写不全会导致提案被丢弃。
【newPrompt 正文引用其他规则同样必须写全】在 Prompt 文本里指向其他规则时（如「优先归…」「不改归…」），
必须写出该规则的完整名称「数字｜名称」（如「不改归 13｜无效方法重复/故障恢复不当」），
严禁只写编号（如「不改归 13」）——正文里的裸编号对标注员和模型都是歧义引用。
若反馈不足以支持任何优化，输出 []。`;

/** 构造元 prompt：让模型基于人工反馈 + 审查结论优化各规则的判定 Prompt */
export function buildMetaPrompt({ rules, feedback, metaPromptOverride }: MetaPromptInput): { system: string; user: string } {
  const system =
    metaPromptOverride && metaPromptOverride.trim()
      ? metaPromptOverride
      : DEFAULT_OPTIMIZER_SYSTEM_PROMPT;

  const ruleBlock = rules
    .map((r, i) => `${i + 1}. 规则名：「${r.name}」（说明：${r.description || '无'}）
   当前判定 Prompt：${r.prompt || '（空）'}`)
    .join('\n');

  const s = feedback.summary;
  const summaryBlock = `反馈统计：采纳 ${s.accepted} / 未采纳 ${s.dismissed} / 采纳后修改 ${s.modified} / 漏标 ${s.missed} / 审查驳回 ${s.reviewRejected}
规则维度反馈计数：${Object.entries(s.byRule)
    .map(([rule, c]) => `${rule}（采纳${c.accepted}/未采纳${c.dismissed}/修改${c.modified}/漏标${c.missed}/驳回${c.reviewRejected ?? 0}）`)
    .join('；')}`;

  const caseBlock = feedback.cases.map(formatCase).join('\n');

  const turnBlock = feedback.turns
    .map((t) => `${t.turnIndex}. ${t.role === 'assistant' ? 'AI' : '用户'}: ${t.text}`)
    .join('\n');

  const user = `## 标注规则集（当前版本）
${ruleBlock}

## 人工反馈与审查结论（来自标注任务项的逐轮配对）
${summaryBlock}

以下案例用于归纳问题模式、提取共性判别条件；newPrompt 中允许摘取少量代表性例句辅助说明（可引原句），但不要写入轮次编号。

${caseBlock || '（本任务没有 AI 标注与人工标注的配对记录）'}

## 对话原文（仅作为理解案例的上下文证据）
${turnBlock || '（无轮次）'}

请从以上反馈中归纳共性问题模式，为相关规则输出优化提案 JSON 数组（规则可附少量代表性例子）。`;

  return { system, user };
}

// ===== 优化 Prompt 全局配置（存 settings 表，规则页「优化 Prompt 配置」按钮维护） =====

export const OPTIMIZER_PROMPT_SETTING_KEY = 'prompt_optimizer_config';

export interface OptimizerPromptConfig {
  /** 自定义元提示词全文（覆盖 DEFAULT_OPTIMIZER_SYSTEM_PROMPT） */
  systemPrompt: string;
  updatedAt?: string;
  updatedBy?: string;
}

/** 读取 DB 中已保存的自定义元提示词（未配置返回 null，调用方回退默认值） */
export async function getOptimizerPromptConfig(): Promise<OptimizerPromptConfig | null> {
  const row = await queryOne<{ value: string }>(
    `SELECT value FROM ${TABLES.settings} WHERE key = $1`,
    [OPTIMIZER_PROMPT_SETTING_KEY]
  );
  if (!row) return null;
  try {
    const parsed = JSON.parse(row.value) as OptimizerPromptConfig;
    if (typeof parsed?.systemPrompt !== 'string' || !parsed.systemPrompt.trim()) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** 读取当前生效的元提示词：DB 自定义优先，回退默认 */
export async function resolveOptimizerSystemPrompt(): Promise<{ systemPrompt: string; custom: boolean; updatedAt?: string; updatedBy?: string }> {
  const saved = await getOptimizerPromptConfig();
  if (saved) return { systemPrompt: saved.systemPrompt, custom: true, updatedAt: saved.updatedAt, updatedBy: saved.updatedBy };
  return { systemPrompt: DEFAULT_OPTIMIZER_SYSTEM_PROMPT, custom: false };
}

/** 保存自定义元提示词（upsert） */
export async function saveOptimizerPromptConfig(systemPrompt: string, updatedBy?: string): Promise<void> {
  const value = JSON.stringify({
    systemPrompt,
    updatedAt: new Date().toISOString(),
    updatedBy,
  } satisfies OptimizerPromptConfig);
  await execute(
    `INSERT INTO ${TABLES.settings} (key, value, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [OPTIMIZER_PROMPT_SETTING_KEY, value]
  );
}

/** 清除自定义配置（恢复内置默认元提示词） */
export async function clearOptimizerPromptConfig(): Promise<void> {
  await execute(`DELETE FROM ${TABLES.settings} WHERE key = $1`, [OPTIMIZER_PROMPT_SETTING_KEY]);
}

export interface RawProposal {
  ruleName: string;
  newPrompt: string;
  rationale: string;
}

/**
 * 把模型输出的规则名解析回规则集里的完整原名（规则名格式为「数字｜名称」）：
 * - 精确匹配直接通过；
 * - 兼容模型偷懒缩写：只写编号（"10"）、ASCII「|」代替全角「｜」、多余空白、
 *   编号+名称片段、纯名称片段等；
 * - 候选唯一时回写为完整规则名；无法唯一解析时返回 null（该提案被丢弃，
 *   宁可丢弃也不错挂到别的规则）。
 */
function resolveRuleName(raw: string, validRuleNames: Set<string>): string | null {
  if (validRuleNames.has(raw)) return raw;
  const normalize = (s: string) => s.replace(/\s+/g, '').replace(/\|/g, '｜');
  const names = [...validRuleNames];
  const nRaw = normalize(raw);
  if (!nRaw) return null;
  // 情形 A：以编号开头（"10"、"10｜说明…"、"10|说明…"、"5" ≙ "05"）→ 编号按数值比对（兼容前导零），名称片段消歧
  const num = nRaw.match(/^(\d{1,3})(?:｜|$)/)?.[1];
  if (num) {
    const numVal = Number.parseInt(num, 10);
    let candidates = names.filter((n) => {
      const m = normalize(n).match(/^(\d{1,3})｜/);
      return m != null && Number.parseInt(m[1], 10) === numVal;
    });
    const rest = nRaw.slice(num.length).replace(/^｜/, '');
    if (rest) candidates = candidates.filter((n) => normalize(n).includes(rest));
    if (candidates.length === 1) return candidates[0];
    return null;
  }
  // 情形 B：纯名称片段（无编号）→ 归一化后与完整规则名的名称部分比对
  const candidates = names.filter((n) => {
    const nFull = normalize(n);
    return nFull.endsWith(`｜${nRaw}`) || nFull === nRaw;
  });
  if (candidates.length === 1) return candidates[0];
  // 允许更长片段包含式匹配（≥4 字才启用，避免过短片段误伤），仍要求唯一
  if (nRaw.length >= 4) {
    const fuzzy = names.filter((n) => normalize(n).includes(nRaw));
    if (fuzzy.length === 1) return fuzzy[0];
  }
  return null;
}

/**
 * 把 prompt 正文/理由文本中「裸编号」的规则引用展开为完整规则名：
 * 「不改归 13」「优先归「05」」「与 13 的边界」→「…13｜无效方法重复/故障恢复不当」。
 * 匹配形态：引号包裹（"13" / 「13」 / ‘13’ / '13'）或紧跟在 归/判为/改为/与 等指向词后的 1-3 位数字；
 * 展开前提：编号能唯一解析回某个「数字｜名称」规则（编号按数值比对，5 ≙ 05 前导零容错），
 * 解析不出的编号（可能是普通数字，如"等待 3 秒"）保持原样不动。
 */
function expandRuleRefs(text: string, validRuleNames: Set<string>): string {
  const numName = new Map<number, string>();
  for (const n of validRuleNames) {
    const m = n.match(/^(\d{1,3})｜/);
    if (m) numName.set(Number.parseInt(m[1], 10), n);
  }
  if (numName.size === 0) return text;
  const fullNames = new Set([...numName.values()]);

  // quote 组：任何引号包裹的纯数字；verb 组：归/判为/改为/与 等指向词 +（保留原空白）紧跟的数字一次性消费。
  // 「已写全」的引用（数字后紧跟「｜名称」）必须跳过，否则会展开成「13｜名称｜名称」。
  const pattern = /([“"「『'‘])?(\d{1,3})([”"」』'’])?|(归|判为|判归|改为|划为|算作|属于|划入|归入|与)([ \t]?)(\d{1,3})(?!｜)/g;

  return text.replace(pattern, (whole, lq, digits, rq, verb, sp, verbDigits) => {
    if (verb != null && verbDigits != null) {
      const name = numName.get(Number.parseInt(verbDigits, 10));
      return name != null ? `${verb}${sp ?? ''}${name}` : whole;
    }
    if (digits == null) return whole;
    const name = numName.get(Number.parseInt(digits, 10));
    if (name == null) return whole;
    if (lq && rq) return `${lq}${name}${rq}`;
    // 无引号的孤数字（如普通计数「等待 3 秒」）不动，防止误伤
    return whole;
  });
}

/**
 * 解析并校验模型输出的提案数组（无法解析回规则集完整原名的 ruleName / 空 Prompt 直接丢弃；
 * 模型只写编号等缩写会被纠正为完整规则名）。
 * 硬约束：同一规则只保留一条最终提案 —— 若模型仍输出多条（违规），按出现顺序取
 * 最后一条作为该规则的最终版本（后面的通常是模型整合后的最终答案），前面同名的全部丢弃。
 */
export function parseProposals(text: string, validRuleNames: Set<string>): RawProposal[] {
  const m = text.match(/\[[\s\S]*\]/);
  if (!m) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(m[0]);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const byRule = new Map<string, RawProposal>();
  for (const raw of parsed) {
    const r = raw as Partial<RawProposal>;
    if (typeof r.ruleName !== 'string') continue;
    // 规则名兜底纠正：缩写（如只写「10」）解析回完整原名「10｜说明与指引不清晰/不完整」
    const ruleName = resolveRuleName(r.ruleName, validRuleNames);
    if (!ruleName) continue;
    const np = typeof r.newPrompt === 'string' ? r.newPrompt.trim() : '';
    if (!np) continue;
    // prompt 正文里引用其他规则同样必须写全：「不改归 13」→「不改归 13｜无效方法重复/故障恢复不当」
    const rationale = typeof r.rationale === 'string' ? r.rationale.slice(0, 500) : '';
    byRule.set(ruleName, {
      ruleName,
      newPrompt: expandRuleRefs(np, validRuleNames).slice(0, 2000),
      rationale: expandRuleRefs(rationale, validRuleNames),
    });
  }
  return [...byRule.values()];
}
