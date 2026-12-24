'use client';

import './knowledge.css'; // 知识页专属样式，不影响其他路由
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EmptyHint, Toast } from '@/app/_components/ui';
import { ConfirmDialog, type ConfirmOptions, type ConfirmState } from '@/app/components/ConfirmDialog';
import { IconDoc, IconPencil, IconOkCircle, IconErrCircle } from '@/app/_components/icons';

type CaseType = 'positive' | 'negative';

type HistoryMessage = { role: 'ai' | 'user'; content: string };
const roleLabels = { ai: 'AI', user: '用户' };
const historyLimit = 8000;

interface Entry {
  aiOwned?: boolean;
  humanProtected?: boolean;
  caseCount?: number;
  sources?: {label_id:number;task_id:number;extraction_id:string;snapshot:unknown}[];
  revisions?: {id:number;created_at:string;snapshot:unknown}[];
  history?: HistoryMessage[];
  caseType?: CaseType;
  ruleNames?: string[];
  errorReason?: string;
  correctReason?: string;
  correctAnswer?: string;
  id: number;
  question: string;
  answer: string;
  tags: string[];
  enabled: boolean;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

const input =
  'min-w-0 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-700 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100';
const button =
  'rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-sm font-medium text-zinc-600 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-600 disabled:opacity-50';
const primary =
  'rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:opacity-50';

function KnowledgeInner() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState<{ msg: string; type: 'ok' | 'err' } | null>(null);
  const [search, setSearch] = useState('');
  const [enabledFilter, setEnabledFilter] = useState('');
  const [tagFilter, setTagFilter] = useState('');

  const [caseFilter, setCaseFilter] = useState('');
  const [ruleFilter, setRuleFilter] = useState('');
  const [rules, setRules] = useState<string[]>([]);
  const [ruleStatus, setRuleStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const filtered = Boolean(search.trim() || enabledFilter || tagFilter || caseFilter || ruleFilter);

  async function loadRules() {
    setRuleStatus('loading');
    try {
      const res = await fetch('/api/custom-tags');
      const data = await res.json();
      if (!res.ok || !data.success || !Array.isArray(data.tags)) throw new Error();
      setRules([...new Set<string>(data.tags.map((tag: { name: string }) => tag.name).filter(Boolean))]);
      setRuleStatus('ready');
    } catch {
      setRuleStatus('error');
    }
  }

  // 新增/编辑弹窗
  const [editor, setEditor] = useState<{
    mode: 'create' | 'edit';
    id: number | null;
    history: (HistoryMessage & { dirty?: boolean; showError?: boolean })[];
    question: string;
    caseType: CaseType;
    rulesByType: Record<CaseType, string[]>;
    suggestion: string;
    wrongAnswer: string;
    errorReason: string;
    correctReason: string;
    correctAnswer: string;
    tags: string;
  } | null>(null);
  const activeRules = editor?.rulesByType[editor.caseType] ?? [];
  const answerField = editor?.caseType === 'negative' ? 'suggestion' : 'correctAnswer';
  const [saving, setSaving] = useState(false);

  // 页内确认弹窗（sandbox iframe 中原生 confirm 弹窗被静默拦截）
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const confirmRef = useRef<((ok: boolean) => void) | null>(null);
  const confirmDialog = (opts: ConfirmOptions): Promise<boolean> =>
    new Promise((resolve) => {
      confirmRef.current = resolve;
      setConfirmState({ ...opts, resolve } as ConfirmState);
    });
  const handleConfirmClose = (ok: boolean) => {
    setConfirmState(null);
    confirmRef.current?.(ok);
    confirmRef.current = null;
  };

  const showToast = (msg: string, type: 'ok' | 'err') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/knowledge');
      const data = await res.json();
      if (data.success) {
        setEntries(data.entries ?? []);
        setError('');
      } else {
        setError(data.error ?? '加载失败');
      }
    } catch {
      setError('网络错误，加载失败');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
    void loadRules();
  }, [load]);

  const negativeCount = entries.filter((e) => e.caseType === 'negative').length;
  const usedRules = useMemo(() => [...new Set(entries.flatMap((e) => e.ruleNames ?? []))].sort(), [entries]);

  // 全部标签（供筛选下拉）
  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const e of entries) for (const t of e.tags ?? []) set.add(t);
    return [...set].sort();
  }, [entries]);

  const shown = useMemo(
    () =>
      entries
        .filter((e) => !enabledFilter || String(e.enabled) === enabledFilter)
        .filter((e) => !tagFilter || (e.tags ?? []).includes(tagFilter))
        .filter((e) => !caseFilter || (e.caseType ?? 'positive') === caseFilter)
        .filter((e) => !ruleFilter || e.ruleNames?.includes(ruleFilter))
        .filter((e) =>
          [...(e.history ?? []).map((message) => message.content),
            e.question, e.answer, e.errorReason, e.correctReason, e.correctAnswer, ...(e.ruleNames ?? []), ...(e.tags ?? [])]
            .join(' ').toLowerCase().includes(search.trim().toLowerCase())
        ),
    [entries, search, enabledFilter, tagFilter, caseFilter, ruleFilter]
  );

  async function act(body: Record<string, unknown>, okMsg: string) {
    try {
      const res = await fetch('/api/knowledge', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error ?? '操作失败');
      showToast(okMsg, 'ok');
      await load();
      return true;
    } catch (e) {
      showToast(e instanceof Error ? e.message : '操作失败', 'err');
      return false;
    }
  }

  type Draft = NonNullable<typeof editor>;
  const initialDraft = useRef('');
  function snapshot({ history, rulesByType, ...fields }: Draft) {
    return JSON.stringify({
      ...fields,
      history: history.map(({ role, content }) => [role, content]),
      positive: [...rulesByType.positive].sort(),
      negative: [...rulesByType.negative].sort(),
    });
  }
  function startEditor(draft: Draft) {
    initialDraft.current = snapshot(draft);
    setEditor(draft);
  }
  function openCreate() {
    startEditor({
      mode: 'create', id: null, history: [], question: '', tags: '', caseType: caseFilter === 'negative' ? 'negative' : 'positive', correctReason: '',
      wrongAnswer: '', errorReason: '', correctAnswer: '', suggestion: '', rulesByType: { positive: [], negative: [] },
    });
  }
  function openEdit(e: Entry) {
    startEditor({
      mode: 'edit',
      id: e.id,
      history: e.history ?? [],
      question: e.question,
      caseType: e.caseType ?? 'positive',
      rulesByType: { positive: [], negative: [], [e.caseType ?? 'positive']: e.ruleNames ?? [] },
      wrongAnswer: e.caseType === 'negative' ? e.answer : '',
      errorReason: e.caseType === 'negative' ? e.errorReason ?? '' : '',
      suggestion: e.caseType === 'negative' ? e.correctAnswer ?? '' : '',
      correctReason: e.caseType === 'negative' ? '' : e.correctReason ?? '',
      correctAnswer: e.caseType === 'negative' ? '' : e.answer,
      tags: (e.tags ?? []).join('，'),
    });
  }

  function updateMessage(index: number, patch: Partial<HistoryMessage> & { dirty?: boolean; showError?: boolean }) {
    if (!editor) return;
    const history = editor.history.map((message, i) => i === index ? { ...message, ...patch } : message);
    setEditor({ ...editor, history });
  }

  async function submitEditor() {
    if (!editor) return;
    const history = editor.history.map(({ role, content }) => ({ role, content: content.trim() }));
    const invalid = history.findIndex(({ content }) => !content || content.length > historyLimit);
    if (invalid !== -1) {
      setEditor({ ...editor, history: editor.history.map(message => ({
        ...message, showError: !message.content.trim(),
      })) });
      const field = document.getElementById(`kb-history-${invalid}`);
      field?.closest('details')?.setAttribute('open', '');
      field?.focus();
      showToast(`历史对话第 ${invalid + 1} 条${history[invalid].content ? '不能超过 8000 字' : '为空，请填写或删除该条'}`, 'err');
      return;
    }
    const question = editor.question.trim();
    const { caseType } = editor;
    const ruleNames = editor.rulesByType[caseType];
    const negative = caseType === 'negative';
    const correct = editor[answerField].trim();
    const answer = negative ? editor.wrongAnswer.trim() : correct;
    const errorReason = negative ? editor.errorReason.trim() : '';
    if (negative && !ruleNames.length) {
      showToast('请至少选择一条标注规则', 'err');
      return;
    }
    if (!question || !answer || (negative && !errorReason)) {
      showToast(negative ? '请填写本轮用户表述、AI 错误回答和错误原因' : '请填写本轮用户表述和 AI 正确回答', 'err');
      return;
    }
    if (negative && answer === correct) {
      showToast('建议处理方式不能与错误回答相同', 'err');
      return;
    }
    const tags = editor.tags
      .split(/[,，;；\s]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    setSaving(true);
    const ok = await act(
      {
        ...(editor.mode === 'create' ? { action: 'create' } : { action: 'update', id: editor.id }),
        history, question, answer, tags, caseType, ruleNames,
        ...(negative ? { errorReason, correctAnswer: correct }
          : { correctReason: editor.correctReason.trim() }),
      },
      editor.mode === 'create' ? '已添加知识条目' : '已保存修改'
    );
    setSaving(false);
    if (ok) setEditor(null);
  }

  async function requestClose() {
    if (!editor || confirmState || saving) return;
    if (snapshot(editor) !== initialDraft.current && !await confirmDialog({
      title: '当前内容尚未保存，确定要放弃编辑吗？',
      cancelText: '继续编辑', confirmText: '放弃编辑', danger: true,
    })) return;
    setEditor(null);
  }

  useEffect(() => {
    if (!editor) {
      initialDraft.current = '';
      return;
    }
    if (confirmState) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.repeat && !e.isComposing) void requestClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editor, confirmState, saving]);

  return (
    <div className="knowledge-page space-y-5 pb-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs text-zinc-400">
            <span>知识管理</span>
            <span>/</span>
            <span className="text-zinc-600">知识库</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">知识库</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-500">
            全部已开启正反例均参与按规则、上下文和用户意图的语义检索。正例减少误标；反例提示错误行为、原因及对应规则，减少漏标，不作为正确示范。
          </p>
        </div>
        <div className="flex items-center gap-3 pt-2">
          <button className={button} onClick={() => void load()} disabled={loading}>
            刷新
          </button>
          <button className={primary} onClick={openCreate}>
            新增知识条目
          </button>
        </div>
      </header>

      {/* 统计卡片 */}
      <div className="knowledge-stats grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[
          {
            label: '知识条目',
            value: entries.length,
            note: `正例 ${entries.length - negativeCount} 条 · 反例 ${negativeCount} 条`,
            color: 'bg-indigo-50 text-indigo-600',
          },
          {
            label: '已开启',
            value: entries.filter((e) => e.enabled).length,
            note: '按相关性参与预标注',
            color: 'bg-emerald-50 text-emerald-600',
          },
          {
            label: '已隐藏',
            value: entries.filter((e) => !e.enabled).length,
            note: '不参与模型参考',
            color: 'bg-amber-50 text-amber-600',
          },
          {
            label: '标签数',
            value: allTags.length,
            note: '用于分类与筛选',
            color: 'bg-sky-50 text-sky-600',
          },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm">
            <div className="text-sm text-zinc-500">{s.label}</div>
            <div className="mt-1 text-3xl font-semibold tracking-tight text-zinc-900">
              {loading && !entries.length ? '—' : s.value}
            </div>
            <p className="mt-1 text-xs text-zinc-400">{s.note}</p>
          </div>
        ))}
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          <span className="break-all">{error}</span>
          <button onClick={() => void load()} className="shrink-0 font-medium underline">
            重新加载
          </button>
        </div>
      )}

      {/* 列表 */}
      <section className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-2 border-b border-zinc-100 px-5 py-4">
          <div className="w-full">
            <div className="mb-3 flex flex-wrap items-center gap-3 text-xs text-zinc-400">
              <details className="text-zinc-500">
                <summary className="cursor-pointer" aria-label="可访问权限说明">可访问权限 ⓘ</summary>
                <p className="mt-2 leading-5">所有成员可查阅；编辑、隐藏、删除会记录操作人</p>
              </details>
              <span>类型数量为筛选前全库数量；当前匹配 {shown.length} 条</span>
            </div>
            <div role="group" aria-label="案例类型筛选" className="flex rounded-lg bg-zinc-100 p-1">
              {[['', '全部'], ['positive', '正例'], ['negative', '反例']].map(([value, label]) => (
                <button key={value} aria-pressed={caseFilter === value}
                  onClick={() => setCaseFilter(value)}
                  className={`rounded-md px-3 py-1.5 text-sm font-medium ${caseFilter === value ? 'bg-white text-indigo-700 shadow-sm' : 'text-zinc-500 hover:text-zinc-900'}`}>
                  {label} <span className="ml-1 tabular-nums">{loading && !entries.length || error && !entries.length ? '—' : value === 'negative' ? negativeCount : value === 'positive' ? entries.length - negativeCount : entries.length}</span>
                </button>
              ))}
            </div>
            <div className="knowledge-filters">
            <select aria-label="关联规则筛选" className={input} value={ruleFilter} onChange={(e) => setRuleFilter(e.target.value)}>
              <option value="">全部规则</option>
              {usedRules.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
            <select
              aria-label="启用状态筛选"
              className={input}
              value={enabledFilter}
              onChange={(e) => setEnabledFilter(e.target.value)}
            >
              <option value="">全部状态</option>
              <option value="true">已开启</option>
              <option value="false">已隐藏</option>
            </select>
            <select
              aria-label="标签筛选"
              className={input}
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value)}
            >
              <option value="">全部标签</option>
              {allTags.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <input
              aria-label="搜索知识"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索历史对话、问答、原因、规则或标签…"
              className={`${input} w-full`}
            />
            </div>
          </div>
        </div>

        {loading && !entries.length ? (
          <div className="p-6 text-sm text-zinc-400">正在加载知识库…</div>
        ) : !shown.length ? (
          <EmptyHint
            text={
              error
                ? '知识库暂时不可用，请检查上方错误信息。'
                : filtered
                  ? '当前筛选条件下没有匹配的知识条目。'
                  : '还没有知识条目。点击右上角「新增知识条目」添加 AI 外呼场景的问答对。'
            }
          />
        ) : (
          <div className="divide-y divide-zinc-100">
            {shown.map((e) => (
              <article id={`knowledge-${e.id}`} key={e.id} className="px-5 py-5 transition hover:bg-zinc-50/60">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-zinc-400">
                    KB-{String(e.id).padStart(4, '0')}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ${
                      e.enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-zinc-100 text-zinc-500'
                    }`}
                  >
                    {e.enabled ? (
                      <IconOkCircle className="h-3 w-3" stroke />
                    ) : (
                      <IconErrCircle className="h-3 w-3" stroke />
                    )}
                    {e.enabled ? '已开启' : '已隐藏'}
                  </span>
                  <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${e.caseType === 'negative' ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}>
                    {e.caseType === 'negative' ? '反例' : '正例'}
                  </span>
                  {e.ruleNames?.map((name) => (
                    <span key={name} className="break-all rounded-md bg-amber-50 px-2 py-0.5 text-xs text-amber-800">{e.caseType === 'negative' ? '命中' : '不命中'} · {name}</span>
                  ))}
                  {(e.tags ?? []).map((t) => (
                    <span
                      key={t}
                      className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] text-indigo-700"
                    >
                      {t}
                    </span>
                  ))}
                  <span className="ml-auto flex items-center gap-2">
                    <button
                      className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-600 transition hover:border-amber-200 hover:bg-amber-50 hover:text-amber-700 disabled:opacity-50"
                      onClick={() =>
                        void act(
                          { action: 'set-enabled', id: e.id, enabled: !e.enabled },
                          e.enabled ? '已隐藏知识条目' : '已开启知识条目'
                        )
                      }
                    >
                      {e.enabled ? '隐藏' : '开启'}
                    </button>
                    <button
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-600 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-600"
                      onClick={() => openEdit(e)}
                    >
                      <IconPencil className="h-3 w-3" stroke />
                      编辑
                    </button>
                    <button
                      className="rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-600 transition hover:border-rose-300 hover:bg-rose-50 disabled:opacity-50"
                      onClick={() => {
                        void confirmDialog({
                          title: `删除知识条目 KB-${String(e.id).padStart(4, '0')}？`,
                          description: '删除后无法恢复，不影响已有标注数据。',
                          confirmText: '删除',
                          danger: true,
                        }).then((ok) => {
                          if (ok) void act({ action: 'delete', id: e.id }, '已删除知识条目');
                        });
                      }}
                    >
                      删除
                    </button>
                  </span>
                </div>
                {!!e.history?.length && (
                  <details className="mt-3 rounded-lg bg-zinc-50 px-4 py-2 text-sm text-zinc-600">
                    <summary className="cursor-pointer font-medium">查看上下文（共{e.history.length}条）</summary>
                    <ol className="mt-2 space-y-2">
                      {e.history.map(({ role, content }, i) => (
                        <li key={i} className="flex gap-3 leading-6">
                          <strong className={`w-8 shrink-0 ${role === 'ai' ? 'text-sky-700' : 'text-indigo-700'}`}>{roleLabels[role]}</strong>
                          <span className="min-w-0 whitespace-pre-wrap break-words">{content}</span>
                        </li>
                      ))}
                    </ol>
                  </details>
                )}
                <p className="mt-3 whitespace-pre-wrap break-words text-sm font-medium leading-7 text-zinc-800">
                  <strong className="mr-2 text-indigo-600">{e.history?.length ? '本轮用户表述' : 'Q'}</strong>
                  {e.question}
                </p>
                {e.caseType === 'negative' && (
                  <div className="mt-3 space-y-1 rounded-lg bg-rose-50 px-4 py-3 text-sm leading-6">
                    <p className="font-medium text-rose-700">错误回答（请勿采用）</p>
                    <p className="whitespace-pre-wrap break-words text-zinc-700">{e.answer}</p>
                    {e.errorReason?.trim() && <p className="whitespace-pre-wrap break-words text-rose-800">错误原因：{e.errorReason}</p>}
                  </div>
                )}
                {(e.caseType !== 'negative' || e.correctAnswer?.trim()) && (
                  <div className="mt-3 rounded-lg bg-emerald-50 px-4 py-3 text-sm leading-6">
                    <p className="font-medium text-emerald-700">{e.caseType === 'negative' ? '建议处理方式' : '标准答案'}</p>
                    <p className="whitespace-pre-wrap break-words text-zinc-700">{e.caseType === 'negative' ? e.correctAnswer : e.answer}</p>
                    {e.caseType !== 'negative' && e.correctReason?.trim() && (
                      <p className="whitespace-pre-wrap break-words text-emerald-800">不应判错的原因：{e.correctReason}</p>
                    )}
                  </div>
                )}
                <p className="mt-2 text-xs text-zinc-500">来源：{e.aiOwned?'AI 标注提取':'人工/历史知识'} · {e.humanProtected||!e.aiOwned||!e.enabled?'人工保护（禁止自动改写/启用）':'允许 AI 自动维护'} · 关联案例 {e.caseCount||0} · 创建 {e.createdBy || '—'} / {new Date(e.createdAt).toLocaleString()} · 修改 {e.updatedBy || '—'} / {new Date(e.updatedAt).toLocaleString()}</p>
                <details className="text-xs"><summary>真实来源及历史版本</summary>{e.sources?.map(s=><details key={`${s.extraction_id}-${s.label_id}`}><summary>标注 #{s.label_id} · 任务 #{s.task_id} · 提取 {s.extraction_id}</summary><pre className="whitespace-pre-wrap">{JSON.stringify(s.snapshot,null,2)}</pre></details>)}{e.revisions?.map(r=><div key={r.id}><span>版本 #{r.id} · {new Date(r.created_at).toLocaleString()}</span><button className={button} onClick={async()=>{const response=await fetch('/api/knowledge',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'restore',id:e.id,revisionId:Number(r.id)})});if(response.ok){showToast('已恢复，现已人工保护','ok');void load();}else showToast('恢复失败','err');}}>恢复此版本</button></div>)}</details>
              </article>
            ))}
          </div>
        )}
        <footer className="border-t border-zinc-100 px-5 py-3 text-xs text-zinc-400">
          共 {shown.length} 条{filtered ? `（筛选自 ${entries.length} 条）` : ''} ·
          AI 预标注排除当前通话全部来源；每规则仅引用相关性达标的少量知识，无相关知识不强引。规则始终优先，实际引用及空引用记录可在预标注明细查看。
        </footer>
      </section>

      {/* 新增/编辑弹窗 */}
      {editor && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/40 p-4"
          role="dialog"
          aria-modal="true"
          inert={!!confirmState}
        >
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-100 px-6 py-4">
              <h3 className="flex items-center gap-2 text-base font-semibold text-zinc-900">
                <IconDoc className="h-4 w-4 text-indigo-600" stroke />
                {editor.mode === 'create' ? '新增知识条目' : `编辑知识条目 KB-${String(editor.id).padStart(4, '0')}`}
              </h3>
              <button
                className="rounded-lg px-2 py-1 text-sm text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600"
                onClick={requestClose}
              >
                ✕
              </button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              <fieldset className="flex gap-4 text-sm text-zinc-700">
                <legend className="mb-2 font-medium">案例类型</legend>
                {(['positive', 'negative'] as const).map((caseType) => (
                  <label key={caseType} className="flex cursor-pointer items-center gap-2">
                    <input type="radio" name="caseType" checked={editor.caseType === caseType}
                      onChange={() => setEditor({ ...editor, caseType })} />
                    {caseType === 'positive' ? '正例 · 标准示范' : '反例 · 错误纠正'}
                  </label>
                ))}
              </fieldset>
              <fieldset>
                <legend className="mb-1.5 text-sm font-medium text-zinc-700">{editor.caseType === 'negative' ? '应命中的规则（必填，可多选）*' : '不应命中的规则（选填，可多选）'}</legend>
                <div className="flex max-h-32 flex-wrap gap-2 overflow-y-auto text-xs text-zinc-500">
                  {ruleStatus === 'loading' && '正在加载规则…'}
                  {ruleStatus === 'error' && <button className="text-rose-600 underline" onClick={() => void loadRules()}>规则加载失败，点击重试</button>}
                  {ruleStatus === 'ready' && !rules.length && '暂无可选规则'}
                  {[...new Set([...rules, ...activeRules])].map((name) => {
                    const checked = activeRules.includes(name);
                    return (
                      <label key={name} className={`flex cursor-pointer items-center gap-1.5 break-all rounded-md border px-2 py-1.5 ${checked ? 'border-indigo-200 bg-indigo-50 text-indigo-700' : 'border-zinc-200'}`}>
                        <input type="checkbox" checked={checked} onChange={() => setEditor({
                          ...editor, rulesByType: {
                            ...editor.rulesByType,
                            [editor.caseType]: checked ? activeRules.filter((n) => n !== name) : [...activeRules, name],
                          },
                        })} />
                        {name}{ruleStatus === 'ready' && !rules.includes(name) && '（历史规则）'}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
              <details className="space-y-2 rounded-lg border border-zinc-200 p-3">
                <summary className="cursor-pointer text-sm font-medium text-zinc-700">历史对话上下文（选填{editor.history.length ? `，共${editor.history.length}条` : ''}）</summary>
                <p className="text-xs leading-5 text-zinc-500">按时间顺序添加本轮之前的对话，仅作为上下文。单轮案例无需添加。</p>
                {editor.history.map(({ role, content, dirty, showError }, i) => (
                  <div key={i} className="space-y-1 rounded-lg bg-zinc-50 p-2">
                    <div className="flex items-center gap-2 text-xs text-zinc-500">
                      第 {i + 1} 条
                      <select aria-label={`第 ${i + 1} 条角色`} className={input} value={role}
                        onChange={(ev) => updateMessage(i, { role: ev.target.value as HistoryMessage['role'] })}>
                        <option value="ai">AI</option>
                        <option value="user">用户</option>
                      </select>
                      <span className="ml-auto">{content.length}/{historyLimit}</span>
                      <button className="text-rose-600" aria-label={`删除第 ${i + 1} 条历史对话`}
                        onClick={() => setEditor({ ...editor, history: editor.history.filter((_, index) => index !== i) })}>删除</button>
                    </div>
                    <textarea id={`kb-history-${i}`} aria-label={`第 ${i + 1} 条历史对话`} rows={2}
                      className={`${input} w-full resize-y`} value={content} maxLength={historyLimit}
                      placeholder={`请输入${roleLabels[role]}的对话原文`}
                      onChange={(ev) => updateMessage(i, { content: ev.target.value, dirty: true, showError: false })}
                      onBlur={() => { if (dirty && !content.trim()) updateMessage(i, { showError: true }); }} />
                    {showError && !content.trim() && <p className="text-xs text-rose-600">请填写对话内容或删除该条。</p>}
                  </div>
                ))}
                <button type="button" className={button} onClick={() => {
                  const role = editor.history.at(-1)?.role === 'ai' ? 'user' : 'ai';
                  setEditor({ ...editor, history: [...editor.history, { role, content: '' }] });
                }}>+ 添加历史对话</button>
              </details>
              <div>
                <label htmlFor="kb-question" className="mb-1.5 block text-sm font-medium text-zinc-700">
                  问题 / 用户表述<span className="text-rose-500">*</span>
                </label>
                <textarea
                  id="kb-question"
                  value={editor.question}
                  onChange={(ev) => setEditor({ ...editor, question: ev.target.value })}
                  rows={3}
                  maxLength={2000}
                  placeholder="填写用户本轮原话，例如：那这个课要收费吗？"
                  className={`${input} w-full resize-y`}
                />
              </div>
              {editor.caseType === 'negative' && (
                <div className="space-y-3 rounded-lg bg-rose-50 p-3">
                  <label className="block text-sm font-medium text-rose-800">
                    错误回答 *
                    <textarea required value={editor.wrongAnswer} rows={3} maxLength={8000}
                      onChange={(ev) => setEditor({ ...editor, wrongAnswer: ev.target.value })}
                      placeholder="填写需要避免的回答原文" className={`${input} mt-1.5 w-full resize-y`} />
                  </label>
                  <label className="block text-sm font-medium text-rose-800">
                    错误原因 *
                    <textarea required value={editor.errorReason} rows={2} maxLength={8000}
                      onChange={(ev) => setEditor({ ...editor, errorReason: ev.target.value })}
                      placeholder="说明回答错在哪里、违反了哪条规则" className={`${input} mt-1.5 w-full resize-y`} />
                  </label>
                </div>
              )}
              <div>
                <label htmlFor="kb-answer" className="mb-1.5 block text-sm font-medium text-zinc-700">
                  {editor.caseType === 'negative' ? '建议处理方式（选填）' : <>标准答案<span className="text-rose-500">*</span></>}
                </label>
                <textarea
                  id="kb-answer"
                  value={editor[answerField]}
                  onChange={(ev) => setEditor({ ...editor, [answerField]: ev.target.value })}
                  rows={editor.caseType === 'negative' ? 3 : 6}
                  maxLength={8000}
                  placeholder={editor.caseType === 'negative' ? '请填写建议采用的回复话术或处理策略，例如：停止重复原有操作指引，切换其他引导方式。' : '填写标准答案或正确业务口径'}
                  className={`${input} w-full resize-y`}
                />
              </div>
              {editor.caseType === 'positive' && (
                <div>
                  <label htmlFor="kb-correct-reason" className="mb-1.5 block text-sm font-medium text-zinc-700">不应判错的原因（选填）</label>
                  <textarea id="kb-correct-reason" rows={2} maxLength={8000} value={editor.correctReason}
                    onChange={(ev) => setEditor({ ...editor, correctReason: ev.target.value })}
                    placeholder="说明该回答为什么符合要求，或为什么不应命中关联规则"
                    className={`${input} w-full resize-y`} />
                </div>
              )}
              <div>
                <label htmlFor="kb-tags" className="mb-1.5 block text-sm font-medium text-zinc-700">
                  标签（可选）
                </label>
                <input
                  id="kb-tags"
                  value={editor.tags}
                  onChange={(ev) => setEditor({ ...editor, tags: ev.target.value })}
                  placeholder="用逗号分隔，例如：课程领取, 费用咨询"
                  className={`${input} w-full`}
                />
                <p className="mt-1.5 text-xs text-zinc-400">
                  最多 10 个标签，每个不超过 30 字；可用于筛选与业务分类。
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 border-t border-zinc-100 px-6 py-4">
              <button className={button} onClick={requestClose} disabled={saving}>
                取消
              </button>
              <button className={primary} onClick={() => void submitEditor()} disabled={saving}>
                {saving ? '保存中…' : '保存'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog state={confirmState} onClose={handleConfirmClose} />
      {toast && <Toast msg={toast.msg} type={toast.type} />}
    </div>
  );
}

export default function KnowledgePage() {
  return <KnowledgeInner />;
}
