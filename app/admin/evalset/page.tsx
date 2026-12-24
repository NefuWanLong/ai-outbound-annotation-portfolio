'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EmptyHint, SeverityBadge, Toast, TurnBubble } from '@/app/_components/ui';
import ReadonlyAudio from '@/app/_components/readonly-audio';
import { DEFAULT_PROBLEM_TYPES } from '@/lib/types';
import type { Evalset, EvalsetSample, EvalsetTypeStat, Turn } from '@/lib/types';

type ToastState = { msg: string; type: 'ok' | 'err' } | null;

interface SessionAudio {
  audioUrl: string | null;
  recordUrl: string | null;
  audioName: string | null;
  durationSec: number | null;
}

const keyOf = (s: { taskItemId: number; turnIndex: number }) => `${s.taskItemId}:${s.turnIndex}`;

// ISO 时间 → 本地时区日期（YYYY-MM-DD）；用于加入时间筛选与列表展示
function localDate(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ISO 时间 → 本地时区「YYYY-MM-DD HH:mm」；用于悬浮气泡展示完整时间
function fmtDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export default function AdminEvalsetPage() {
  const [evalsets, setEvalsets] = useState<Evalset[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [evalset, setEvalset] = useState<Evalset | null>(null);
  const [samples, setSamples] = useState<EvalsetSample[]>([]);
  const [typeStats, setTypeStats] = useState<EvalsetTypeStat[]>([]);
  const [statsOpen, setStatsOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [samplesLoading, setSamplesLoading] = useState(false);
  const [toast, setToast] = useState<ToastState>(null);

  // 样本筛选（客户端，与导出服务端筛选参数一致）
  const [filterType, setFilterType] = useState('');
  const [filterSeverity, setFilterSeverity] = useState('');
  const [filterTask, setFilterTask] = useState('');
  const [filterCaseId, setFilterCaseId] = useState('');
  // 加入评测集时间范围（YYYY-MM-DD，含当天；客户端筛选，与导出 addedFrom/addedTo 一致）
  const [filterAddedFrom, setFilterAddedFrom] = useState('');
  const [filterAddedTo, setFilterAddedTo] = useState('');

  // 新建 / 编辑
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // 添加数据选择器
  const [pickerOpen, setPickerOpen] = useState(false);
  const [candidates, setCandidates] = useState<EvalsetSample[]>([]);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState(false);
  const [pickerQ, setPickerQ] = useState('');
  const [pickerType, setPickerType] = useState('');
  const [pickerSeverity, setPickerSeverity] = useState('');
  const [pickerTask, setPickerTask] = useState('');
  // 导出按钮组：窄屏收纳次要操作（导出 YAML / 导出 CSV / 下载 case ID）进「更多」下拉
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  // 问题类型可选值 = 标注规则配置（custom_tags，与标注规则页 / 标注台同源）；
  // 硬编码 DEFAULT_PROBLEM_TYPES 只是默认种子，管理员增删规则后它就不再完整。
  // 加载失败或为空时降级为内置默认规则集，保证筛选器始终可用。
  const [ruleTypes, setRuleTypes] = useState<string[]>([...DEFAULT_PROBLEM_TYPES]);
  useEffect(() => {
    let cancelled = false;
    fetch('/api/custom-tags')
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        if (d?.success && Array.isArray(d.tags) && d.tags.length > 0) {
          setRuleTypes((d.tags as { name: string }[]).map((t) => t.name));
        }
      })
      .catch(() => {
        /* 拉取失败：保持默认规则集降级 */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // 样本详情（点击查看完整轮次及问题 + 音频核查）
  const [detail, setDetail] = useState<EvalsetSample | null>(null);
  const [detailTurns, setDetailTurns] = useState<Turn[] | null>(null);
  const [detailAudio, setDetailAudio] = useState<SessionAudio | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [seekRequest, setSeekRequest] = useState<{ turnIndex: number; nonce: number } | null>(null);
  const seekNonceRef = useRef(0);
  const currentTurnRef = useRef<HTMLDivElement | null>(null);

  const showToast = useCallback((msg: string, type: 'ok' | 'err') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  }, []);

  const loadEvalsets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/evalsets');
      const data = await res.json();
      if (data.success) {
        const list = (data.evalsets ?? []) as Evalset[];
        setEvalsets(list);
        setSelectedId((prev) => {
          if (prev != null && list.some((e) => e.id === prev)) return prev;
          return list[0]?.id ?? null;
        });
      }
    } catch {
      showToast('评测集列表加载失败', 'err');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  const loadSamples = useCallback(
    async (evalsetId: number) => {
      setSamplesLoading(true);
      try {
        const res = await fetch(`/api/evalsets/${evalsetId}`);
        const data = await res.json();
        if (data.success) {
          setEvalset(data.evalset ?? null);
          setSamples(data.samples ?? []);
          setTypeStats(data.typeStats ?? []);
        } else {
          showToast(data.error ?? '样本加载失败', 'err');
        }
      } catch {
        showToast('样本加载失败', 'err');
      } finally {
        setSamplesLoading(false);
      }
    },
    [showToast]
  );

  const openDetail = useCallback(async (s: EvalsetSample) => {
    setDetail(s);
    setDetailTurns(null);
    setDetailAudio(null);
    setDetailError(null);
    setSeekRequest(null);
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/sessions/${s.sessionId}/transcript`);
      const data = await res.json();
      if (data.success) {
        setDetailTurns((data.turns ?? []) as Turn[]);
        setDetailAudio((data.audio ?? null) as SessionAudio | null);
      } else {
        setDetailError(data.error ?? '轮次加载失败');
      }
    } catch {
      setDetailError('轮次加载失败');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const closeDetail = useCallback(() => {
    setDetail(null);
    setDetailTurns(null);
    setDetailAudio(null);
    setDetailError(null);
    setSeekRequest(null);
  }, []);

  const seekTurn = useCallback((turnIndex: number) => {
    setSeekRequest({ turnIndex, nonce: ++seekNonceRef.current });
  }, []);

  useEffect(() => {
    loadEvalsets();
  }, [loadEvalsets]);

  useEffect(() => {
    if (selectedId != null) {
      loadSamples(selectedId);
    } else {
      setEvalset(null);
      setSamples([]);
    }
    setStatsOpen(false);
    setTypeStats([]);
  }, [selectedId, loadSamples]);

  const filtered = useMemo(
    () =>
      samples.filter((s) => {
        if (filterType && !s.problemTypes.includes(filterType)) return false;
        if (filterSeverity && s.severity !== filterSeverity) return false;
        if (filterTask && String(s.taskId) !== filterTask) return false;
        if (filterCaseId) {
          // 支持完整 case_{sessionId}_{turnIndex} 或部分片段（如 session ID），不区分大小写
          const q = filterCaseId.trim().toLowerCase();
          if (q && !`case_${s.sessionId}_${s.turnIndex}`.toLowerCase().includes(q)) return false;
        }
        // 加入评测集时间范围（本地日期比较，含边界当天）
        if (filterAddedFrom || filterAddedTo) {
          const d = localDate(s.addedAt);
          if (!d) return false; // 无加入时间的样本不落入任何时间区间
          if (filterAddedFrom && d < filterAddedFrom) return false;
          if (filterAddedTo && d > filterAddedTo) return false;
        }
        return true;
      }),
    [samples, filterType, filterSeverity, filterTask, filterCaseId, filterAddedFrom, filterAddedTo]
  );

  // 问题分布统计：按归类分组（未归类排最后），组内按计数降序
  const statsGroups = useMemo(() => {
    const map = new Map<string, EvalsetTypeStat[]>();
    for (const st of typeStats) {
      const cat = st.category || '未归类';
      const arr = map.get(cat);
      if (arr) arr.push(st);
      else map.set(cat, [st]);
    }
    for (const arr of map.values()) arr.sort((a, b) => b.count - a.count);
    const named = [...map.entries()].filter(([c]) => c !== '未归类');
    const ungrouped = map.get('未归类');
    return [...named, ...(ungrouped ? [['未归类', ungrouped] as [string, EvalsetTypeStat[]]] : [])];
  }, [typeStats]);

  const statsTotal = useMemo(() => typeStats.reduce((sum, s) => sum + s.count, 0), [typeStats]);
  const statsMax = useMemo(
    () => typeStats.reduce((m, s) => Math.max(m, s.count), 0),
    [typeStats]
  );

  const tasks = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of samples) map.set(String(s.taskId), s.taskTitle);
    return [...map.entries()].map(([id, title]) => ({ id, title }));
  }, [samples]);

  const pickerTasks = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of candidates) map.set(String(s.taskId), s.taskTitle);
    return [...map.entries()].map(([id, title]) => ({ id, title }));
  }, [candidates]);

  const filteredCandidates = useMemo(
    () =>
      candidates.filter((s) => {
        if (pickerType && !s.problemTypes.includes(pickerType)) return false;
        if (pickerSeverity && s.severity !== pickerSeverity) return false;
        if (pickerTask && String(s.taskId) !== pickerTask) return false;
        if (pickerQ) {
          const q = pickerQ.toLowerCase();
          const hay = `${s.taskTitle} ${s.sessionUserId} ${s.comment ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      }),
    [candidates, pickerType, pickerSeverity, pickerTask, pickerQ]
  );

  const detailGroups = useMemo(() => {
    if (!detail || !detailTurns) return null;
    return {
      before: detailTurns.filter((t) => t.turnIndex < detail.turnIndex),
      current: detailTurns.filter((t) => t.turnIndex === detail.turnIndex),
      after: detailTurns.filter((t) => t.turnIndex > detail.turnIndex),
    };
  }, [detail, detailTurns]);

  // 打开详情、轮次加载完成后，自动滚动到标注轮次，免去手动在上下文里查找
  useEffect(() => {
    if (!detailGroups) return;
    // 等一帧确保气泡已渲染进 DOM
    const raf = requestAnimationFrame(() => {
      currentTurnRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
    return () => cancelAnimationFrame(raf);
  }, [detailGroups]);

  // 有可播放音频源（上传附件或 CSV 原始录音代理）时才展示轮次音频锚点标记
  const detailHasAudio = useMemo(
    () => !!(detailAudio?.audioUrl || detailAudio?.recordUrl),
    [detailAudio]
  );

  const openPicker = useCallback(async () => {
    if (selectedId == null) return;
    setPicked(new Set());
    setPickerOpen(true);
    setPickerLoading(true);
    try {
      const res = await fetch(`/api/evalsets/candidates?excludeEvalsetId=${selectedId}`);
      const data = await res.json();
      if (data.success) setCandidates(data.samples ?? []);
      else showToast(data.error ?? '候选数据加载失败', 'err');
    } catch {
      showToast('候选数据加载失败', 'err');
    } finally {
      setPickerLoading(false);
    }
  }, [selectedId, showToast]);

  const togglePick = (s: EvalsetSample) => {
    const k = keyOf(s);
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  };

  const addItems = useCallback(
    async (items: { taskItemId: number; turnIndex: number }[]) => {
      if (selectedId == null || items.length === 0) return;
      setAdding(true);
      try {
        const res = await fetch(`/api/evalsets/${selectedId}/items`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items }),
        });
        const data = await res.json();
        if (data.success) {
          showToast(
            `已加入 ${data.added} 条${data.skipped ? `，${data.skipped} 条已在评测集中` : ''}`,
            'ok'
          );
          setPickerOpen(false);
          setPicked(new Set());
          await Promise.all([loadSamples(selectedId), loadEvalsets()]);
        } else {
          showToast(data.error ?? '加入失败', 'err');
        }
      } catch {
        showToast('网络错误，加入失败', 'err');
      } finally {
        setAdding(false);
      }
    },
    [selectedId, showToast, loadSamples, loadEvalsets]
  );

  const addSelected = () => {
    const items = [...picked].map((k) => {
      const [a, b] = k.split(':');
      return { taskItemId: Number(a), turnIndex: Number(b) };
    });
    void addItems(items);
  };

  const addSingle = (s: EvalsetSample) => {
    void addItems([{ taskItemId: s.taskItemId, turnIndex: s.turnIndex }]);
  };

  const removeSample = async (s: EvalsetSample) => {
    if (selectedId == null) return;
    if (!confirm(`确定从该评测集移除样本 case_${s.sessionId}_${s.turnIndex}？标注数据本身不会被删除。`)) return;
    try {
      const res = await fetch(
        `/api/evalsets/${selectedId}/items?taskItemId=${s.taskItemId}&turnIndex=${s.turnIndex}`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (data.success) {
        showToast('已从评测集移除', 'ok');
        await Promise.all([loadSamples(selectedId), loadEvalsets()]);
      } else {
        showToast(data.error ?? '移除失败', 'err');
      }
    } catch {
      showToast('网络错误，移除失败', 'err');
    }
  };

  const createEvalset = async () => {
    const name = newName.trim();
    if (!name) {
      showToast('请填写评测集名称', 'err');
      return;
    }
    setCreating(true);
    try {
      const res = await fetch('/api/evalsets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, description: newDesc.trim() }),
      });
      const data = await res.json();
      if (data.success) {
        showToast('评测集已创建', 'ok');
        setNewName('');
        setNewDesc('');
        setShowCreate(false);
        await loadEvalsets();
        setSelectedId(data.evalset.id);
      } else {
        showToast(data.error ?? '创建失败', 'err');
      }
    } catch {
      showToast('网络错误，创建失败', 'err');
    } finally {
      setCreating(false);
    }
  };

  const startEdit = () => {
    if (!evalset) return;
    setEditName(evalset.name);
    setEditDesc(evalset.description ?? '');
    setEditing(true);
  };

  const saveEdit = async () => {
    if (selectedId == null) return;
    const name = editName.trim();
    if (!name) {
      showToast('评测集名称不能为空', 'err');
      return;
    }
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/evalsets/${selectedId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, description: editDesc.trim() }),
      });
      const data = await res.json();
      if (data.success) {
        showToast('已保存', 'ok');
        setEditing(false);
        await Promise.all([loadSamples(selectedId), loadEvalsets()]);
      } else {
        showToast(data.error ?? '保存失败', 'err');
      }
    } catch {
      showToast('网络错误，保存失败', 'err');
    } finally {
      setSavingEdit(false);
    }
  };

  const deleteEvalset = async () => {
    if (selectedId == null) return;
    const target = evalset?.name ?? `#${selectedId}`;
    if (!confirm(`确定删除评测集「${target}」？仅删除评测集及成员关系，标注数据不会被删除。`)) return;
    try {
      const res = await fetch(`/api/evalsets/${selectedId}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        showToast('评测集已删除', 'ok');
        setSelectedId(null);
        await loadEvalsets();
      } else {
        showToast(data.error ?? '删除失败', 'err');
      }
    } catch {
      showToast('网络错误，删除失败', 'err');
    }
  };

  const exportUrl = (format: 'yaml' | 'csv') => {
    const p = new URLSearchParams({ format });
    if (filterTask) p.set('taskId', filterTask);
    if (filterSeverity) p.set('severity', filterSeverity);
    if (filterType) p.set('problemType', filterType);
    if (filterCaseId.trim()) p.set('caseId', filterCaseId.trim());
    if (filterAddedFrom) p.set('addedFrom', filterAddedFrom);
    if (filterAddedTo) p.set('addedTo', filterAddedTo);
    return `/api/evalsets/${selectedId}/export?${p.toString()}`;
  };

  const downloadExport = async (format: 'yaml' | 'csv') => {
    if (selectedId == null) return;
    try {
      const res = await fetch(exportUrl(format));
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        showToast(data?.error ?? '导出失败', 'err');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `evalset_${selectedId}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      showToast(`已开始下载 evalset_${selectedId}.${format}`, 'ok');
    } catch (e) {
      showToast(e instanceof Error ? e.message : '导出失败', 'err');
    }
  };

  // 下载当前筛选结果的 case ID（去重，列名 case_id，文件名按评测集名称生成）
  const downloadCaseIds = () => {
    if (filtered.length === 0 || selectedId == null) return;
    const ids = [...new Set(filtered.map((s) => `case_${s.sessionId}_${s.turnIndex}`))];
    const csv = `\uFEFFcase_id\n${ids.join('\n')}\n`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = (evalset?.name ?? `evalset_${selectedId}`).replace(/[\\/:*?"<>|]/g, '_');
    a.href = url;
    a.download = `${safeName}_case_id.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    showToast(`已下载 ${ids.length} 条 case ID`, 'ok');
  };

  const copyYaml = async () => {
    if (selectedId == null) return;
    let text: string;
    try {
      const res = await fetch(exportUrl('yaml'));
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? '导出失败');
      }
      text = await res.text();
    } catch (e) {
      showToast(e instanceof Error ? e.message : '导出失败', 'err');
      return;
    }
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    if (copied) {
      showToast(`YAML 已复制到剪贴板（${text.split('\n---\n').filter(Boolean).length} 条样本）`, 'ok');
    } else {
      const win = window.open('', '_blank');
      if (win) {
        win.document.write(
          `<pre style="white-space:pre-wrap;word-break:break-all;">${text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')}</pre>`
        );
        win.document.close();
        showToast('剪贴板不可用，已在新窗口打开，可全选复制', 'err');
      } else {
        showToast('复制失败，请使用「导出 YAML」下载', 'err');
      }
    }
  };

  return (
    <>
      {/* minmax(0,1fr)：1fr 轨道默认 min-content 下限，工具栏等宽内容会把网格撑出横向滚动 */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
        {/* 左：评测集列表 + 新建 */}
        <section className="h-fit rounded-2xl bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-bold text-zinc-900">
              评测集
              <span className="ml-2 text-sm font-normal text-zinc-400">{evalsets.length} 个</span>
            </h2>
            <button
              onClick={() => setShowCreate((v) => !v)}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700"
            >
              ＋ 新建
            </button>
          </div>

          {showCreate ? (
            <div className="mb-4 space-y-2 rounded-xl bg-zinc-50 p-3">
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="评测集名称（必填）"
                className="w-full rounded-lg border border-zinc-300 px-2.5 py-1.5 text-sm"
              />
              <input
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="描述（可选）"
                className="w-full rounded-lg border border-zinc-300 px-2.5 py-1.5 text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setShowCreate(false)}
                  className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm text-zinc-600 hover:bg-white"
                >
                  取消
                </button>
                <button
                  onClick={() => void createEvalset()}
                  disabled={creating}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {creating ? '创建中…' : '创建'}
                </button>
              </div>
            </div>
          ) : null}

          {loading ? (
            <div className="py-8 text-center text-sm text-zinc-400">加载中…</div>
          ) : evalsets.length === 0 ? (
            <EmptyHint text="还没有评测集，点击「新建」创建一个" />
          ) : (
            <div className="space-y-2">
              {evalsets.map((e) => (
                <button
                  key={e.id}
                  onClick={() => setSelectedId(e.id)}
                  className={`w-full rounded-xl border px-3 py-2.5 text-left transition ${
                    selectedId === e.id
                      ? 'border-indigo-300 bg-indigo-50'
                      : 'border-zinc-200 hover:border-zinc-300 hover:bg-zinc-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium text-zinc-800">{e.name}</span>
                    <span className="shrink-0 rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-500">
                      {e.itemCount ?? 0} 条
                    </span>
                  </div>
                  {e.description ? (
                    <p className="mt-0.5 truncate text-xs text-zinc-400">{e.description}</p>
                  ) : null}
                </button>
              ))}
            </div>
          )}
        </section>

        {/* 右：评测集详情 */}
        <section className="rounded-2xl bg-white p-6 shadow-sm">
          {selectedId == null ? (
            <EmptyHint text="请先在左侧创建或选择一个评测集" />
          ) : (
            <>
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  {editing ? (
                    <div className="space-y-2">
                      <input
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full rounded-lg border border-zinc-300 px-2.5 py-1.5 text-sm font-medium"
                      />
                      <input
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                        placeholder="描述（可选）"
                        className="w-full rounded-lg border border-zinc-300 px-2.5 py-1.5 text-sm"
                      />
                      <div className="flex gap-2">
                        <button
                          onClick={() => void saveEdit()}
                          disabled={savingEdit}
                          className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm text-white hover:bg-indigo-700 disabled:opacity-50"
                        >
                          {savingEdit ? '保存中…' : '保存'}
                        </button>
                        <button
                          onClick={() => setEditing(false)}
                          className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm text-zinc-600 hover:bg-white"
                        >
                          取消
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <h2 className="text-lg font-bold text-zinc-900">
                        {evalset?.name}
                        <span className="ml-2 text-sm font-normal text-zinc-400">
                          共 {evalset?.itemCount ?? samples.length} 条
                        </span>
                      </h2>
                      {evalset?.description ? (
                        <p className="mt-0.5 text-sm text-zinc-500">{evalset.description}</p>
                      ) : null}
                    </>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => void openPicker()}
                    className="rounded-lg bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700"
                  >
                    添加标注数据
                  </button>
                  <button
                    onClick={startEdit}
                    className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm text-zinc-600 hover:bg-white"
                  >
                    编辑
                  </button>
                  <button
                    onClick={() => void deleteEvalset()}
                    className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm text-zinc-600 hover:bg-white"
                  >
                    删除
                  </button>
                </div>
              </div>

              {/* 筛选 + 导出：自适应换行工具栏（控件 flex 弹性收缩，窄屏纵向折行而非横向滚动） */}
              <div className="mb-5 flex flex-wrap items-center gap-2 rounded-xl bg-zinc-50 px-3 py-2">
                <select
                  value={filterType}
                  onChange={(e) => setFilterType(e.target.value)}
                  title="按问题类型筛选"
                  className="h-8 min-w-0 w-full sm:w-40 md:w-36 shrink truncate rounded-lg border border-zinc-300 bg-white px-2 text-sm"
                >
                  <option value="">全部问题类型</option>
                  {ruleTypes.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <select
                  value={filterSeverity}
                  onChange={(e) => setFilterSeverity(e.target.value)}
                  title="按严重度筛选"
                  className="h-8 w-full sm:w-[76px] shrink-0 rounded-lg border border-zinc-300 bg-white px-2 text-sm"
                >
                  <option value="">严重度</option>
                  <option value="高">高</option>
                  <option value="中">中</option>
                  <option value="低">低</option>
                </select>
                <select
                  value={filterTask}
                  onChange={(e) => setFilterTask(e.target.value)}
                  title="按任务筛选"
                  className="h-8 min-w-0 w-full sm:w-32 shrink truncate rounded-lg border border-zinc-300 bg-white px-2 text-sm"
                >
                  <option value="">全部任务</option>
                  {tasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
                <div className="group relative min-w-0 w-full sm:w-36 shrink">
                  <input
                    value={filterCaseId}
                    onChange={(e) => setFilterCaseId(e.target.value)}
                    placeholder="case ID"
                    className="h-8 w-full rounded-lg border border-zinc-300 bg-white pl-7 pr-6 font-mono text-sm"
                    title="支持完整或部分 case ID（如 case_123_2 或 123_2），不区分大小写"
                  />
                  <svg
                    viewBox="0 0 24 24"
                    className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden
                  >
                    <circle cx="11" cy="11" r="7" />
                    <path d="m21 21-4.3-4.3" strokeLinecap="round" />
                  </svg>
                  {filterCaseId ? (
                    <button
                      onClick={() => setFilterCaseId('')}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-zinc-400 hover:text-zinc-600"
                      title="清空 case ID 搜索"
                    >
                      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                        <path d="M18 6 6 18M6 6l12 12" strokeLinecap="round" />
                      </svg>
                    </button>
                  ) : null}
                </div>
                {/* 加入时间范围：from ≤ 加入日期 ≤ to（含边界当天） */}
                <div className="flex h-8 w-full sm:w-auto shrink items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2">
                  <span className="text-xs text-zinc-400">加入时间</span>
                  <input
                    type="date"
                    value={filterAddedFrom}
                    max={filterAddedTo || undefined}
                    onChange={(e) => setFilterAddedFrom(e.target.value)}
                    title="加入时间起始日期（含当天）"
                    className="w-full min-w-0 sm:w-[104px] cursor-pointer bg-transparent text-xs tabular-nums outline-none"
                  />
                  <span className="text-xs text-zinc-300">–</span>
                  <input
                    type="date"
                    value={filterAddedTo}
                    min={filterAddedFrom || undefined}
                    onChange={(e) => setFilterAddedTo(e.target.value)}
                    title="加入时间截止日期（含当天）；留空表示至今"
                    className="w-full min-w-0 sm:w-[104px] cursor-pointer bg-transparent text-xs tabular-nums outline-none"
                  />
                </div>
                <div className="flex min-w-0 shrink items-center gap-2.5 text-xs text-zinc-500">
                  <span className="whitespace-nowrap">
                    命中 <b className="text-zinc-800">{filtered.length}</b>
                  </span>
                  {[
                    filterType,
                    filterSeverity,
                    filterTask,
                    filterCaseId.trim(),
                    filterAddedFrom,
                    filterAddedTo,
                  ].some(Boolean) ? (
                    <button
                      onClick={() => {
                        setFilterType('');
                        setFilterSeverity('');
                        setFilterTask('');
                        setFilterCaseId('');
                        setFilterAddedFrom('');
                        setFilterAddedTo('');
                      }}
                      className="whitespace-nowrap text-zinc-400 underline-offset-2 hover:text-zinc-600 hover:underline"
                    >
                      清空
                    </button>
                  ) : null}
                </div>

                {/* 导出操作组：复制 YAML 外置主按钮；导出 YAML/CSV、下载 case ID 收纳进「更多」 */}
                <div className="relative ml-auto flex shrink-0 items-center gap-1.5">
                  <button
                    onClick={() => void copyYaml()}
                    disabled={filtered.length === 0}
                    className="whitespace-nowrap rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    复制 YAML
                  </button>
                  <button
                    onClick={() => setExportMenuOpen((v) => !v)}
                    disabled={filtered.length === 0}
                    className="flex items-center whitespace-nowrap rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-sm text-zinc-600 hover:bg-zinc-50 disabled:opacity-50"
                  >
                    更多
                    <svg viewBox="0 0 24 24" className="ml-0.5 h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                      <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                  {exportMenuOpen ? (
                    <>
                      {/* 点击外部关闭 */}
                      <div className="fixed inset-0 z-40" onClick={() => setExportMenuOpen(false)} />
                      <div className="absolute right-0 top-full z-50 mt-1 w-40 overflow-hidden rounded-xl border border-zinc-200 bg-white py-1 shadow-lg">
                        <button
                          onClick={() => {
                            setExportMenuOpen(false);
                            void downloadExport('yaml');
                          }}
                          className="block w-full px-3 py-2 text-left text-sm text-zinc-700 hover:bg-zinc-50"
                        >
                          导出 YAML
                        </button>
                        <button
                          onClick={() => {
                            setExportMenuOpen(false);
                            void downloadExport('csv');
                          }}
                          className="block w-full px-3 py-2 text-left text-sm text-zinc-700 hover:bg-zinc-50"
                        >
                          导出 CSV
                        </button>
                        <button
                          onClick={() => {
                            setExportMenuOpen(false);
                            downloadCaseIds();
                          }}
                          className="block w-full px-3 py-2 text-left font-mono text-sm text-zinc-700 hover:bg-zinc-50"
                        >
                          下载 case ID
                        </button>
                      </div>
                    </>
                  ) : null}
                </div>
              </div>

              {/* 问题分布统计：按问题类型聚合当前评测集的标注分布 */}
              <div className="mb-5 rounded-xl border border-zinc-200">
                <button
                  onClick={() => setStatsOpen((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-3 text-left"
                >
                  <span className="text-sm font-semibold text-zinc-700">
                    问题分布
                    <span className="ml-2 font-normal text-zinc-400">
                      {typeStats.length > 0
                        ? `${typeStats.length} 类问题 · ${statsTotal} 处标注`
                        : '暂无标注数据'}
                    </span>
                    <span className="group relative ml-1.5 inline-flex align-middle">
                      <span className="inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full border border-zinc-300 text-[10px] leading-none text-zinc-400 transition-colors group-hover:border-zinc-400 group-hover:text-zinc-600">
                        i
                      </span>
                      <span className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 w-max max-w-xs -translate-x-1/2 rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-normal leading-relaxed text-white opacity-0 shadow-lg transition-opacity duration-100 group-hover:opacity-100">
                        按问题类型展开计数，一条标注含多类问题时会分别计入，故处数 ≥ 样本条数
                        <span className="absolute left-1/2 top-full -translate-x-1/2 border-4 border-transparent border-t-zinc-800" />
                      </span>
                    </span>
                  </span>
                  <span className="text-xs text-zinc-400">{statsOpen ? '收起 ▲' : '展开 ▼'}</span>
                </button>
                {statsOpen ? (
                  <div className="border-t border-zinc-100 px-4 py-4">
                    {typeStats.length === 0 ? (
                      <div className="py-4 text-center text-sm text-zinc-400">
                        该评测集还没有样本标注，无法统计
                      </div>
                    ) : (
                      <div className="flex flex-col gap-5">
                        {/* 单列布局：每行 = 名称(自适应截断) + 条形 + 处数 + 占比 + 严重度。
                            不做双列分栏 —— 固定列合计约 336px，双列时窄容器下
                            会把名称列挤到 0 并溢出卡片边界。 */}
                        {statsGroups.map(([category, list]) => {
                          const catCount = list.reduce((sum, s) => sum + s.count, 0);
                          return (
                            <div key={category}>
                              <div className="mb-1 flex items-baseline justify-between border-b border-zinc-200 pb-1">
                                <span className="truncate text-[13px] font-semibold text-zinc-700">
                                  {category}
                                </span>
                                <span className="shrink-0 text-xs tabular-nums text-zinc-400">
                                  {catCount} 处
                                </span>
                              </div>
                              <div>
                                {list.map((st) => {
                                  const pct =
                                    statsTotal > 0
                                      ? ((st.count / statsTotal) * 100).toFixed(1)
                                      : '0';
                                  const width =
                                    statsMax > 0 ? Math.max(4, (st.count / statsMax) * 100) : 0;
                                  return (
                                    <button
                                      key={st.problemType}
                                      onClick={() => {
                                        setFilterType(st.problemType);
                                        setStatsOpen(false);
                                      }}
                                      title="点击按该问题类型筛选样本"
                                      className="flex w-full items-center gap-3 rounded-lg px-1 py-1.5 text-left text-xs hover:bg-zinc-50"
                                    >
                                      <span className="group relative min-w-0 flex-1 cursor-pointer">
                                        <span className="block truncate text-zinc-600">
                                          {st.problemType}
                                          {st.subCategory ? (
                                            <span className="text-zinc-400">
                                              （{st.subCategory}）
                                            </span>
                                          ) : null}
                                        </span>
                                        <span className="pointer-events-none absolute left-0 top-full z-50 mt-1 w-max max-w-xs rounded-lg bg-zinc-800 px-3 py-1.5 text-xs leading-relaxed text-white opacity-0 shadow-lg transition-opacity duration-100 group-hover:opacity-100">
                                          {st.problemType}
                                          {st.subCategory ? `（${st.subCategory}）` : null}
                                          <span className="absolute bottom-full left-4 border-4 border-transparent border-b-zinc-800" />
                                        </span>
                                      </span>
                                      <span className="w-24 shrink-0">
                                        <span className="block h-1.5 w-full overflow-hidden rounded-full bg-zinc-100">
                                          <span
                                            className="block h-full rounded-full bg-indigo-500"
                                            style={{ width: `${width}%` }}
                                          />
                                        </span>
                                      </span>
                                      <span className="w-9 shrink-0 text-right font-semibold tabular-nums text-zinc-800">
                                        {st.count}
                                      </span>
                                      <span className="w-12 shrink-0 text-right tabular-nums text-zinc-400">
                                        {pct}%
                                      </span>
                                      <span className="flex w-[104px] shrink-0 items-center justify-end tabular-nums">
                                        <span
                                          className={`inline-block w-8 ${
                                            st.high > 0 ? 'text-red-500' : 'text-zinc-300'
                                          }`}
                                        >
                                          高{st.high}
                                        </span>
                                        <span
                                          className={`inline-block w-8 ${
                                            st.mid > 0 ? 'text-amber-600' : 'text-zinc-300'
                                          }`}
                                        >
                                          中{st.mid}
                                        </span>
                                        <span
                                          className={`inline-block w-7 ${
                                            st.low > 0 ? 'text-zinc-500' : 'text-zinc-300'
                                          }`}
                                        >
                                          低{st.low}
                                        </span>
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : null}
              </div>

              {samplesLoading ? (
                <div className="py-8 text-center text-sm text-zinc-400">加载中…</div>
              ) : filtered.length === 0 ? (
                <EmptyHint text="该评测集还没有样本，点击「添加标注数据」加入" />
              ) : (
                <div className="space-y-2">
                  {filtered.map((s) => (
                    <div
                      key={keyOf(s)}
                      onClick={() => void openDetail(s)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          void openDetail(s);
                        }
                      }}
                      className="cursor-pointer rounded-xl border border-zinc-200 p-4 transition hover:border-indigo-300 hover:shadow-sm"
                    >
                      {/* 首行：case 标识 + 徽章 + 元信息 + 加入时间 + 操作。窄屏 flex-wrap 自动换段，宽屏单行 */}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                        <div className="flex min-w-0 shrink items-center gap-2.5">
                          <span className="shrink-0 rounded-lg bg-indigo-50 px-2.5 py-1 font-mono text-xs font-semibold text-indigo-700">
                            case_{s.sessionId}_{s.turnIndex}
                          </span>
                          <span className="shrink-0 text-sm text-zinc-700">
                            第 {s.turnIndex} 轮（{s.speaker === 'assistant' ? 'AI' : '用户'}）
                          </span>
                          <SeverityBadge severity={s.severity} />
                          {s.missed ? (
                            <span className="shrink-0 rounded bg-orange-100 px-1.5 py-0.5 text-xs text-orange-600">
                              漏标
                            </span>
                          ) : null}
                        </div>
                        <div className="group relative min-w-0 flex-1 basis-48">
                          <div className="truncate text-xs text-zinc-400">
                            {s.taskTitle} · 标注 {s.annotator} · 上下文 {s.contextTurns} 轮
                          </div>
                          <span className="pointer-events-none absolute right-0 top-full z-50 mt-1 w-max max-w-md rounded-lg bg-zinc-800 px-3 py-1.5 text-xs leading-relaxed text-white opacity-0 shadow-lg transition-opacity duration-100 group-hover:opacity-100">
                            {s.taskTitle} · 标注 {s.annotator} · 上下文 {s.contextTurns} 轮
                            <span className="absolute bottom-full right-4 border-4 border-transparent border-b-zinc-800" />
                          </span>
                        </div>
                        {/* 加入评测集时间：紧凑日期，悬浮气泡显示完整时间 */}
                        <span className="group/addtime relative flex shrink-0 items-center gap-1 whitespace-nowrap text-xs text-zinc-400">
                          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                            <path d="M8 2v4M16 2v4" strokeLinecap="round" />
                            <rect x="3" y="4" width="18" height="18" rx="2" />
                            <path d="M3 10h18" />
                          </svg>
                          {localDate(s.addedAt) ?? '—'}
                          <span className="pointer-events-none absolute bottom-full right-0 z-50 mb-1 w-max rounded-lg bg-zinc-800 px-2.5 py-1.5 text-xs leading-relaxed text-white opacity-0 shadow-lg transition-opacity duration-100 group-hover/addtime:opacity-100">
                            加入评测集：{fmtDateTime(s.addedAt)}
                            <span className="absolute left-1/2 top-full -translate-x-1/2 border-4 border-transparent border-t-zinc-800" />
                          </span>
                        </span>
                        <div className="ml-auto flex shrink-0 items-center gap-3 whitespace-nowrap">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              void openDetail(s);
                            }}
                            className="text-xs text-indigo-600 hover:text-indigo-700"
                          >
                            查看
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              void removeSample(s);
                            }}
                            className="text-xs text-zinc-400 hover:text-red-500"
                            title="从该评测集移除（不删除标注数据）"
                          >
                            移除
                          </button>
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {s.problemTypes.map((p) => (
                          <span key={p} className="rounded bg-red-50 px-1.5 py-0.5 text-xs text-red-600">
                            {p}
                          </span>
                        ))}
                      </div>
                      {s.comment ? <div className="mt-1.5 text-sm text-zinc-600">{s.comment}</div> : null}
                      {s.expectedBehavior ? (
                        <div className="mt-0.5 text-xs text-zinc-500">期望行为：{s.expectedBehavior}</div>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {/* 样本详情：查看完整轮次及问题 */}
      {detail ? (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:p-8"
          onClick={closeDetail}
        >
          <div
            className="w-full max-w-4xl rounded-2xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-lg font-bold text-zinc-900">标注详情</h3>
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-zinc-500">
                  <span className="rounded-lg bg-indigo-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-indigo-700">
                    case_{detail.sessionId}_{detail.turnIndex}
                  </span>
                  <span>
                    第 {detail.turnIndex} 轮（{detail.speaker === 'assistant' ? 'AI' : '用户'}）
                  </span>
                  <SeverityBadge severity={detail.severity} />
                  {detail.missed ? (
                    <span className="rounded bg-orange-100 px-1.5 py-0.5 text-xs text-orange-600">漏标</span>
                  ) : null}
                  <span className="text-zinc-400">
                    {detail.taskTitle} · 用户 {detail.sessionUserId} · 标注 {detail.annotator}
                  </span>
                  <span className="text-zinc-400">
                    · 加入评测集 {fmtDateTime(detail.addedAt)}
                  </span>
                </div>
              </div>
              <details key={detail.id} className="min-w-0 rounded border p-3">
                <summary className="cursor-pointer text-sm">user prompt</summary>
                <div className="mt-2 whitespace-pre-wrap break-words text-sm">{detail.userPrompt ?? '未提供 user prompt'}</div>
              </details>
              <button
                onClick={closeDetail}
                className="shrink-0 rounded-lg border border-zinc-300 px-3 py-1.5 text-sm text-zinc-600 hover:bg-white"
              >
                关闭
              </button>
            </div>

            {/* 问题标注 */}
            <div className="mb-4 rounded-xl bg-zinc-50 p-4">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-400">问题标注</div>
              <div className="flex flex-wrap items-center gap-1.5">
                {detail.problemTypes.map((p) => (
                  <span key={p} className="rounded bg-red-50 px-2 py-0.5 text-sm text-red-600">
                    {p}
                  </span>
                ))}
                <span className="text-sm text-zinc-500">严重度：</span>
                <SeverityBadge severity={detail.severity} />
              </div>
              {detail.comment ? (
                <div className="mt-2 text-sm text-zinc-700">
                  <span className="text-xs font-semibold text-zinc-400">备注：</span>
                  {detail.comment}
                </div>
              ) : null}
              {detail.expectedBehavior ? (
                <div className="mt-1 text-sm text-zinc-700">
                  <span className="text-xs font-semibold text-zinc-400">期望行为：</span>
                  {detail.expectedBehavior}
                </div>
              ) : null}
            </div>

            {/* 音频核查 */}
            <div className="mb-4">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-400">音频核查</div>
              {detailAudio ? (
                <ReadonlyAudio
                  key={detail.sessionId}
                  sessionId={detail.sessionId}
                  audioUrl={detailAudio.audioUrl}
                  recordUrl={detailAudio.recordUrl}
                  audioName={detailAudio.audioName}
                  durationSec={detailAudio.durationSec}
                  turns={detailTurns ?? []}
                  seekRequest={seekRequest}
                />
              ) : detailLoading ? (
                <div className="py-3 text-center text-sm text-zinc-400">音频信息加载中…</div>
              ) : (
                <div className="py-3 text-center text-sm text-zinc-400">音频信息不可用</div>
              )}
            </div>

            {/* 完整轮次 */}
            <div>
              <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-400">
                完整轮次（标注轮次高亮，含截止标注轮次的全部上文）
              </div>
              {detailLoading ? (
                <div className="py-8 text-center text-sm text-zinc-400">轮次加载中…</div>
              ) : detailError ? (
                <div className="py-8 text-center text-sm text-red-500">{detailError}</div>
              ) : detailTurns && detailTurns.length === 0 ? (
                <EmptyHint text="该会话没有轮次数据" />
              ) : detailGroups ? (
                <div className="max-h-[55vh] space-y-3 overflow-y-auto rounded-xl bg-zinc-50 p-4">
                  {detailGroups.before.map((t) => (
                    <TurnBubble
                      key={t.turnIndex}
                      turn={t}
                      anchored={detailHasAudio ? true : undefined}
                      startSec={detailHasAudio ? (t.startSec ?? null) : null}
                      onClick={() => seekTurn(t.turnIndex)}
                    />
                  ))}
                  <div ref={currentTurnRef}>
                    {detailGroups.current.map((t) => (
                      <TurnBubble
                        key={t.turnIndex}
                        turn={t}
                        labeled
                        anchored={detailHasAudio ? true : undefined}
                        startSec={detailHasAudio ? (t.startSec ?? null) : null}
                        infoExtra={
                          <span className="rounded bg-red-100 px-1 font-medium text-red-600">标注轮次</span>
                        }
                        onClick={() => seekTurn(t.turnIndex)}
                      />
                    ))}
                  </div>
                  {detailGroups.after.length > 0 ? (
                    <>
                      <div className="border-t border-zinc-200 pt-2 text-center text-xs text-zinc-400">
                        —— 标注轮次之后 ——
                      </div>
                      <div className="space-y-3 opacity-60">
                        {detailGroups.after.map((t) => (
                          <TurnBubble
                            key={t.turnIndex}
                            turn={t}
                            anchored={detailHasAudio ? true : undefined}
                            startSec={detailHasAudio ? (t.startSec ?? null) : null}
                            onClick={() => seekTurn(t.turnIndex)}
                          />
                        ))}
                      </div>
                    </>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {/* 添加标注数据选择器 */}
      {pickerOpen ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:p-8">
          <div className="w-full max-w-3xl rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-zinc-900">添加标注数据</h3>
                <p className="text-sm text-zinc-500">
                  候选池 = 验收通过的数据（免审任务全部 / 审查通过 + 漏标）。勾选后批量加入，或单条加入。
                </p>
              </div>
              <button
                onClick={() => setPickerOpen(false)}
                className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm text-zinc-600 hover:bg-white"
              >
                关闭
              </button>
            </div>

            <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl bg-zinc-50 p-3">
              <input
                value={pickerQ}
                onChange={(e) => setPickerQ(e.target.value)}
                placeholder="搜索任务 / 用户 / 备注"
                className="w-52 rounded-lg border border-zinc-300 px-2.5 py-1.5 text-sm"
              />
              <select
                value={pickerType}
                onChange={(e) => setPickerType(e.target.value)}
                className="rounded-lg border border-zinc-300 px-2.5 py-1.5 text-sm"
              >
                <option value="">全部问题类型</option>
                {ruleTypes.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <select
                value={pickerSeverity}
                onChange={(e) => setPickerSeverity(e.target.value)}
                className="rounded-lg border border-zinc-300 px-2.5 py-1.5 text-sm"
              >
                <option value="">全部严重度</option>
                <option value="高">高</option>
                <option value="中">中</option>
                <option value="低">低</option>
              </select>
              <select
                value={pickerTask}
                onChange={(e) => setPickerTask(e.target.value)}
                className="rounded-lg border border-zinc-300 px-2.5 py-1.5 text-sm"
              >
                <option value="">全部任务</option>
                {pickerTasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
              <div className="ml-auto text-sm text-zinc-500">
                已选 <b className="text-zinc-800">{picked.size}</b> 条
              </div>
            </div>

            {pickerLoading ? (
              <div className="py-8 text-center text-sm text-zinc-400">加载中…</div>
            ) : filteredCandidates.length === 0 ? (
              <EmptyHint text="没有可加入的候选数据" />
            ) : (
              <div className="max-h-[55vh] space-y-2 overflow-y-auto pr-1">
                {filteredCandidates.map((s) => {
                  const k = keyOf(s);
                  const checked = picked.has(k);
                  return (
                    <div
                      key={k}
                      className={`rounded-xl border p-3 ${
                        checked ? 'border-indigo-300 bg-indigo-50' : 'border-zinc-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePick(s)}
                            className="h-4 w-4 shrink-0"
                          />
                          <span className="rounded-lg bg-indigo-50 px-2 py-0.5 font-mono text-xs font-semibold text-indigo-700">
                            case_{s.sessionId}_{s.turnIndex}
                          </span>
                          <span className="text-sm text-zinc-700">
                            第 {s.turnIndex} 轮（{s.speaker === 'assistant' ? 'AI' : '用户'}）
                          </span>
                          <SeverityBadge severity={s.severity} />
                        </label>
                        <button
                          onClick={() => addSingle(s)}
                          disabled={adding}
                          className="shrink-0 rounded-lg bg-indigo-600 px-3 py-1 text-xs text-white hover:bg-indigo-700 disabled:opacity-50"
                        >
                          加入
                        </button>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1 pl-6">
                        {s.problemTypes.map((p) => (
                          <span key={p} className="rounded bg-red-50 px-1.5 py-0.5 text-xs text-red-600">
                            {p}
                          </span>
                        ))}
                        <span className="text-xs text-zinc-400">
                          {s.taskTitle} · 用户 {s.sessionUserId} · {s.annotator}
                          <span className="block max-w-xl truncate text-zinc-500">user prompt：{s.userPrompt ?? '未提供'}</span>
                        </span>
                      </div>
                      {s.comment ? <div className="mt-1 pl-6 text-xs text-zinc-500">{s.comment}</div> : null}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="mt-4 flex items-center justify-end gap-2 border-t border-zinc-100 pt-4">
              <button
                onClick={() => setPickerOpen(false)}
                className="rounded-lg border border-zinc-300 px-4 py-1.5 text-sm text-zinc-600 hover:bg-white"
              >
                取消
              </button>
              <button
                onClick={addSelected}
                disabled={picked.size === 0 || adding}
                className="rounded-lg bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {adding ? '加入中…' : `加入所选（${picked.size}）`}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {toast ? <Toast msg={toast.msg} type={toast.type} /> : null}
    </>
  );
}
