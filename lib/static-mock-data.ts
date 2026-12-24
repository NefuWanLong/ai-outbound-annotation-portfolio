// Browser-safe data for the GitHub Pages portfolio build. Keep this file free
// of server-only imports (pg, fs, crypto, and database helpers).
export const staticRules = [
  ['06｜家长提问后答非所问', '业务说明、操作引导与故障处理'],
  ['13｜无效方法重复/故障恢复不当', '业务说明、操作引导与故障处理'],
  ['16｜应暂停、转接或结束时仍继续推进', '收线与边界控制'],
  ['05｜死循环', '表达与异常控制'],
  ['18｜被打断后重复原话', '表达与异常控制'],
  ['22｜读出思考过程', '表达与异常控制'],
  ['重复回复', '表达与异常控制'],
  ['错误附和', '理解与承接'],
  ['模型幻觉', '知识与一致性'],
].map((row, i) => ({ id: i + 1, name: row[0], category: row[1], subCategory: '回归测试', description: `按可观察对话事实判断是否命中「${row[0]}」。`, prompt: `判定要点：只依据对话事实和业务上下文判断“${row[0]}”，标记具体轮次，避免与更具体规则重复。`, aiEnabled: true, version: 1 }));

export const staticSessions = Array.from({ length: 48 }, (_, i) => ({
  id: i + 1, sessionKey: `mock-session-${String(i + 1).padStart(4, '0')}`, userId: `${546951222 + i}`, robotId: String(17 + i % 3),
  leadsSource: i % 2 ? '【活动投放】春季课程咨询' : '【自研AI外呼-1】猿辅导导活',
  callTime: `2026-10-${String(25 + i % 5).padStart(2, '0')} 10:${String(i % 60).padStart(2, '0')}:00`, durationSec: 160 + i * 9,
  convertStatus: i % 4 ? '未转化' : '跟进中', uploadedAt: '2026-12-24 09:20:00', userPrompt: ['价格异议回归样本', '加微失败回归样本', '暂停场景回归样本'][i % 3],
}));

export const staticTasks = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, title: ['每日标注', 'AI外呼质量回归测试', '知识库验证任务'][i % 3], deadline: '2026-12-31', perDay: 20, needsReview: true, status: i === 2 ? 'completed' : 'active', createdAt: '2026-12-24', total: 48 - i, done: 31 - i, rejected: i % 4, annotated: 38 - i, audited: 12, unaudited: 6 }));

export const staticEvalsets = [
  { id: 1, name: 'AI 外呼质量回归集', description: '覆盖答非所问、重复行为、暂停收线和事实一致性等核心问题。', createdBy: 'wanlongbj', createdAt: '2026-12-18T09:30:00+08:00', itemCount: 8 },
  { id: 2, name: '知识库 RAG 对照集', description: '用于比较启用知识库与不启用知识库时的模型表现。', createdBy: 'wanlongbj', createdAt: '2026-12-20T14:10:00+08:00', itemCount: 5 },
  { id: 3, name: '暂停与拒绝专项集', description: '用户不方便、明确拒绝和要求回访场景。', createdBy: 'wanlongbj', createdAt: '2026-12-22T11:05:00+08:00', itemCount: 4 },
];

export const staticEvalsetSamples = staticEvalsets.flatMap((set, si) => Array.from({ length: set.itemCount }, (_, i) => ({
  id: set.id * 100 + i + 1, evalsetId: set.id, taskItemId: 1000 + set.id * 10 + i, sessionId: si * 8 + i + 1, turnIndex: 3 + i % 4, speaker: 'assistant',
  problemTypes: [staticRules[(si * 3 + i) % staticRules.length].name], severity: i % 4 === 0 ? '高' : i % 3 === 0 ? '低' : '中',
  comment: ['用户询问价格，AI 未直接回答。', '用户表示没有加到微信，AI 仍重复原方法。', '用户明确表示正在开车，AI 继续推进。', '连续两轮输出实质相同的开场话术。'][i % 4],
  expectedBehavior: '根据用户当前意图直接回应，并给出明确下一步。', contextTurns: 6 + i, annotator: 'wanlongbj', createdAt: '2026-12-23T10:20:00+08:00', missed: false,
  taskId: si * 8 + i + 1, taskTitle: 'AI外呼质量回归测试', sessionUserId: staticSessions[si * 8 + i].userId, userPrompt: staticSessions[si * 8 + i].userPrompt, addedAt: '2026-12-23T10:30:00+08:00', category: staticRules[(si * 3 + i) % staticRules.length].category, subCategory: '回归测试',
})));

export const staticKnowledge = Array.from({ length: 30 }, (_, i) => ({ id: 206 - i, question: ['用户询问课程价格，AI 没有回答。', '用户没有加到微信，AI 重复原方法。', '用户正在开车，AI 仍继续推进。'][i % 3], answer: '应结合用户当前意图直接回应，并给出明确下一步。', caseType: i % 3 === 0 ? 'negative' : 'positive', ruleNames: [staticRules[i % staticRules.length].name], errorReason: '未回应用户当前问题', correctAnswer: '先回应当前问题，再补充必要说明。', tags: ['外呼回归', '本地模拟'], enabled: true, createdBy: 'wanlongbj', updatedBy: 'wanlongbj', sources: [], revisions: [], caseCount: 1 }));

export const staticModels = [{ id: 'gpt-6.1-sol', owner: 'openai', contextWindow: 200000, maxOutputTokens: 32000 }, { id: 'deepseek-v4.1-flash', owner: 'deepseek', contextWindow: 128000, maxOutputTokens: 16000 }, { id: 'GLM-4.6', owner: 'zhipu', contextWindow: 128000, maxOutputTokens: 16000 }];
export const staticPrompts = [{ key: 'annotation.base', title: '基础Agent', version: 0, content: '你是专业的对话质量标注专家，负责识别多轮对话中 AI 侧的问题轮次并按规则分类。' }, { key: 'annotation.system', title: '任务、规则包装与输出要求', version: 0, content: '逐轮审查多轮对话，只输出 JSON 数组。' }, { key: 'knowledge.reference', title: '动态知识注入', version: 0, content: '仅在用户意图、上下文和适用条件一致时参考知识。' }];
export const staticAiQueue = staticTasks.slice(0, 8).map((task, i) => ({ id: 1001 + i, taskId: task.id, sessionId: i + 1, assignee: 'wanlongbj', status: 'in_progress', taskTitle: task.title, aiSuggested: 2 + i % 4, aiAccepted: i % 3, aiPending: 1 + i % 3, aiRunAt: '2026-12-24 10:20:00', sessionInfo: { userId: staticSessions[i].userId, callTime: staticSessions[i].callTime } }));
export const staticAiStats = { overview: { totalSuggestions: 29, suggested: 8, accepted: 15, dismissed: 6, acceptRate: 0.714, modified: 3, acceptedReviewed: 12, acceptedRejected: 3, reviewPassRate: 0.8, aiInvolvedItems: 8, missedTurns: 4, humanOnlyTurns: 2, missedByReview: 2, itemsWithAi: 8, itemsTotal: 12 }, byRule: [], byModel: [] };
