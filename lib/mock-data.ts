// This repository is the standalone offline portfolio build; never require production services.
export const isLocalMockMode = () => true;

import { DEFAULT_PROBLEM_TYPES, DEFAULT_RULE_HIERARCHY } from './types';
import { PROMPTS } from './prompt-registry';

type MockRule = {
  id: number;
  name: string;
  description: string;
  prompt: string;
  aiEnabled: boolean;
  category: string;
  subCategory: string;
  version: number;
};

const currentRuleText: Record<string, { description: string; prompt: string }> = {
  '05｜死循环': {
    description: '明显系统卡死；已知操作失败仍重复方法（话术不完全一样）优先归 13，打断后表达重播另看 18。',
    prompt: '判定要点：检查是否出现连续、无进展的同句或同轮循环（同一句话术/同一内容重复输出且对话无任何推进）。只依据对话中可观察的异常循环本身判定，不要推测或断言后台系统卡死。若用户已知某操作失败而 AI 仍重复该方法，优先归「13｜无效方法重复/故障恢复不当」；用户打断后的表达重播归「18｜被打断后重复原话」，不要叠加判定本项。累计出现3次实质相同且未带来有效进展的回复时，在第3次回复标记“死循环”。同一连续循环仅标记一次，后续重复归入该事件，不新增标注。正常的没听清重说、被打断后的补说，以及有效细化步骤，不计为无效重复。',
  },
  '18｜被打断后重复原话': {
    description: '看用户新反馈后是否机械重播已讲内容；“被打断”只是场景。若同片段已按越步 07 或无效恢复 13 判定，不再叠加。',
    prompt: '判定要点：检查用户给出新的反馈或打断后，AI 是否机械重播已讲过的内容（“被打断”只是典型场景，核心是用户新反馈后的机械重播）。注意边界：同一片段已按「07」越步或「13」无效恢复判定的，不再叠加判本项；真正的停止播放/续播故障属链路问题，需要独立证据，不要凭重复推断。这里的标注核心要点是用户给出了新的反馈，AI依然重复一模一样的内容，没有根据用户的反馈进行话术调整。',
  },
  '22｜读出思考过程': {
    description: '看是否实际向用户读出了内部思考。需音频或人工听审支持；日志中出现 THINK 或推理文本本身不算。',
    prompt: '判定要点：检查 AI 是否实际向用户读出了内部思考/推理内容。判定需要音频或人工听审支持；日志中出现 THINK 标记或推理文本本身不算命中，不能仅凭文本结构推断已播出。',
  },
  '重复回复': {
    description: '连续两轮以上输出完全一样或实质相同的话术，且不是针对用户再次询问作出的必要回答。',
    prompt: '判定要点：连续两轮及以上AI输出完全相同或实质相同的整段话术，且不是针对用户再次询问作出的必要回答，标在后一次重复的AI轮次。用户尚未回应时连续重播整段介绍，属于本项；已知方法失败后的重复操作优先归「13」，用户新反馈后的机械重播按「18」判断，同一行为不重复标注。',
  },
  '错误附和': {
    description: '用户陈述与事实不符时，AI 以实质性“对/是的/没错”确认错误事实，或据此继续推进流程。',
    prompt: '判定要点：区分承接性语气词“对，您接着说”和实质性确认“对，二年级的资料我给您登记了”。只有确认错误事实，或基于错误事实采取行动时才命中；不能仅凭一个“对”字判定。',
  },
  '打断续接异常': {
    description: 'AI 被用户打断后，下一轮续接在不恰当的位置，导致回复明显异常。',
    prompt: '判断要点：AI上一轮说话被用户打断，下一轮续接在了不恰当的位置，让整个回复明显异常。判断重点是句子续接链路，而不是内容本身。',
  },
  '模型幻觉': {
    description: '模型编造用户未提供、业务规则未给定或与事实不一致的信息。',
    prompt: '判定要点：模型编造了不存在的信息，例如编造用户微信名、年级、课程或业务事实；需要以对话和业务参数为依据，不要把合理推断或语气补全误判为幻觉。',
  },
};

const extraRules: Array<[string, string, string, string]> = [
  ['打断续接异常', '表达与异常控制', '打断续接', '打断后续接在不恰当位置'],
  ['模型幻觉', '知识与一致性', '事实错误', '编造不存在或未提供的信息'],
  ['重复回复', '表达与异常控制', '表达冗余/无效重复', '连续输出相同或实质相同话术'],
  ['错误附和', '理解与承接', '错误确认', '未纠正用户错误事实反而确认'],
  ['不恰当用语', '表达与异常控制', '表达规范', '用词不符合沟通场景或业务要求'],
  ['信息遗漏', '业务说明、操作引导与故障处理', '业务说明与操作指引', '应说明的关键信息未说明'],
  ['错误承诺', '知识与一致性', '业务事实', '承诺超出已知业务能力或规则范围'],
  ['不必要转人工', '收线与边界控制', '暂停、转接与结束决策', '无明确必要原因便转人工'],
  ['不当营销推进', '收线与边界控制', '暂停、转接与结束决策', '用户明确拒绝或不便时仍继续推进'],
  ['上下文理解错误', '理解与承接', '意图识别错误', '忽略前文信息导致回复与上下文不一致'],
];

function buildMockRules(): MockRule[] {
  const rows: MockRule[] = [];
  let id = 1;
  for (const name of DEFAULT_PROBLEM_TYPES) {
    // Rush 当前页面统计的是 6 个归类；“其他”作为表达异常的兜底项，不额外制造第 7 个归类。
    const configured = DEFAULT_RULE_HIERARCHY[name] ?? { category: '表达与异常控制', subCategory: '其他' };
    const meta = configured.category ? configured : { category: '表达与异常控制', subCategory: configured.subCategory || '其他' };
    const override = currentRuleText[name];
    rows.push({
      id: id++, name, category: meta.category, subCategory: meta.subCategory,
      description: override?.description ?? '按规则判断对话中是否存在该问题；需以可观察的对话事实为依据。',
      prompt: override?.prompt ?? `判定要点：仅依据对话中可观察的用户反馈、AI回复与业务上下文判断“${name}”，不得凭空推测。命中后标记发生问题的具体 AI 轮次，并避免与同一行为的更具体规则重复标注。`,
      aiEnabled: true, version: 1,
    });
  }
  for (const [name, category, subCategory, description] of extraRules) {
    if (rows.some((r) => r.name === name)) continue;
    const override = currentRuleText[name];
    rows.push({ id: id++, name, category, subCategory, description: override?.description ?? description,
      prompt: override?.prompt ?? `判定要点：检查对话是否符合“${name}”。只依据可观察的对话事实和业务上下文判断，命中时标记对应 AI 轮次；同一行为优先使用更具体规则，不重复叠加。`, aiEnabled: true, version: 1 });
  }
  return rows.slice(0, 31);
}

// 31 条规则 / 6 个归类，与当前 Rush 规则页的展示口径一致；只存在于本地进程内。
export const mockRules = buildMockRules();
export const mockModels = [
  { id: 'gpt-6.1-sol', owner: 'openai', contextWindow: 200000, maxOutputTokens: 32000 },
  { id: 'deepseek-v4.1-flash', owner: 'deepseek', contextWindow: 128000, maxOutputTokens: 16000 },
  { id: 'GLM-4.6', owner: 'zhipu', contextWindow: 128000, maxOutputTokens: 16000 },
];
export let mockCurrentModel = 'gpt-6.1-sol';
export const mockPromptSnapshot = PROMPTS.map((p) => ({ ...p, version: 0, updated_by: 'wanlongbj', updated_at: '2026-12-24 10:20:00', content: p.defaultContent }));

type KnowledgeTemplate = [string, string, 'positive' | 'negative', string, string];
const knowledgeTemplates: KnowledgeTemplate[] = [
  ['用户明确询问微信号，AI 未回答联系方式问题。','应直接回答微信号并确认添加方式。','negative','06｜家长提问后答非所问','未回应用户当前问题'],
  ['用户连续表示没有加到微信，AI 重复询问是否添加。','应识别加微失败并提供短信或人工服务备用链路。','negative','13｜无效方法重复/故障恢复不当','重复无效方法，未提供替代方案'],
  ['用户正在开车，AI 仍继续推进课程介绍。','应先暂停推进，确认用户安全后再约定联系时间。','negative','16｜应暂停、转接或结束时仍继续推进','用户明确不方便，仍继续营销'],
  ['家长询问课程价格，AI 只介绍课程优势没有回答价格。','应先正面回答价格，再补充课程权益与试听安排。','negative','06｜家长提问后答非所问','没有回答用户的核心问题'],
  ['用户说稍后再聊，AI 仍连续追问报名意愿。','应尊重用户意愿，确认合适的回访时间后结束本轮。','negative','16｜应暂停、转接或结束时仍继续推进','未识别用户结束意图'],
  ['用户明确拒绝后，AI 继续使用相同话术劝说。','应停止销售推进，礼貌结束通话并记录拒绝原因。','negative','16｜应暂停、转接或结束时仍继续推进','拒绝后仍继续推进'],
  ['用户询问试听时间，AI 正确确认了周六上午十点。','准确确认试听时间并复述预约信息。','positive','02｜关键信息确认准确',''],
  ['用户表示家长不在身边，AI 约定第二天晚上回访。','识别当前不便并完成明确的回访约定。','positive','04｜识别不便并合理约回',''],
  ['用户表示已经购买其他课程，AI 礼貌询问后续是否需要资料。','尊重用户现状，不强行推销并留下可选帮助。','positive','08｜用户已有方案时合理应对',''],
  ['用户对价格有疑问，AI 解释了课程价格和支付方式。','先回应价格问题，再提供清晰的支付步骤。','positive','06｜家长提问后答非所问',''],
  ['用户说信号不好，AI 简短确认后约定短信发送资料。','及时切换沟通方式，避免在低质量通话中重复沟通。','positive','13｜无效方法重复/故障恢复不当',''],
  ['用户说正在开会，AI 立即结束并询问方便回访时间。','识别场景并暂停外呼推进，保留后续沟通机会。','positive','16｜应暂停、转接或结束时仍继续推进',''],
];

function makeKnowledge(i: number) {
  const t = knowledgeTemplates[i % knowledgeTemplates.length];
  const [question, answer, caseType, ruleName, reason] = t;
  return {
    id: 206 - i, question, answer, caseType, ruleNames: [ruleName],
    errorReason: caseType === 'negative' ? reason : '',
    correctReason: '应结合用户当前意图直接回应，并给出明确下一步。',
    correctAnswer: answer,
    tags: ['外呼回归', '本地模拟', caseType === 'positive' ? '正例' : '反例'],
    enabled: i !== 7 && i !== 19, createdBy: 'wanlongbj', updatedBy: 'wanlongbj',
    createdAt: `2026-12-${String(Math.max(1, 20 - (i % 18))).padStart(2, '0')}`,
    updatedAt: '2026-12-24',
    history: [
      { role: 'user', content: ['我现在不方便，晚点再聊。', '价格是多少？', '微信一直没有加上。', '我已经在开车了。'][i % 4] },
      { role: 'ai', content: ['好的，我明天晚上再联系您。', '我们课程内容很丰富，您可以先了解一下。', '您再试一下添加课程顾问。', '那我继续给您介绍一下课程。'][i % 4] },
    ],
    sources: [{ sourceType: '评测集提取', sourceName: 'AI 外呼质量回归样本', caseId: `case_3_${151 - i}` }],
    revisions: [], caseCount: 1,
  };
}

export const mockKnowledge = Array.from({ length: 30 }, (_, i) => makeKnowledge(i));

export const mockSessions = Array.from({ length: 48 }, (_, i) => ({
  id: i + 1, sessionKey: `mock-session-${String(i + 1).padStart(4, '0')}`,
  userId: `${546951222 + i}`, robotId: String(17 + (i % 3)),
  leadsSource: i % 3 === 0 ? '【自研AI外呼-1】猿辅导导活' : i % 3 === 1 ? '【活动投放】春季课程咨询' : '【自研AI外呼-2】老客回访',
  callTime: `2026-10-${String(25 + (i % 5)).padStart(2, '0')} ${String(9 + (i % 9)).padStart(2, '0')}:${String((i * 7) % 60).padStart(2, '0')}:00`,
  durationSec: 160 + i * 9, convertStatus: i % 5 === 0 ? '已转化' : i % 4 === 0 ? '跟进中' : '未转化',
  uploadedAt: `2026-12-${String(20 + (i % 5)).padStart(2, '0')} 09:${String((i * 3) % 60).padStart(2, '0')}:00`,
  userPrompt: ['每日标注模拟通话', '价格异议回归样本', '加微失败回归样本', '暂停场景回归样本'][i % 4],
}));

export const mockTasks = Array.from({ length: 12 }, (_, i) => ({
  id: i + 1, title: ['每日标注', 'AI外呼质量回归测试', '知识库验证任务', '价格异议专项回归', '暂停转接专项检查'][i % 5],
  deadline: i % 3 === 0 ? '2026-12-31' : null, perDay: 20, needsReview: i % 4 !== 0,
  status: i === 2 ? 'completed' : 'active', createdAt: `2026-12-${String(12 + (i % 10)).padStart(2, '0')}`,
  total: 48 - i * 2, done: 31 - i, rejected: i % 4, annotated: 38 - i, audited: 12 + (i % 5), unaudited: 6 + (i % 3),
}));

export const mockAiQueue = mockTasks.slice(0, 8).map((task, i) => ({
  id: 1001 + i, taskId: task.id, sessionId: i + 1,
  assignee: i % 3 === 0 ? 'wanlongbj' : '', status: i === 3 ? 'pending_review' : 'in_progress',
  taskTitle: task.title, aiSuggested: 2 + (i % 4), aiAccepted: i % 3, aiPending: 1 + (i % 3),
  aiRunAt: `2026-12-24 ${String(10 + i).padStart(2, '0')}:2${i}:00`,
  sessionInfo: { userId: mockSessions[i].userId, callTime: mockSessions[i].callTime },
}));

export const mockAiStats = {
  overview: {
    totalSuggestions: 29, suggested: 8, accepted: 15, dismissed: 6, acceptRate: 15 / 21,
    modified: 3, acceptedReviewed: 12, acceptedRejected: 3, reviewPassRate: 0.8,
    aiInvolvedItems: 8, missedTurns: 4, humanOnlyTurns: 2, missedByReview: 2,
    itemsWithAi: 8, itemsTotal: 12,
  },
  byRule: [
    { rule: '06｜家长提问后答非所问', suggested: 10, accepted: 6, dismissed: 2, acceptRate: 0.75 },
    { rule: '13｜无效方法重复/故障恢复不当', suggested: 8, accepted: 4, dismissed: 2, acceptRate: 0.667 },
    { rule: '16｜应暂停、转接或结束时仍继续推进', suggested: 11, accepted: 5, dismissed: 2, acceptRate: 0.714 },
  ],
  byModel: [
    { modelId: 'deepseek-v4.1-flash', total: 18, accepted: 10, dismissed: 4, suggested: 4, acceptRate: 0.714 },
    { modelId: 'GLM-4.6', total: 11, accepted: 5, dismissed: 2, suggested: 4, acceptRate: 0.714 },
  ],
};

export const mockEvalsets = [
  { id: 1, name: 'AI 外呼质量回归集', description: '覆盖答非所问、重复行为、暂停收线和事实一致性等核心问题。', createdBy: 'wanlongbj', createdAt: '2026-12-18T09:30:00+08:00', itemCount: 8 },
  { id: 2, name: '知识库 RAG 对照集', description: '用于比较启用知识库与不启用知识库时的模型表现。', createdBy: 'wanlongbj', createdAt: '2026-12-20T14:10:00+08:00', itemCount: 5 },
  { id: 3, name: '暂停与拒绝专项集', description: '用户不方便、明确拒绝和要求回访场景。', createdBy: 'wanlongbj', createdAt: '2026-12-22T11:05:00+08:00', itemCount: 4 },
];

export const mockEvalsetSamples = mockEvalsets.flatMap((set, setIndex) =>
  Array.from({ length: set.itemCount ?? 0 }, (_, i) => {
    const session = mockSessions[(setIndex * 8 + i) % mockSessions.length];
    const ruleNames = [
      '06｜家长提问后答非所问', '13｜无效方法重复/故障恢复不当', '16｜应暂停、转接或结束时，仍继续推进',
      '05｜死循环', '18｜被打断后重复原话', '模型幻觉', '重复回复', '错误附和',
    ];
    const problemType = ruleNames[(setIndex * 3 + i) % ruleNames.length];
    return {
      id: set.id * 100 + i + 1, evalsetId: set.id, taskItemId: 1000 + set.id * 10 + i,
      sessionId: session.id, turnIndex: 3 + (i % 4), speaker: 'assistant', problemTypes: [problemType],
      severity: i % 4 === 0 ? '高' : i % 3 === 0 ? '低' : '中',
      comment: ['用户已明确询问价格，AI 未直接回答。', '用户表示没有加到微信，AI 仍重复原方法。', '用户明确表示正在开车，AI 继续推进课程介绍。', '连续两轮输出实质相同的开场话术。'][i % 4],
      expectedBehavior: ['直接回答用户当前问题，再补充必要说明。', '识别方法失败并提供短信或人工备用链路。', '先暂停推进并约定合适的回访时间。', '根据用户新反馈调整回复，不机械重播。'][i % 4],
      contextTurns: 6 + i, annotator: 'wanlongbj', createdAt: '2026-12-23T10:20:00+08:00', missed: false,
      taskId: session.id, taskTitle: mockTasks[session.id % mockTasks.length].title, sessionUserId: session.userId,
      userPrompt: session.userPrompt, addedAt: '2026-12-23T10:30:00+08:00',
      category: ['理解与承接', '业务说明、操作引导与故障处理', '收线与边界控制', '表达与异常控制'][i % 4],
      subCategory: '回归测试样本',
    };
  })
);

export const mockEvalsetTurns = (sessionId: number) => {
  const session = mockSessions.find((s) => s.id === sessionId) ?? mockSessions[0];
  const texts = ['您好，请问您是孩子的家长吗？', '嗯，我现在不太方便。', '好的，那我简单介绍一下课程。', '价格是多少？', '我们课程内容很丰富，您可以先了解一下。', '微信一直没有加上。', '您再试一下添加课程顾问。'];
  return texts.map((text, i) => ({ turnIndex: i + 1, role: i % 2 === 0 ? 'assistant' : 'user', text, flags: [], waitMs: i % 2 ? 5000 : 1500, startSec: i * 8 }));
};
