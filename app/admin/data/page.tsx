'use client';

import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { EmptyHint, PageLoading, Toast } from '@/app/_components/ui';
import {
  IconDoc,
  IconBolt,
  IconMoon,
  IconPhone,
  IconHeadphone,
  IconCheck,
} from '@/app/_components/icons';
import type { SessionInfo } from '@/lib/types';
import { MAX_CSV_BYTES, CSV_SIZE_ERROR } from '@/lib/csv-upload';

interface TaskBrief {
  id: number;
  title: string;
  total: number;
  done: number;
  rejected: number;
  deadline: string | null;
  status: string;
}

/** 生成分页页码序列：首尾固定，当前页前后各 1 页，其余用 -1 表示省略号 */
function pageNumbers(current: number, totalPages: number): number[] {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
  const set = new Set<number>([1, totalPages, current - 1, current, current + 1]);
  const pages = [...set].filter((p) => p >= 1 && p <= totalPages).sort((a, b) => a - b);
  const out: number[] = [];
  for (let i = 0; i < pages.length; i++) {
    if (i > 0 && pages[i] - pages[i - 1] > 1) out.push(-1);
    out.push(pages[i]);
  }
  return out;
}

export default function AdminDataPage() {
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [keyword, setKeyword] = useState('');
  // 首次数据加载 loading（后续翻页/搜索走列表内刷新，不再整页骨架）
  const [initialLoading, setInitialLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [importResult, setImportResult] = useState<string | null>(null);
  // 导入进度（流式）：processed/total 行 + 已新增/已跳过/已补充
  const [importProgress, setImportProgress] = useState<{
    processed: number;
    total: number;
    imported: number;
    skipped: number;
    updated: number;
  } | null>(null);
  const [toast, setToast] = useState<{ msg: string; type: 'ok' | 'err' } | null>(null);
  const [previewId, setPreviewId] = useState<number | null>(null);
  // 会话池分页（服务端分页，每页 20 条）
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  // 勾选删除（单个/批量）
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [deleting, setDeleting] = useState(false);
  // 下载数据（导出与导入口径一致的 CSV）
  const [downloading, setDownloading] = useState(false);
  // user prompt 全文查看弹窗（表格内单行截断，点击查看完整内容）
  const [promptView, setPromptView] = useState<{ userId: string; content: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const PAGE_SIZE = 20;

  const load = useCallback(async (kw = '', pg = 1) => {
    try {
    setLoadError(null);
    const res = await fetch(
      `/api/sessions?keyword=${encodeURIComponent(kw)}&page=${pg}&pageSize=${PAGE_SIZE}`
    );
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error || '会话加载失败');
    if (data.success) {
      setSessions(data.sessions);
      setTotal(Number(data.total ?? data.sessions.length));
      setPage(Number(data.page ?? pg));
      // 翻页/搜索后清空勾选，避免跨页误删
      setSelected(new Set());
    }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '会话加载失败，请重试');
    } finally {
      setInitialLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // user prompt 弹窗打开时支持 Esc 键关闭
  useEffect(() => {
    if (!promptView) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPromptView(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [promptView]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const showToast = (msg: string, type: 'ok' | 'err') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  // 删除单个会话（连同其轮次、任务项、标注、评测集引用与已上传音频）
  const deleteOne = async (s: SessionInfo) => {
    if (
      !confirm(
        `确定删除会话「${s.userId}」？\n将同时删除其全部轮次、任务项、标注与评测集引用，且不可恢复。`
      )
    )
      return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/sessions/${s.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        showToast(`已删除 1 通会话`, 'ok');
        // 删除后若当前页只剩这一条，回退一页
        const remain = total - 1;
        const targetPage = remain > 0 && (page - 1) * PAGE_SIZE >= remain ? Math.max(1, page - 1) : page;
        load(keyword, targetPage);
      } else {
        showToast(data.error ?? '删除失败', 'err');
      }
    } finally {
      setDeleting(false);
    }
  };

  // 批量删除勾选的会话
  const deleteSelected = async () => {
    const ids = [...selected];
    if (ids.length === 0) return;
    if (!confirm(`确定删除选中的 ${ids.length} 通会话？\n将同时删除其全部轮次、任务项、标注与评测集引用，且不可恢复。`))
      return;
    setDeleting(true);
    try {
      const res = await fetch('/api/sessions', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      });
      const data = await res.json();
      if (data.success) {
        showToast(`已删除 ${data.deleted} 通会话`, 'ok');
        const remain = total - Number(data.deleted ?? ids.length);
        const targetPage = remain > 0 && (page - 1) * PAGE_SIZE >= remain ? Math.max(1, page - 1) : page;
        load(keyword, targetPage);
      } else {
        showToast(data.error ?? '批量删除失败', 'err');
      }
    } finally {
      setDeleting(false);
    }
  };

  // 下载数据：勾选行按 ids 导出；无勾选则按当前搜索词导出全部筛选结果。
  // 导出字段与导入 CSV 完全一致，下载文件可直接回导。
  const downloadData = async () => {
    setDownloading(true);
    try {
      const qs = new URLSearchParams();
      if (selected.size > 0) qs.set('ids', [...selected].join(','));
      else if (keyword.trim()) qs.set('keyword', keyword.trim());
      const res = await fetch(`/api/sessions/export?${qs.toString()}`);
      const contentType = res.headers.get('content-type') ?? '';
      if (!res.ok || !contentType.includes('text/csv')) {
        let msg = '下载失败';
        try {
          const data = await res.json();
          msg = data.error ?? msg;
        } catch {
          // 非 JSON 错误体时使用默认文案
        }
        showToast(msg, 'err');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.headers.get('content-disposition')?.match(/filename="?([^";]+)"?/)?.[1] ?? 'sessions.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast(
        selected.size > 0
          ? `已开始下载选中的 ${selected.size} 通会话数据`
          : keyword.trim()
            ? '已开始下载当前搜索结果数据'
            : '已开始下载全部会话数据',
        'ok'
      );
    } catch (e) {
      showToast(e instanceof Error ? e.message : '下载失败', 'err');
    } finally {
      setDownloading(false);
    }
  };

  const allChecked = sessions.length > 0 && sessions.every((s) => selected.has(s.id));
  const toggleAll = () => {
    if (allChecked) setSelected(new Set());
    else setSelected(new Set(sessions.map((s) => s.id)));
  };
  const toggleOne = (id: number) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  const [promptOnly, setPromptOnly] = useState(false);
  const doUpload = async (file: File) => {
    if (file.size > MAX_CSV_BYTES) {
      showToast(CSV_SIZE_ERROR, 'err');
      return;
    }
    setUploading(true);
    setImportResult(null);
    setImportProgress({ processed: 0, total: 0, imported: 0, skipped: 0, updated: 0 });
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch(promptOnly ? '/api/import/csv?mode=prompt-only' : '/api/import/csv', {
        method: 'POST',
        ...(promptOnly
          ? { headers: { 'Content-Type': 'text/csv; charset=utf-8' }, body: file }
          : { body: form }),
      });

      if (!res.ok || !res.body) {
        let msg = '导入失败';
        try {
          const data = await res.json();
          msg = data.error ?? msg;
        } catch {
          // 非 JSON 错误体时使用默认文案
        }
        showToast(msg, 'err');
        return;
      }

      // 读取流式响应（每行一个 JSON 事件）：progress / done / error
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let donePayload: {
        fileName: string;
        imported: number;
        skipped: number;
        updated: number;
        turnCount: number;
        sessionTotal: number;
      } | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line) continue;
          let evt: { type: string; [k: string]: unknown };
          try {
            evt = JSON.parse(line);
          } catch {
            continue;
          }
          if (evt.type === 'progress') {
            setImportProgress({
              processed: Number(evt.processed ?? 0),
              total: Number(evt.total ?? 0),
              imported: Number(evt.imported ?? 0),
              skipped: Number(evt.skipped ?? 0),
              updated: Number(evt.updated ?? 0),
            });
          } else if (evt.type === 'done') {
            if (evt.mode === 'prompt-only') {
              const unmatched = evt.unmatchedRows as { row: number; userId: string; time: string }[];
              setImportResult(`只补充 user prompt：输入 ${evt.total}，updated ${evt.updated}，existing ${evt.existing}，unmatched ${evt.unmatched}，ambiguous ${evt.ambiguous}，空 prompt 跳过 ${evt.emptyPrompt}（不计成功）。完整未匹配列表：\n${unmatched.map(r => `CSV行${r.row} 用户${r.userId} ${r.time}`).join('\n') || '无'}`);
              showToast('仅补空处理完成，未新增会话或修改关联数据', 'ok');
              load('', 1);
              return;
            }
            donePayload = {
              fileName: String(evt.fileName ?? file.name),
              imported: Number(evt.imported ?? 0),
              skipped: Number(evt.skipped ?? 0),
              updated: Number(evt.updated ?? 0),
              turnCount: Number(evt.turnCount ?? 0),
              sessionTotal: Number(evt.sessionTotal ?? 0),
            };
          } else if (evt.type === 'error') {
            showToast(String(evt.error ?? '导入失败'), 'err');
            return;
          }
        }
      }

      if (donePayload) {
        const updatedMsg =
          donePayload.updated > 0 ? `，补充 userprompt ${donePayload.updated} 条` : '';
        showToast(
          `导入成功：新增 ${donePayload.imported} 通会话 / ${donePayload.turnCount} 个轮次${
            donePayload.skipped > 0 ? `，跳过 ${donePayload.skipped} 条` : ''
          }${updatedMsg}`,
          'ok'
        );
        const skippedMsg =
          donePayload.skipped > 0 ? `（跳过 ${donePayload.skipped} 条：已存在或无法解析）` : '';
        const updatedNote =
          donePayload.updated > 0 ? `，为 ${donePayload.updated} 条已存在会话补充了 userprompt（仅补空，不覆盖）` : '';
        setImportResult(
          `文件「${donePayload.fileName}」新增 ${donePayload.imported} 通会话、${donePayload.turnCount} 个轮次${skippedMsg}${updatedNote}；会话池现有共 ${donePayload.sessionTotal} 通`
        );
        // 导入后清空搜索词并回到第一页，避免残留筛选导致「会话池总数」和导入结果对不上
        setKeyword('');
        load('', 1);
      } else {
        showToast('导入失败：未收到结果', 'err');
      }
    } catch (e) {
      showToast(e instanceof Error ? e.message : '导入失败', 'err');
    } finally {
      setUploading(false);
      setImportProgress(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
      <>
      <div className="space-y-6">
        <section className="rounded-2xl bg-white p-6 shadow-sm">
          <h2 className="mb-1 text-lg font-bold text-zinc-900">导入通话记录</h2>
          <label className="mb-3 block text-sm"><input type="checkbox" checked={promptOnly} disabled={uploading} onChange={e => setPromptOnly(e.target.checked)} /> 只补充 user prompt（独立模式：用户ID + 接通时间按分钟匹配，只补空；无需通话记录，歧义跳过，不新增会话）</label>
          <p className="mb-4 text-sm text-zinc-500">
            上传 CSV（必需列：用户ID、通话记录；其余列可选）。系统按「编号轮次」解析多轮对话，自动识别 &lt;WAIT&gt;、被打断、用户沉默 标记。重复导入自动去重。
          </p>
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) doUpload(f);
            }}
            className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-zinc-300 py-10 transition hover:border-indigo-400"
          >
            <IconDoc className="mb-2 h-10 w-10 text-zinc-300" stroke strokeWidth={1.5} />
            <p className="mb-3 text-sm text-zinc-500">拖拽 CSV 文件到此处，或</p>
            <div className="flex gap-3">
              <button
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
                className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {uploading ? '导入中…' : '选择文件上传'}
              </button>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept=".csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) doUpload(f);
              }}
            />
          </div>
          {uploading && importProgress ? (
            <div className="mt-4">
              <div className="mb-1 flex items-center justify-between text-xs text-zinc-500">
                <span className="font-medium text-zinc-600">正在导入…</span>
                <span>
                  {importProgress.total > 0
                    ? `${importProgress.processed}/${importProgress.total} 行 · 新增 ${importProgress.imported} 通 · 跳过 ${importProgress.skipped} 条${
                        importProgress.updated > 0 ? ` · 补充 ${importProgress.updated} 条` : ''
                      }`
                    : '解析中…'}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-100">
                <div
                  className="h-full rounded-full bg-indigo-500 transition-all duration-150"
                  style={{
                    width: `${
                      importProgress.total > 0
                        ? Math.round((importProgress.processed / importProgress.total) * 100)
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>
          ) : null}
          {importResult ? (
            <div className="mt-4 whitespace-pre-wrap break-words rounded-lg bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700">
              {importResult}
            </div>
          ) : null}
        </section>

        <section className="rounded-2xl bg-white p-6 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-bold text-zinc-900">
              会话池 <span className="ml-1 text-sm font-normal text-zinc-400">共 {total} 通</span>
            </h2>
            <div className="flex gap-2">
              <input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') load(keyword, 1);
                }}
                placeholder="搜索 用户ID / 来源 / 机器人ID"
                className="w-64 rounded-lg border border-zinc-300 px-3 py-1.5 text-sm outline-none focus:border-indigo-500"
              />
              <button
                onClick={() => load(keyword, 1)}
                className="rounded-lg bg-zinc-800 px-4 py-1.5 text-sm text-white hover:bg-zinc-700"
              >
                搜索
              </button>
              <button
                onClick={downloadData}
                disabled={downloading || total === 0}
                className="rounded-lg border border-indigo-300 px-4 py-1.5 text-sm font-medium text-indigo-600 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-40"
                title={
                  selected.size > 0
                    ? `下载选中的 ${selected.size} 通会话（字段与导入 CSV 一致）`
                    : keyword.trim()
                      ? '下载当前搜索结果的全部数据（字段与导入 CSV 一致）'
                      : '下载全部会话数据（字段与导入 CSV 一致）'
                }
              >
                {downloading ? '下载中…' : '下载数据'}
              </button>
              <button
                onClick={deleteSelected}
                disabled={deleting || selected.size === 0}
                className="rounded-lg bg-red-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-40"
                title={selected.size === 0 ? '先勾选要删除的会话' : `删除选中的 ${selected.size} 通会话`}
              >
                批量删除{selected.size > 0 ? `（${selected.size}）` : ''}
              </button>
            </div>
          </div>
          {initialLoading ? (
            <PageLoading rows={8} />
          ) : loadError ? (
            <div role="alert" className="p-6 text-red-600">
              数据加载失败：{loadError}（不是无数据）
              <button className="ml-3 underline" onClick={() => void load(keyword, page)}>重试</button>
            </div>
          ) : sessions.length === 0 ? (
            <EmptyHint text="还没有会话数据，先上传 CSV 导入通话记录" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="whitespace-nowrap border-b border-zinc-200 text-left text-zinc-500">
                    <th className="w-10 py-2 pr-2 font-medium">
                      <input
                        type="checkbox"
                        checked={allChecked}
                        onChange={toggleAll}
                        title="全选本页"
                      />
                    </th>
                    <th className="py-2 pr-4 font-medium">用户ID</th>
                    <th className="py-2 pr-4 font-medium">user prompt</th>
                    <th className="py-2 pr-4 font-medium">来源</th>
                    <th className="py-2 pr-4 font-medium">机器人</th>
                    <th className="py-2 pr-4 font-medium">接通时间</th>
                    <th className="py-2 pr-4 font-medium">上传时间</th>
                    <th className="py-2 pr-4 font-medium">时长</th>
                    <th className="py-2 pr-4 font-medium">轮次</th>
                    <th className="py-2 pr-4 font-medium">音频</th>
                    <th className="py-2 pr-4 font-medium">转化</th>
                    <th className="py-2 font-medium">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {sessions.map((s) => (
                    <Fragment key={s.id}>
                    <tr className="whitespace-nowrap border-b border-zinc-100 hover:bg-zinc-50">
                      <td className="py-2.5 pr-2">
                        <input
                          type="checkbox"
                          checked={selected.has(s.id)}
                          onChange={() => toggleOne(s.id)}
                        />
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-zinc-800">{s.userId}</td>
                      <td className="max-w-48 py-2.5 pr-4">
                        {s.userPrompt ? (
                          <button
                            onClick={() => setPromptView({ userId: s.userId, content: s.userPrompt ?? '' })}
                            className="block max-w-48 truncate rounded bg-emerald-50 px-1.5 py-0.5 text-left text-xs text-emerald-700 hover:bg-emerald-100"
                            title="点击查看全文"
                          >
                            {s.userPrompt}
                          </button>
                        ) : (
                          <span className="text-xs text-zinc-300">未补充</span>
                        )}
                      </td>
                      <td className="max-w-52 truncate py-2.5 pr-4 text-zinc-600" title={s.leadsSource ?? ''}>
                        {s.leadsSource ?? '-'}
                      </td>
                      <td className="py-2.5 pr-4 text-zinc-600">{s.robotId ?? '-'}</td>
                      <td className="py-2.5 pr-4 text-zinc-600">{s.callTime ?? '-'}</td>
                      <td className="py-2.5 pr-4 text-zinc-600">{s.uploadedAt ?? '-'}</td>
                      <td className="py-2.5 pr-4 text-zinc-600">
                        {s.durationSec ? `${Math.floor(s.durationSec / 60)}分${s.durationSec % 60}秒` : '-'}
                      </td>
                      <td className="py-2.5 pr-4">
                        <span className="rounded bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                          {s.turnCount} 轮
                        </span>
                      </td>
                      <td className="py-2.5 pr-4">
                        <AudioCell session={s} onDone={() => load(keyword, page)} />
                      </td>
                      <td className="py-2.5 pr-4 text-zinc-500">{s.convertStatus ?? '-'}</td>
                      <td className="py-2.5">
                        <div className="flex items-center gap-3">
                          <button
                            onClick={() => setPreviewId(previewId === s.id ? null : s.id)}
                            className="text-indigo-600 hover:underline"
                          >
                            {previewId === s.id ? '收起' : '查看对话'}
                          </button>
                          <button
                            onClick={() => deleteOne(s)}
                            disabled={deleting}
                            className="text-zinc-400 hover:text-red-500 disabled:opacity-50"
                            title="删除该会话"
                          >
                            删除
                          </button>
                        </div>
                      </td>
                    </tr>
                    {/* 行内展开：对话预览直接渲染在该会话行下方 */}
                    {previewId === s.id ? (
                      <tr>
                        <td colSpan={12} className="border-b border-zinc-100 bg-zinc-50/60 p-0">
                          <SessionPreview sessionId={s.id} />
                        </td>
                      </tr>
                    ) : null}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {previewId !== null ? (
            <p className="mt-3 text-xs text-zinc-400">对话预览显示在对应会话行下方。</p>
          ) : null}

          {/* 分页：每页 20 条，支持翻页 */}
          {total > 0 ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 pt-4">
              <div className="text-xs text-zinc-500">
                共 {total} 通 · 第 {page}/{totalPages} 页 · 每页 {PAGE_SIZE} 条
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => load(keyword, 1)}
                  disabled={page <= 1}
                  className="rounded-lg border border-zinc-300 px-2.5 py-1 text-xs text-zinc-600 hover:border-indigo-400 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  首页
                </button>
                <button
                  onClick={() => load(keyword, page - 1)}
                  disabled={page <= 1}
                  className="rounded-lg border border-zinc-300 px-2.5 py-1 text-xs text-zinc-600 hover:border-indigo-400 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  上一页
                </button>
                {pageNumbers(page, totalPages).map((p) =>
                  p === -1 ? (
                    <span key={`e${p}`} className="px-1 text-xs text-zinc-400">
                      …
                    </span>
                  ) : (
                    <button
                      key={p}
                      onClick={() => load(keyword, p)}
                      className={`min-w-7 rounded-lg px-2 py-1 text-xs font-medium transition ${
                        p === page
                          ? 'bg-indigo-600 text-white'
                          : 'border border-zinc-300 text-zinc-600 hover:border-indigo-400 hover:text-indigo-600'
                      }`}
                    >
                      {p}
                    </button>
                  )
                )}
                <button
                  onClick={() => load(keyword, page + 1)}
                  disabled={page >= totalPages}
                  className="rounded-lg border border-zinc-300 px-2.5 py-1 text-xs text-zinc-600 hover:border-indigo-400 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  下一页
                </button>
                <button
                  onClick={() => load(keyword, totalPages)}
                  disabled={page >= totalPages}
                  className="rounded-lg border border-zinc-300 px-2.5 py-1 text-xs text-zinc-600 hover:border-indigo-400 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  末页
                </button>
              </div>
            </div>
          ) : null}
        </section>
      </div>
      {toast ? <Toast msg={toast.msg} type={toast.type} /> : null}
      {/* user prompt 全文查看弹窗 */}
      {promptView ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setPromptView(null)}
        >
          <div
            className="flex max-h-[80vh] w-full max-w-2xl flex-col rounded-xl bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-zinc-100 px-5 py-3">
              <div>
                <h3 className="text-sm font-semibold text-zinc-800">user prompt</h3>
                <p className="mt-0.5 font-mono text-xs text-zinc-400">用户 {promptView.userId}</p>
              </div>
              <button
                onClick={() => setPromptView(null)}
                className="rounded px-1.5 py-0.5 text-sm text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600"
                title="关闭（Esc）"
              >
                ✕
              </button>
            </div>
            <div className="overflow-y-auto whitespace-pre-wrap break-words px-5 py-4 text-sm leading-relaxed text-zinc-700">
              {promptView.content}
            </div>
            <div className="flex shrink-0 items-center justify-between border-t border-zinc-100 px-5 py-3">
              <span className="text-xs text-zinc-400">共 {promptView.content.length} 字</span>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(promptView.content).catch(() => {});
                  showToast('已复制全文', 'ok');
                }}
                className="rounded-lg border border-indigo-300 px-3 py-1.5 text-xs font-medium text-indigo-600 hover:bg-indigo-50"
              >
                复制全文
              </button>
            </div>
          </div>
        </div>
      ) : null}
      </>
  );
}

function SessionPreview({ sessionId }: { sessionId: number }) {
  const [turns, setTurns] = useState<{ turnIndex: number; role: string; text: string; flags: string[]; waitMs: number | null }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch(`/api/sessions/${sessionId}/transcript`)
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setTurns(d.turns);
        else setError(d.error ?? '加载失败');
      })
      .catch(() => setError('网络错误，请重试'))
      .finally(() => setLoading(false));
  }, [sessionId]);

  if (loading) return <div className="px-4 py-4 text-center text-sm text-zinc-400">加载对话中…</div>;
  if (error) return <div className="px-4 py-4 text-center text-sm text-red-500">{error}</div>;
  if (turns.length === 0)
    return <div className="px-4 py-4 text-center text-sm text-zinc-400">该会话没有可展示的轮次</div>;

  return (
    <div className="p-4">
      <div className="mb-2 text-xs font-medium text-zinc-500">
        对话预览（第 {turns[0]?.turnIndex} ~ {turns[turns.length - 1]?.turnIndex} 轮）
      </div>
      <div className="max-h-96 space-y-3 overflow-y-auto rounded-xl bg-white p-4">
        {turns.map((t) => {
          const isAI = t.role === 'assistant';
          return (
            <div key={t.turnIndex} className={`flex ${isAI ? 'justify-start' : 'justify-end'}`}>
              <div
                className={`max-w-[80%] rounded-xl px-3.5 py-2 text-sm ${
                  isAI ? 'bg-zinc-100 text-zinc-800' : 'bg-indigo-600 text-white'
                }`}
              >
              <div className={`mb-0.5 text-xs ${isAI ? 'text-zinc-400' : 'text-indigo-200'}`}>
                {isAI ? 'AI' : '用户'} · 第 {t.turnIndex} 轮
                {t.flags?.includes('wait') && t.waitMs ? ` · 停顿${t.waitMs}ms` : ''}
              </div>
              <div className="whitespace-pre-wrap break-words">
                {t.text.split(/((?:\.\.\.)?\(被打断\)|\(用户沉默\))/g).map((p, i) =>
                  p.includes('被打断') ? (
                    <span key={i} className="inline-flex items-center gap-0.5 rounded bg-red-100 px-1 font-medium text-red-600">
                      <IconBolt className="inline-block h-3 w-3" />
                      被打断
                    </span>
                  ) : p === '(用户沉默)' ? (
                    <span key={i} className="inline-flex items-center gap-0.5 rounded bg-zinc-200 px-1 font-medium text-zinc-500">
                      <IconMoon className="inline-block h-3 w-3" />
                      用户沉默
                    </span>
                  ) : (
                    <span key={i}>{p}</span>
                  )
                )}
              </div>
            </div>
          </div>
        );
      })}
      </div>
    </div>
  );
}

// 会话行内的音频附件单元格：CSV 自带录音链接（代理在线播放/复制）+ 自上传音频（Storage）管理
function AudioCell({ session, onDone }: { session: SessionInfo; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // 复制原始录音链接（CSV「录音文件地址」列）
  const copyRecordUrl = async () => {
    if (!session.recordUrl) return;
    try {
      await navigator.clipboard.writeText(session.recordUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // 剪贴板不可用时降级：提示用户手动复制
      window.prompt('复制录音链接：', session.recordUrl);
    }
  };

  const doUpload = async (file: File) => {
    setBusy(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch(`/api/sessions/${session.id}/audio`, { method: 'POST', body: form });
      const data = await res.json();
      if (!data.success) alert(data.error ?? '上传失败');
      onDone();
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const doDelete = async () => {
    if (!confirm('确定删除该会话的音频附件？')) return;
    setBusy(true);
    try {
      await fetch(`/api/sessions/${session.id}/audio`, { method: 'DELETE' });
      onDone();
    } finally {
      setBusy(false);
    }
  };

  const recordPlayer = session.recordUrl ? (
    <div className="flex items-center gap-1.5 text-xs">
      <span className="inline-flex shrink-0 items-center gap-1 text-sky-600" title="CSV 自带录音，经服务端代理在线播放（原地址为内网 OSS）">
        <IconPhone className="h-3.5 w-3.5" />
      </span>
      <MiniPlayer src={`/api/sessions/${session.id}/record-audio`} />
      <button
        onClick={copyRecordUrl}
        className="shrink-0 text-indigo-600 hover:underline"
        title={session.recordUrl}
      >
        {copied ? (
          <span className="inline-flex items-center gap-0.5">
            <IconCheck className="h-3 w-3" strokeWidth={3} />
            已复制
          </span>
        ) : (
          '复制链接'
        )}
      </button>
      <a
        href={session.recordUrl}
        target="_blank"
        rel="noreferrer"
        className="shrink-0 text-zinc-400 hover:text-indigo-600"
        title="打开原始链接（内网地址，可能无法直接访问）"
      >
        ↗
      </a>
    </div>
  ) : null;

  if (session.audioUrl) {
    return (
      <div className="flex flex-col gap-1.5 text-xs">
        {recordPlayer}
        <div className="flex items-center gap-1.5">
          <span className="inline-flex shrink-0 items-center gap-1 text-emerald-600" title={session.audioName ?? ''}>
            <IconHeadphone className="h-3.5 w-3.5" />
            已附
          </span>
          <MiniPlayer src={session.audioUrl} />
          <button
            onClick={() => inputRef.current?.click()}
            disabled={busy}
            className="shrink-0 text-indigo-600 hover:underline disabled:opacity-50"
          >
            替换
          </button>
          <button onClick={doDelete} disabled={busy} className="shrink-0 text-zinc-400 hover:text-red-500 disabled:opacity-50">
            删
          </button>
          <input
            ref={inputRef}
            type="file"
            accept=".mp3,.wav,.m4a,.aac,.ogg,.opus,.flac,.webm,audio/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) doUpload(f);
            }}
          />
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1.5 text-xs">
      {recordPlayer}
      <div className="flex items-center gap-1.5">
        <button
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          className="shrink-0 text-zinc-400 hover:text-indigo-600 disabled:opacity-50"
        >
          {busy ? '上传中…' : '+ 上传音频'}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept=".mp3,.wav,.m4a,.aac,.ogg,.opus,.flac,.webm,audio/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) doUpload(f);
          }}
        />
      </div>
    </div>
  );
}

function fmtClock(sec: number): string {
  if (!Number.isFinite(sec)) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** 表格内嵌迷你播放器：播放/暂停 + 进度条 + 时间；加载中/失败有明确状态提示（首次失败自动重试一次） */
function MiniPlayer({ src }: { src: string }) {
  const ref = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [cur, setCur] = useState(0);
  const [duration, setDuration] = useState(0);
  const [failed, setFailed] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const retriedRef = useRef(false);

  const toggle = () => {
    const el = ref.current;
    if (!el) return;
    if (el.paused) {
      setLoading(true);
      void el.play().catch(() => {
        setLoading(false);
        setFailed(true);
      });
    } else {
      el.pause();
    }
  };

  const seek = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    el.currentTime = ratio * duration;
    setCur(el.currentTime);
  };

  if (failed) {
    return (
      <span
        className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-red-400 hover:text-red-500"
        title="录音加载失败，点击重试"
        onClick={() => {
          retriedRef.current = false;
          setFailed(false);
          setReloadNonce((n) => n + 1);
        }}
      >
        播放失败，点重试
      </span>
    );
  }

  return (
    <span className="inline-flex shrink-0 items-center gap-1.5">
      <audio
        key={reloadNonce}
        ref={ref}
        src={src}
        preload="none"
        className="hidden"
        onPlay={() => {
          setPlaying(true);
          setLoading(false);
        }}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setCur(0);
        }}
        onTimeUpdate={() => ref.current && setCur(ref.current.currentTime)}
        onLoadedMetadata={() => {
          setLoading(false);
          if (ref.current && Number.isFinite(ref.current.duration)) setDuration(ref.current.duration);
        }}
        onCanPlay={() => setLoading(false)}
        onError={() => {
          setLoading(false);
          // 首次失败自动重建一次（应对代理瞬时中断），再失败才提示
          if (!retriedRef.current) {
            retriedRef.current = true;
            setReloadNonce((n) => n + 1);
          } else {
            setFailed(true);
          }
        }}
      />
      <button
        onClick={toggle}
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-white transition hover:bg-indigo-700"
        title={playing ? '暂停' : '播放'}
      >
        {playing ? (
          <svg viewBox="0 0 24 24" className={`h-3.5 w-3.5 ${loading ? 'animate-pulse' : ''}`} fill="currentColor" aria-hidden>
            <rect x="6" y="4" width="4" height="16" rx="1" />
            <rect x="14" y="4" width="4" height="16" rx="1" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 translate-x-px" fill="currentColor" aria-hidden>
            <path d="M8 5.5v13a1 1 0 0 0 1.54.84l10-6.5a1 1 0 0 0 0-1.68l-10-6.5A1 1 0 0 0 8 5.5z" />
          </svg>
        )}
      </button>
      <span
        className="relative h-1.5 w-16 cursor-pointer overflow-hidden rounded-full bg-zinc-200"
        onClick={seek}
        title="点击调整播放位置"
      >
        <span
          className="absolute inset-y-0 left-0 rounded-full bg-indigo-500"
          style={{ width: duration > 0 ? `${Math.min(100, (cur / duration) * 100)}%` : '0%' }}
        />
      </span>
      <span className="w-14 shrink-0 font-mono text-[10px] text-zinc-400">
        {duration > 0 ? `${fmtClock(cur)}/${fmtClock(duration)}` : loading ? '加载中…' : fmtClock(cur)}
      </span>
    </span>
  );
}

// 保持 TaskBrief 类型导出以备任务页复用
export type { TaskBrief };
