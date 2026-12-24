'use client';

/**
 * GitHub Pages has no server runtime. In the portfolio build we keep the real
 * screens and route interactions, but replace same-origin API calls with the
 * same local mock data used by the offline preview. External requests keep the
 * browser's native fetch implementation.
 */
import { useEffect } from 'react';
import { staticAiQueue, staticAiStats, staticEvalsetSamples, staticEvalsets, staticKnowledge, staticModels, staticPrompts, staticRules, staticSessions, staticTasks } from '@/lib/static-mock-data';

const JSON_HEADERS = { 'content-type': 'application/json' };
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: JSON_HEADERS });

function pathnameOf(input: RequestInfo | URL) {
  const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  return new URL(raw, window.location.origin).pathname.replace(/^\/ai-outbound-annotation-portfolio/, '');
}

function responseFor(input: RequestInfo | URL, init?: RequestInit): Response | null {
  const path = pathnameOf(input);
  const method = (init?.method ?? (typeof input !== 'string' && !(input instanceof URL) ? input.method : 'GET')).toUpperCase();
  const parts = path.split('/').filter(Boolean);
  const body = (() => {
    try { return init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {}; } catch { return {}; }
  })();

  if (path === '/api/auth/session') return json({ success: true, user: { ldap: 'wanlongbj' } });
  if (path === '/api/members') return json({ success: true, members: [{ id: 1, name: 'wanlongbj', role: 'admin' }] });
  if (path === '/api/custom-tags') {
    if (method === 'GET') return json({ success: true, tags: staticRules, canEdit: true });
    return json({ success: true, tags: staticRules, canEdit: true });
  }
  if (path === '/api/knowledge') return json({ success: true, entries: staticKnowledge, entry: staticKnowledge[0] });
  if (path === '/api/evalsets') {
    if (method === 'GET') return json({ success: true, evalsets: staticEvalsets });
    return json({ success: true, evalset: staticEvalsets[0] });
  }
  if (parts[0] === 'api' && parts[1] === 'evalsets' && /^\d+$/.test(parts[2] ?? '')) {
    const id = Number(parts[2]);
    const set = staticEvalsets.find((x) => x.id === id) ?? staticEvalsets[0];
    const samples = staticEvalsetSamples.filter((x) => x.evalsetId === id);
    if (parts[3] === 'items' || parts[3] === 'export') return json({ success: true, samples });
    return json({ success: true, evalset: set, samples, typeStats: [] });
  }
  if (path === '/api/evalsets/candidates') return json({ success: true, candidates: staticEvalsetSamples });
  if (path === '/api/sessions') return json({ success: true, total: staticSessions.length, page: 1, pageSize: 20, sessions: staticSessions });
  if (parts[0] === 'api' && parts[1] === 'sessions' && /^\d+$/.test(parts[2] ?? '')) {
    const id = Number(parts[2]);
    if (parts[3] === 'transcript') return json({ success: true, turns: [{ turnIndex: 1, role: 'assistant', text: '您好，请问您是孩子的家长吗？', flags: [], waitMs: 1500, startSec: 0 }, { turnIndex: 2, role: 'user', text: '价格是多少？', flags: [], waitMs: 5000, startSec: 8 }, { turnIndex: 3, role: 'assistant', text: '我们课程内容很丰富，您可以先了解一下。', flags: [], waitMs: 1500, startSec: 16 }], audio: null });
    return json({ success: true, session: staticSessions.find((x) => x.id === id) ?? staticSessions[0] });
  }
  if (parts[0] === 'api' && parts[1] === 'task-items' && /^\d+$/.test(parts[2] ?? '')) {
    const itemId = Number(parts[2]);
    const sessionId = ((itemId - 1) % staticSessions.length) + 1;
    const session = staticSessions[sessionId - 1];
    const sample = staticEvalsetSamples.find((x) => x.sessionId === sessionId) ?? staticEvalsetSamples[0];
    const turns = [
      { turnIndex: 1, role: 'assistant', text: '您好，请问您是孩子的家长吗？', flags: [], waitMs: 1500, startSec: 0 },
      { turnIndex: 2, role: 'user', text: '嗯，我现在不太方便，价格是多少？', flags: [], waitMs: 5000, startSec: 8 },
      { turnIndex: 3, role: 'assistant', text: '我们课程内容很丰富，您可以先了解一下。', flags: [], waitMs: 1500, startSec: 16 },
      { turnIndex: 4, role: 'user', text: '我问的是具体价格。', flags: [], waitMs: 5000, startSec: 25 },
      { turnIndex: 5, role: 'assistant', text: '好的，我再给您介绍一下课程内容。', flags: [], waitMs: 1500, startSec: 33 },
    ];
    const item = {
      id: itemId, taskId: sessionId, sessionId, assignee: 'wanlongbj', status: 'in_progress', rejectNote: null,
      taskTitle: 'AI外呼质量回归测试', deadline: '2026-12-31', needsReview: true,
      userId: session.userId, userPrompt: session.userPrompt, robotId: session.robotId,
      leadsSource: session.leadsSource, callTime: session.callTime, durationSec: session.durationSec,
      recordUrl: null, audioUrl: null, audioName: null,
    };
    if (parts[3] === 'labels') return json({ success: true, item, turns, labels: [{ id: itemId * 10, turnIndex: sample.turnIndex, speaker: 'assistant', problemTypes: sample.problemTypes, severity: sample.severity, comment: sample.comment, expectedBehavior: sample.expectedBehavior, contextRange: { start: Math.max(1, sample.turnIndex - 1), end: sample.turnIndex } }] });
    if (parts[3] === 'ai-labels') return json({ success: true, aiLabels: [{ turnIndex: sample.turnIndex, speaker: 'assistant', problemTypes: sample.problemTypes, severity: sample.severity, comment: sample.comment, expectedBehavior: sample.expectedBehavior }] });
    return json({ success: true, item, turns });
  }
  if (path === '/api/tasks') return json({ success: true, total: staticTasks.length, page: 1, pageSize: 20, tasks: staticTasks });
  if (path === '/api/task-items') return json({ success: true, items: staticAiQueue });
  if (path === '/api/ai-queue') return json({ success: true, items: staticAiQueue });
  if (path === '/api/ai-stats') return json({ success: true, ...staticAiStats });
  if (path === '/api/ai-models') return json({ success: true, models: staticModels, current: 'gpt-6.1-sol' });
  if (path === '/api/ai-gateway') return json({ success: true, configured: true, baseUrl: '本地模拟网关' });
  if (path === '/api/prompt-optimizer-config') return json({ success: true, config: {} });
  if (path === '/api/prompt-configuration') return json({ prompts: staticPrompts, canEdit: true });
  if (path.startsWith('/api/')) return json({ success: true, items: [], tags: staticRules, record: null });
  return null;
}

export default function StaticApiShim() {
  useEffect(() => {
    const isGithubPages = window.location.hostname.endsWith('github.io');
    if (process.env.NEXT_PUBLIC_GITHUB_PAGES !== '1' && !isGithubPages) return;
    const nativeFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => responseFor(input, init) ?? nativeFetch(input, init);
    return () => { window.fetch = nativeFetch; };
  }, []);
  return null;
}
