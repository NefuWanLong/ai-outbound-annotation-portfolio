'use client';
import { useEffect, useState } from 'react';
type Row = {id:string;request_id:string;run_id:number|null;session_id:number;rule_name:string;model_id:string;state:string;stale?:boolean;failure_stage:string|null;empty_reason:string|null;module_snapshot:string;request_hash:string|null;created_at:string;references_snapshot:{score:number;reason:string;entry:{id:string;case_type:string;question:string;answer:string;error_reason:string}}[]};
export function KnowledgeRequestHistory({itemId}:{itemId:number}) {
 const [rows,setRows]=useState<Row[]>([]),[error,setError]=useState('');
 const groups=Array.from(new Set(rows.map(r=>r.request_id))).map(id=>({id,rows:rows.filter(r=>r.request_id===id)}));
 useEffect(()=>{let active=true;setRows([]);setError('');fetch(`/api/task-items/${itemId}/ai-labels`,{cache:'no-store'}).then(r=>r.json()).then(d=>{if(active){if(!d.success||d.auditAvailable===false)throw Error('引用记录加载失败');setRows(d.knowledgeRequests??[]);}}).catch(()=>{if(active)setError('引用记录加载失败');});return()=>{active=false;};},[itemId]);
 return <details className="my-3 rounded border border-indigo-100 bg-white p-3 text-xs"><summary className="cursor-pointer font-medium">最近一次模型请求的知识引用记录（含空引用及失败）</summary>
 {error?<p>{error}</p>:rows.length===0?<p className="mt-2 text-zinc-500">暂无请求记录；历史运行不会回填虚构引用。</p>:groups.map(group=><details key={group.id} className="mt-3 border-t pt-2"><summary className="cursor-pointer break-all">请求 {group.id} · {group.rows.length}规则 · 状态 {Array.from(new Set(group.rows.map(r=>r.state))).join(' / ')} · {group.rows.reduce((n,r)=>n+r.references_snapshot.length,0)}条准备引用</summary><p className="mt-2">仅按 request_id 归组；当前建议数量不证明属于本请求。completed 仅表示模型返回，不证明建议已校验落库。</p>{group.rows.map(r=><details key={r.id} className="mt-3 border-t pt-2"><summary className="cursor-pointer">{r.rule_name} · {r.state} · {new Date(r.created_at).toLocaleString()} · {r.references_snapshot.length}条</summary>
 <p className="mt-2 break-all">请求 {r.request_id} / run {r.run_id??'单通'} / session {r.session_id} / 模型 {r.model_id}</p>
 {r.stale&&<p>超过300秒无持久化进展；执行情况未知，不代表失败或未注入知识。</p>}
 <p>状态 {r.state}{r.failure_stage?`（失败阶段 ${r.failure_stage}）`:''}；sent 表示调用模型 runner，不等于网关已确认接收。</p>
 <p className="break-all">请求 SHA256：{r.request_hash??'尚未调用模型；下面仅为准备快照，不计实际引用'}</p>
 {!r.references_snapshot.length&&<p>空引用：{r.empty_reason??'准备未完成，未发送引用'}</p>}
 {r.references_snapshot.map((ref,i)=><div key={i} className="mt-2 rounded bg-zinc-50 p-2"><p>#{i+1} 知识 {ref.entry.id} · {ref.entry.case_type==='negative'?'反例（错误行为，非正确示范）':'正例'} · {ref.score}</p><p>检索原因：{ref.reason}</p><p>问：{ref.entry.question}</p><p>行为：{ref.entry.answer}</p><p>原因：{ref.entry.error_reason}</p></div>)}
 <details className="mt-2"><summary>独立知识模块准备快照（不等于网关接收凭证）</summary><pre className="whitespace-pre-wrap break-all">{r.module_snapshot||'未准备完成'}</pre></details>
 </details>)}</details>)}
 </details>;
}
