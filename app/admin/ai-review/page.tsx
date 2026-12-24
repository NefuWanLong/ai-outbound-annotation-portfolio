'use client';

import { useCallback, useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import { KnowledgeRequestHistory } from '@/app/_components/knowledge-request-history';
import { EmptyHint, Toast } from '@/app/_components/ui';
import { useIdentity } from '@/app/_components/identity';
import { IconRun, IconRerun, IconBolt, IconCheck, IconX } from '@/app/_components/icons';
import { SEVERITIES } from '@/lib/types';
import type { Turn } from '@/lib/types';

interface AiLabel {
  id: number;
  turnIndex: number;
  speaker: string;
  problemTypes: string[];
  severity: string;
  comment: string | null;
  modelId: string | null;
  status: 'suggested' | 'accepted' | 'dismissed';
  reviewedBy: string | null;
  createdAt: string;
}

interface ItemRow {
  id: number;
  taskId: number;
  sessionId: number;
  assignee: string;
  status: string;
  taskTitle: string;
  aiSuggested: number;
  aiAccepted: number;
  aiPending: number;
  aiRunAt: string | null;
  sessionInfo?: { userId: string; callTime: string | null };
}

interface AiLabelDetail {
  turnIndex: number;
  problemTypes: string[];
  severity: string;
  comment: string | null;
  status: string;
  modelId: string | null;
}

// 统计口径（与 lib/ai-stats.ts 对应）：全局总量，不区分批次
interface AiStatsOverview {
  totalSuggestions: number;
  suggested: number;
  accepted: number;
  dismissed: number;
  acceptRate: number | null;
  modified: number;
  acceptedReviewed: number;
  acceptedRejected: number;
  reviewPassRate: number | null;
  aiInvolvedItems: number;
  missedTurns: number;
  humanOnlyTurns: number;
  missedByReview: number;
  itemsWithAi: number;
  itemsTotal: number;
}
interface AiStatsByRule {
  rule: string;
  suggested: number;
  accepted: number;
  dismissed: number;
  acceptRate: number | null;
}
interface AiStatsByModel {
  modelId: string;
  total: number;
  accepted: number;
  dismissed: number;
  suggested: number;
  acceptRate: number | null;
}
interface AiStats {
  overview: AiStatsOverview;
  byRule: AiStatsByRule[];
  byModel: AiStatsByModel[];
}

const pct = (v: number | null) => (v === null ? '—' : `${(v * 100).toFixed(1)}%`);

function AiReviewInner() {
  const { identity } = useIdentity();
  const [items, setItems] = useState<ItemRow[]>([]);
  const [stats, setStats] = useState<AiStats | null>(null);
  const batchLock = useRef(false);
  const [loading, setLoading] = useState(true);
  const [runningIds, setRunningIds] = useState<Set<number>>(new Set());
  // 批量运行进度（仅批量路径使用；单条运行为 null）
  const [batch, setBatch] = useState<{ done: number; total: number } | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<{
    item: ItemRow;
    aiLabels: AiLabel[];
    turns: (Turn & { startSec?: number | null })[];
  } | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: 'ok' | 'err' } | null>(null);

  const showToast = (msg: string, type: 'ok' | 'err') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [res, statsRes] = await Promise.all([fetch('/api/ai-queue'), fetch('/api/ai-stats')]);
      const data = await res.json();
      const statsData = await statsRes.json();
      if (data.success) setItems(data.items);
      else showToast(data.error ?? '加载失败', 'err');
      if (statsData.success) {
        setStats({ overview: statsData.overview, byRule: statsData.byRule, byModel: statsData.byModel });
      } else { setStats(null); showToast(statsData.error ?? '统计加载失败','err'); }
    } catch {
      showToast('网络错误', 'err');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // 标记/取消某条任务项「运行中」
  const setRunning = (itemId: number, on: boolean) => {
    setRunningIds((prev) => {
      const next = new Set(prev);
      if (on) next.add(itemId);
      else next.delete(itemId);
      return next;
    });
  };

  // 核心执行（不含 loading 刷新）：供单条与批量复用
  const runAiCore = async (itemId: number, regenerate = false, batchId?: string) => {
    setRunning(itemId, true);
    try {
      const res = await fetch(`/api/task-items/${itemId}/ai-labels`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ regenerate, batchId }),
      });
      const data = await res.json();
      if (data.success) {
        showToast(
          `AI 预标注完成：${data.validCount} 条建议${data.discarded > 0 ? `（丢弃 ${data.discarded} 条无效）` : ''}`,
          'ok'
        );
        if (expandedId === itemId) await openDetail(itemId);
      } else {
        showToast(data.error ?? 'AI 预标注失败', 'err');
      }
    } catch {
      showToast('网络错误，AI 预标注失败', 'err');
    }
    setRunning(itemId, false);
  };

  // 运行 AI 预标注（单条：完成后刷新队列）
  const runAi = async (itemId: number, regenerate = false) => {
    await runAiCore(itemId, regenerate);
    await load();
  };

  // 批量：有界并发（4）跑所有未跑过的任务项。
  // 每条完成即刷新列表（用户实时看到已完成数量增长），全部完成后最终刷新一次。
  // 并发保持 4：服务端有 60s 滑动窗口限流兜底（lib/gateway-rate-limit.ts），
  // 短任务扎堆时请求会在服务端排队等窗口名额，不会突破平台 RPM 限额。
  const runAll = async () => {
    if (batchLock.current) return;
    const targets = items.filter((i) => i.status !== 'approved' && !i.aiRunAt && i.aiPending === 0);
    if (targets.length === 0) {
      showToast('没有待跑 AI 的任务项', 'err');
      return;
    }
    if (runningIds.size > 0) {
      showToast('还有任务项在 AI 标注中，请稍候', 'err');
      return;
    }
    batchLock.current = true;
    setBatch({ done: 0, total: targets.length });
    try {
    const created = await fetch('/api/ai-batches', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestKey:crypto.randomUUID(),source:'ai-review',itemIds:targets.map(t=>t.id),regenerate:false})}).then(r=>r.json());
    if (!created.success) throw new Error(created.error ?? '创建批次失败');
    const batchId: string = created.batch.id;
    const CONCURRENCY = 4;
    let done = 0;
    setBatch({ done: 0, total: targets.length });
    let cursor = 0;
    const worker = async () => {
      while (cursor < targets.length) {
        const t = targets[cursor++];
        await runAiCore(t.id, false, batchId);
        done += 1;
        setBatch({ done, total: targets.length });
        // 每完成一条立即刷新队列（aiRunAt/计数实时更新），不 await 阻塞 worker
        void load();
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, targets.length) }, worker));
    } catch(e) { showToast(e instanceof Error ? e.message : '批次创建失败','err'); }
    finally { batchLock.current=false; setBatch(null); await load(); }
  };

  // 打开详情（抽屉式展开）
  const openDetail = async (itemId: number) => {
    if (expandedId === itemId) {
      setExpandedId(null);
      setDetail(null);
      return;
    }
    setExpandedId(itemId);
    setDetail(null);
    try {
      const [labelsRes, turnsRes] = await Promise.all([
        fetch(`/api/task-items/${itemId}/ai-labels`),
        fetch(`/api/task-items/${itemId}/labels`),
      ]);
      const labelsData = await labelsRes.json();
      const turnsData = await turnsRes.json();
      if (labelsData.success && turnsData.success) {
        setDetail({ item: items.find((i) => i.id === itemId)!, aiLabels: labelsData.aiLabels, turns: turnsData.turns });
      }
    } catch {
      showToast('加载详情失败', 'err');
    }
  };

  // 审核：采纳 / 拒绝（单条）
  const review = async (itemId: number, labelId: number, decision: 'accept' | 'dismiss') => {
    setReviewing(true);
    try {
      const res = await fetch(`/api/ai-queue/${itemId}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ labelId, decision, reviewer: identity?.name ?? '' }),
      });
      const data = await res.json();
      if (data.success) {
        showToast(decision === 'accept' ? '已采纳，写入人工标注' : '已拒绝该建议', 'ok');
        await openDetail(itemId);
        await load();
      } else {
        showToast(data.error ?? '审核失败', 'err');
      }
    } catch {
      showToast('网络错误', 'err');
    }
    setReviewing(false);
  };

  const statusText: Record<string, { label: string; cls: string }> = {
    suggested: { label: '待人工审', cls: 'bg-amber-50 text-amber-700' },
    accepted: { label: '已采纳', cls: 'bg-emerald-50 text-emerald-700' },
    dismissed: { label: '已拒绝', cls: 'bg-zinc-100 text-zinc-500' },
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-zinc-900">AI 预标注工作台</h1>
          <p className="mt-1 text-sm text-zinc-500">
            AI 按各规则配置的 Prompt 自动预标注 → 人工逐条审核（采纳进人工标注 / 拒绝）。Prompt 在「标注规则」页维护。
          </p>
        </div>
        <button
          onClick={runAll}
          disabled={runningIds.size > 0 || loading || batch !== null}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {batch !== null ? (
            `AI 标注中… ${batch.done}/${batch.total}`
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <IconRun className="h-3.5 w-3.5" />
              批量运行 AI 预标注（4 路并发）
            </span>
          )}
        </button>
      </div>


      {/* 准确率统计面板 */}
      {stats ? <AiStatsPanel stats={stats} /> : null}

      <div className="rounded-2xl bg-white p-5 shadow-sm">
        {loading ? (
          <div className="py-12 text-center text-sm text-zinc-400">加载中…</div>
        ) : items.length === 0 ? (
          <EmptyHint text="暂无任务项。请先在「任务管理」创建任务并派发会话" />
        ) : (
          <div className="divide-y divide-zinc-100">
            {items.map((it) => (
              <div key={it.id}>
                <div className="flex items-center gap-3 py-3.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-medium text-zinc-800">{it.taskTitle}</span>
                      <span className="text-zinc-400">·</span>
                      <span className="text-zinc-500">用户 {it.sessionInfo?.userId ?? '-'}</span>
                      <span className="text-zinc-400">·</span>
                      <span className="text-zinc-500">{it.assignee ? `负责人 ${it.assignee}` : '开放任务（所有人可标注）'}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded bg-zinc-100 px-2 py-0.5 text-zinc-600">
                        AI 建议 {it.aiSuggested} 条（待审 {it.aiPending}）
                      </span>
                      {it.aiAccepted > 0 ? (
                        <span className="rounded bg-emerald-50 px-2 py-0.5 text-emerald-600">
                          已采纳 {it.aiAccepted}
                        </span>
                      ) : null}
                      <span className="text-zinc-400">
                        {it.aiRunAt ? `上次运行：${new Date(it.aiRunAt).toLocaleString('zh-CN')}` : '未运行过 AI'}
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      onClick={() => runAi(it.id)}
                      disabled={runningIds.size > 0 || batch !== null}
                      className="rounded-lg border border-indigo-300 px-3 py-1.5 text-xs font-medium text-indigo-600 hover:bg-indigo-50 disabled:opacity-50"
                    >
                      {runningIds.has(it.id) ? (
                        'AI 标注中…'
                      ) : it.aiRunAt ? (
                        <span className="inline-flex items-center gap-1">
                          <IconRerun className="h-3 w-3" />
                          重跑 AI
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <IconRun className="h-3 w-3" />
                          运行 AI
                        </span>
                      )}
                    </button>
                    <button
                      onClick={() => openDetail(it.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                        expandedId === it.id
                          ? 'bg-zinc-700 text-white'
                          : 'border border-zinc-300 text-zinc-600 hover:bg-zinc-50'
                      }`}
                    >
                      {expandedId === it.id ? '收起' : `审核 (${it.aiPending})`}
                    </button>
                  </div>
                </div>

                {/* 详情抽屉 */}
                {expandedId === it.id ? (
                  <div className="pb-4">
                    <KnowledgeRequestHistory key={`${it.id}-${runningIds.has(it.id)}`} itemId={it.id} />
                    {!detail ? (
                      <div className="rounded-xl bg-zinc-50 py-6 text-center text-xs text-zinc-400">
                        加载详情中…
                      </div>
                    ) : detail.aiLabels.length === 0 ? (
                      <div className="rounded-xl bg-zinc-50 py-6 text-center text-xs text-zinc-500">
                        还没有 AI 预标注结果，点上方「运行 AI」生成
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {detail.aiLabels.map((al) => {
                          const turn = detail.turns.find((t) => t.turnIndex === al.turnIndex);
                          const st = statusText[al.status] ?? statusText.suggested;
                          return (
                            <div key={al.id} className="rounded-xl border border-zinc-200 p-4">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-xs font-medium text-white">
                                  第 {al.turnIndex} 轮
                                </span>
                                {al.problemTypes.map((p) => (
                                  <span
                                    key={p}
                                    className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700"
                                  >
                                    {p}
                                  </span>
                                ))}
                                <span
                                  className={`rounded px-1.5 py-0.5 text-xs font-medium ${
                                    al.severity === '高'
                                      ? 'bg-red-50 text-red-600'
                                      : al.severity === '中'
                                        ? 'bg-amber-50 text-amber-600'
                                        : 'bg-zinc-100 text-zinc-500'
                                  }`}
                                >
                                  {al.severity}
                                </span>
                                <span className={`ml-auto rounded px-2 py-0.5 text-xs ${st.cls}`}>
                                  {st.label}
                                </span>
                              </div>
                              <p className="mt-2 text-xs leading-relaxed text-zinc-500">
                                <span className="font-medium text-zinc-600">AI 说明：</span>
                                {al.comment || '（无）'}
                                <span className="ml-2 text-zinc-400">· 模型 {al.modelId ?? '-'}</span>
                              </p>
                              {turn ? (
                                <div className="mt-2 rounded-lg bg-zinc-50 px-3 py-2 text-xs leading-relaxed text-zinc-600">
                                  <span className="font-medium">
                                    {turn.role === 'assistant' ? 'AI' : '用户'}原文：
                                  </span>
                                  {turn.text.length > 200 ? `${turn.text.slice(0, 200)}…` : turn.text}
                                </div>
                              ) : null}
                              {al.status === 'suggested' ? (
                                <div className="mt-3 flex gap-2">
                                  <button
                                    onClick={() => review(it.id, al.id, 'accept')}
                                    disabled={reviewing}
                                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                                  >
                                    <span className="inline-flex items-center gap-1">
                                      <IconCheck className="h-3 w-3" strokeWidth={3} />
                                      采纳（写入人工标注）
                                    </span>
                                  </button>
                                  <button
                                    onClick={() => review(it.id, al.id, 'dismiss')}
                                    disabled={reviewing}
                                    className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-50 disabled:opacity-50"
                                  >
                                    <span className="inline-flex items-center gap-1">
                                      <IconX className="h-3 w-3" strokeWidth={3} />
                                      拒绝
                                    </span>
                                  </button>
                                </div>
                              ) : (
                                <p className="mt-2 text-xs text-zinc-400">
                                  审核人：{al.reviewedBy ?? '-'}
                                </p>
                              )}
                            </div>
                          );
                        })}
                        {/* 一键全部采纳（仍逐条可改） */}
                        {detail.aiLabels.some((a) => a.status === 'suggested') ? (
                          <button
                            onClick={async () => {
                              for (const al of detail.aiLabels.filter((a) => a.status === 'suggested')) {
                                await review(it.id, al.id, 'accept');
                              }
                            }}
                            disabled={reviewing}
                            className="w-full rounded-xl border border-dashed border-emerald-300 py-2.5 text-sm font-medium text-emerald-600 hover:bg-emerald-50 disabled:opacity-50"
                          >
                            <span className="inline-flex items-center justify-center gap-1.5">
                              <IconBolt className="h-3.5 w-3.5" />
                              全部采纳剩余建议（随后可逐条修改）
                            </span>
                          </button>
                        ) : null}
                        <div className="pt-1 text-right">
                          <Link
                            href={`/annotate/work/${it.id}`}
                            className="text-xs font-medium text-indigo-600 hover:underline"
                          >
                            打开标注工作台查看全部 →
                          </Link>
                        </div>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl bg-zinc-50 p-4 text-xs leading-relaxed text-zinc-500">
        <p className="font-medium text-zinc-600">AI 预标注 → 人工审核机制</p>
        <p className="mt-1">
          · AI 结果只是「建议」（suggested），不会直接生效；人工「采纳」后才写入该任务项的人工标注（草稿态），
          并携带 AI 溯源信息。
          <br />· 已有人工标注的任务项默认不可重跑 AI，避免覆盖人工劳动；确需重跑请勾选重新生成。
          <br />· 已验收通过（approved）的任务项不参与 AI 预标注。
        </p>
      </div>
      {toast ? <Toast msg={toast.msg} type={toast.type} /> : null}
    </div>
  );
}

// 口径说明气泡（CSS group-hover 立即显示，规避 title 1s 延迟与 iframe 限制）
function StatNote({ text }: { text: string }) {
  return (
    <span className="group relative ml-1 inline-flex align-middle">
      <span className="inline-flex h-3.5 w-3.5 cursor-help items-center justify-center rounded-full bg-zinc-200 text-[9px] font-bold text-zinc-500">
        i
      </span>
      <span className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-1.5 w-64 -translate-x-1/2 rounded-lg bg-zinc-800 px-3 py-2 text-[11px] font-normal leading-relaxed text-white opacity-0 shadow-lg transition-opacity duration-100 group-hover:opacity-100">
        {text}
      </span>
    </span>
  );
}

// 准确率统计面板：三层指标卡 + 按规则细分条形图 + 按模型对比
function AiStatsPanel({ stats }: { stats: AiStats }) {
  const o = stats.overview;
  const maxRuleTotal = Math.max(1, ...stats.byRule.map((r) => r.suggested));

  return (
    <div className="space-y-4">
      {/* 核心四指标：采纳 / 未采纳 / 修改 / 漏标 */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="flex items-center text-xs font-medium text-zinc-500">
            采纳
            <StatNote text="人工审核后采纳的 AI 建议总数。" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-emerald-600">{o.accepted}</span>
            <span className="text-xs text-zinc-400">采纳率 {pct(o.acceptRate)}</span>
          </div>
        </div>
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="flex items-center text-xs font-medium text-zinc-500">
            未采纳
            <StatNote text="人工审核后拒绝的 AI 建议总数。" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-zinc-500">{o.dismissed}</span>
            <span className="text-xs text-zinc-400">待审 {o.suggested}</span>
          </div>
        </div>
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="flex items-center text-xs font-medium text-zinc-500">
            修改
            <StatNote text="已采纳但同轮人工标注内容有调整（问题类型 / 严重度 / 标注原因任一不同）的建议数。" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-amber-600">{o.modified}</span>
          </div>
        </div>
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="flex items-center text-xs font-medium text-zinc-500">
            漏标
            <StatNote text="AI 参与的任务项中，人工标出问题而 AI 没有建议的轮次数。括号内为其中质检人判定「漏标」的数量。" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-orange-600">{o.missedTurns}</span>
            <span className="text-xs text-zinc-400">（审查认定 {o.missedByReview}）</span>
          </div>
        </div>
      </div>

      {/* 次级指标：审查达标率 / 覆盖面 */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="flex items-center text-xs font-medium text-zinc-500">
            审查达标率
            <StatNote text="已采纳且通过质检审查的建议 ÷ 已采纳且有质检结论的建议（通过 + 驳回）。漏标补标的轮次不参与分母。" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-emerald-600">{pct(o.reviewPassRate)}</span>
            <span className="text-xs text-zinc-400">
              通过 {o.acceptedReviewed} / 驳回 {o.acceptedRejected}
            </span>
          </div>
        </div>
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="flex items-center text-xs font-medium text-zinc-500">
            AI 覆盖面
            <StatNote text="有 AI 产出的任务项数 ÷ 任务项总数。" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-indigo-600">
              {o.itemsTotal > 0 ? pct(o.itemsWithAi / o.itemsTotal) : '—'}
            </span>
            <span className="text-xs text-zinc-400">
              AI 覆盖 {o.itemsWithAi}/{o.itemsTotal} 项
            </span>
          </div>
        </div>
      </div>

      {/* 展开明细：按规则 / 按模型 */}
      <details className="rounded-2xl bg-white p-4 shadow-sm">
        <summary className="cursor-pointer select-none text-sm font-medium text-zinc-700">
          查看细分统计
          <span className="ml-2 text-xs font-normal text-zinc-400">
            AI 建议共 {o.totalSuggestions} 条（待审 {o.suggested}）
          </span>
        </summary>
        <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* 按规则 */}
          <div>
            <p className="mb-2 text-xs font-medium text-zinc-500">
              按标注规则
              <StatNote text="按建议的问题类型展开计数：一条建议命中多个规则时会分别计入，故各规则之和可能大于建议总条数。" />
            </p>
            {stats.byRule.length === 0 ? (
              <p className="text-xs text-zinc-400">暂无数据</p>
            ) : (
              <div className="space-y-2">
                {stats.byRule.map((r) => (
                  <div key={r.rule}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="truncate pr-2 text-zinc-700" title={r.rule}>{r.rule}</span>
                      <span className="shrink-0 text-zinc-500">
                        {r.suggested} 条 · 采纳 {r.accepted} · 拒 {r.dismissed} ·{' '}
                        <span className="font-medium text-indigo-600">{pct(r.acceptRate)}</span>
                      </span>
                    </div>
                    <div className="mt-1 flex h-2 overflow-hidden rounded-full bg-zinc-100">
                      <div
                        className="h-full bg-emerald-400"
                        style={{ width: `${(r.accepted / maxRuleTotal) * 100}%` }}
                        title={`采纳 ${r.accepted}`}
                      />
                      <div
                        className="h-full bg-zinc-300"
                        style={{ width: `${(r.dismissed / maxRuleTotal) * 100}%` }}
                        title={`拒绝 ${r.dismissed}`}
                      />
                      <div
                        className="h-full bg-indigo-200"
                        style={{ width: `${((r.suggested - r.accepted - r.dismissed) / maxRuleTotal) * 100}%` }}
                        title={`待审 ${r.suggested - r.accepted - r.dismissed}`}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          {/* 按模型 */}
          <div>
            <p className="mb-2 text-xs font-medium text-zinc-500">按模型对比</p>
            {stats.byModel.length === 0 ? (
              <p className="text-xs text-zinc-400">暂无数据</p>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-zinc-100 text-left text-zinc-400">
                    <th className="py-1.5 pr-2 font-normal">模型</th>
                    <th className="py-1.5 pr-2 text-right font-normal">建议</th>
                    <th className="py-1.5 pr-2 text-right font-normal">采纳</th>
                    <th className="py-1.5 pr-2 text-right font-normal">拒绝</th>
                    <th className="py-1.5 text-right font-normal">采纳率</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.byModel.map((m) => (
                    <tr key={m.modelId} className="border-b border-zinc-50 text-zinc-700">
                      <td className="py-1.5 pr-2">{m.modelId}</td>
                      <td className="py-1.5 pr-2 text-right">{m.total}</td>
                      <td className="py-1.5 pr-2 text-right text-emerald-600">{m.accepted}</td>
                      <td className="py-1.5 pr-2 text-right text-zinc-400">{m.dismissed}</td>
                      <td className="py-1.5 text-right font-medium text-indigo-600">{pct(m.acceptRate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-zinc-400">
          口径：采纳率 = 采纳 ÷（采纳 + 拒绝）；达标率 = 采纳且质检通过 ÷（采纳且通过 + 采纳且驳回）。
          待人工审核的建议（{o.suggested} 条）不计入采纳率分母，避免虚低。
        </p>
      </details>
    </div>
  );
}

export default function AdminAiReviewPage() {
  return (
      <AiReviewInner />
  );
}
