'use client';

import { useEffect, useRef, useState } from 'react';
import KnowledgeExtraction from './knowledge-extraction';
import PromptReview from './prompt-review';

export default function KnowledgeReview({ taskId, onClose }: { taskId: number; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState('知识提取');
  const [title, setTitle] = useState('加载任务…');
  useEffect(() => {
    dialog.current?.showModal();
    const element = dialog.current;
    return () => { element?.close(); };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setTitle('加载任务…');
    fetch(`/api/tasks/${taskId}/knowledge-review?page=1&problemType=`, { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? '加载失败');
        if (!controller.signal.aborted) setTitle(result.task.title);
      })
      .catch(() => { if (!controller.signal.aborted) setTitle(`任务 #${taskId}`); });
    return () => controller.abort();
  }, [taskId]);
  return <dialog ref={dialog} onCancel={onClose} aria-labelledby="knowledge-review-title" className="m-auto max-h-[90vh] w-[min(1000px,94vw)] rounded-2xl border border-zinc-200 bg-white p-0 shadow-xl backdrop:bg-black/40">
    <div className="flex max-h-[90vh] flex-col">
      <header className="flex items-center justify-between border-b border-zinc-100 px-6 py-4">
        <div><h2 id="knowledge-review-title" className="text-lg font-semibold text-zinc-900">AI复盘</h2><p className="mt-1 text-sm text-zinc-500">{title}</p></div>
        <button onClick={onClose} className="rounded-lg border border-zinc-200 px-3 py-1.5 text-sm">关闭</button>
      </header>
      <nav className="flex gap-3 border-b px-6 py-3" aria-label="复盘分类">{['知识提取', 'Prompt 优化'].map(name => <button key={name} aria-pressed={tab===name} className={`rounded-lg px-3 py-2 text-sm ${tab===name?'bg-indigo-50 text-indigo-700':''}`} onClick={() => setTab(name)}>{name}</button>)}</nav>
      <div className="overflow-y-auto px-6 py-4">
        {tab==='Prompt 优化' && <PromptReview taskId={taskId} />}
        <div hidden={tab!=='知识提取'}><KnowledgeExtraction taskId={taskId} /></div>
      </div>
      <footer className="border-t border-zinc-100 px-6 py-4 text-xs text-zinc-500">知识提取完成后自动入库；Prompt 优化仅提供建议，不会应用或发布。真实来源与人工结论以数据库快照为准。</footer>
    </div>
  </dialog>;
}
