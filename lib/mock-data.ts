// This repository is the standalone offline portfolio build; never require production services.
export const isLocalMockMode = () => true;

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
