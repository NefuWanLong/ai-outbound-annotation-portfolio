'use client';
import { useEffect, useState } from 'react';
import AiReviewDiff from './ai-review-diff';
import type { DiffRow } from '@/lib/ai-review-diff';
interface RecordData { created_at:string; model:string; result: {rule:{id:number;name:string};before:string;after:string|null;status:string;attribution:string;rationale:string;cases:(DiffRow & {context?:unknown})[]}[] }
export default function PromptReview({taskId}:{taskId:number}) {
  const [record,setRecord]=useState<RecordData|null>(null);
  const [loaded,setLoaded]=useState(false);
  const [busy,setBusy]=useState(false);
  const [evidenceOpen,setEvidenceOpen]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{
    setLoaded(false);setRecord(null);setError('');
    const controller=new AbortController();
    fetch(`/api/tasks/${taskId}/prompt-review`,{cache:'no-store',signal:controller.signal}).then(async r=>{const data=await r.json();if(!r.ok)throw new Error(data.error);setRecord(data.record);setLoaded(true);}).catch(e=>{if(!controller.signal.aborted)setError(e.message);});
    return ()=>controller.abort();
  },[taskId]);
  async function generate() {
    setBusy(true);setError('');
    try {const r=await fetch(`/api/tasks/${taskId}/prompt-review`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'generate'})});const data=await r.json();if(!r.ok)throw new Error(data.error);setRecord(data.record);} catch(e){setError(e instanceof Error?e.message:'生成失败');}finally{setBusy(false);}
  }
  return <section className="space-y-4">
    <p className="text-sm text-zinc-500">仅根据明确最终人工结论与 AI 快照逐规则分析，未知覆盖不推断漏标。生成结果仅为建议，不会应用、发布或修改规则、系统提示、知识及评测集。证据不足不强制优化。</p>
    <button disabled={busy} onClick={()=>void generate()} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white disabled:opacity-50">{busy?'分析中，请稍候…':'生成 Prompt 优化建议'}</button>
    {loaded&&!record&&!error&&<p className="text-sm text-zinc-500">尚未生成建议；这不代表证据不足。</p>}
    {error&&<p role="alert" className="text-sm text-red-600">{error}</p>}
    {record&&<><p className="text-xs text-zinc-500">历史建议 · {record.created_at} · {record.model} · 当前规则后续修改不会更新此快照</p>{record.result.map(r=><details key={r.rule.id} className="rounded-xl border p-4"><summary>{r.rule.name} · {r.status==='suggestion'?'优化建议':'证据不足 / 无需修改'}</summary><div className="mt-3 space-y-3 text-sm"><p className="whitespace-pre-wrap">归因：{r.attribution}</p><p className="whitespace-pre-wrap">理由：{r.rationale}</p><div className="grid gap-3 sm:grid-cols-2"><div><h4>原 Prompt（生成时）</h4><pre className="whitespace-pre-wrap rounded bg-zinc-50 p-3">{r.before||'空'}</pre></div><div><h4>建议 Prompt（未应用）</h4><pre className="whitespace-pre-wrap rounded bg-indigo-50 p-3">{r.after??'不提出修改'}</pre></div></div>{r.cases.map(c=><details key={c.id} className="rounded border p-2"><summary>支持案例 · 任务项 {c.taskItemId} / 会话 {c.sessionId} / 轮次 {c.turnIndex} · {c.aiType} → {c.humanType}</summary><pre className="whitespace-pre-wrap text-xs">{JSON.stringify({ai:c.ai,human:c.human,evidence:c.evidence,originalContext:c.context},null,2)}</pre></details>)}</div></details>)}</>}
    <details onToggle={e=>{if(e.target===e.currentTarget)setEvidenceOpen(e.currentTarget.open);}} className="rounded-xl border border-zinc-200 p-4">
      <summary className="cursor-pointer text-sm font-medium">分析依据（可选）：按规则统计与差异案例</summary>
      <p className="my-3 text-xs text-zinc-500">仅供追溯，无需查看或确认即可生成建议。统计口径与原始差异分析保持一致。</p>
      {evidenceOpen && <AiReviewDiff taskId={taskId} />}
    </details>
  </section>;
}
