'use client';
import { useEffect, useState } from 'react';
import { DIFF_TAGS, RULE_TAG_ORDER, RULE_TAG_LABEL, rowRules, summarizeGlobalByRule, summarizeDiffByRule, type DiffRow, type Coverage } from '@/lib/ai-review-diff';
import { reviewContextWindow } from '@/lib/review-context';
type Turn={turnIndex:number;role:string;text:string};
interface Data { rows:DiffRow[]; counts:Record<string,number>; aiSuggestions:number; handling:Record<string,number>; types:string[]; total:number; filteredTotal:number; coverage:Coverage[]; byRules:ReturnType<typeof summarizeDiffByRule>; globalByRule:ReturnType<typeof summarizeGlobalByRule>; rule:string; ruleSummary:ReturnType<typeof summarizeGlobalByRule> | null }
export default function AiReviewDiff({taskId}:{taskId:number}) {
  const [data,setData]=useState<Data|null>(null),[error,setError]=useState(''),[type,setType]=useState(''),[tag,setTag]=useState(''),[rule,setRule]=useState(''),[page,setPage]=useState(1),[retry,setRetry]=useState(0);
  const [view,setView]=useState<'rules'|'details'>('rules');
  const [contexts,setContexts]=useState<Record<string,Turn[]>>({}),[contextErrors,setContextErrors]=useState<Record<string,string>>({}),[visible,setVisible]=useState<Record<string,number>>({});
  useEffect(()=>{const c=new AbortController();setError('');setData(null);
    fetch(`/api/tasks/${taskId}/ai-review-diff?page=${page}&problemType=${encodeURIComponent(type)}&tag=${encodeURIComponent(tag)}&rule=${encodeURIComponent(rule)}`,{signal:c.signal,cache:'no-store'})
      .then(async r=>{const d=await r.json();if(!r.ok)throw Error(d.error);if(!c.signal.aborted)setData(d);})
      .catch(e=>{if(!c.signal.aborted)setError(e.message);});return ()=>c.abort();
  },[taskId,page,type,tag,rule,retry]);
  async function context(row:DiffRow) { const key=`${row.taskItemId}/${row.turnIndex}`;if(contexts[key])return;
    try {const r=await fetch(`/api/tasks/${taskId}/ai-review-diff?itemId=${row.taskItemId}&turnIndex=${row.turnIndex}`,{cache:'no-store'});const d=await r.json();if(!r.ok)throw Error(d.error);setContexts(o=>({...o,[key]:d.turns}));setContextErrors(o=>({...o,[key]:''}));}
    catch(e){setContextErrors(o=>({...o,[key]:e instanceof Error?e.message:'加载失败'}));}
  }
  return <section className="space-y-4" aria-label="人机差异分析">
    <p className="text-xs leading-5 text-zinc-500">全量原始AI快照（含拒绝、待审及历史运行）与人工标签独立取数；同任务项＋会话＋轮次＋类型拆分去重，一个人工类型只配对一次，来源链接优先，其次精确类型；仅来源链接下唯一残余类型推断分类变化，不猜测多类型残余。各分类按对齐行计数，同一行可有多个差异标签，分类数量不可相加作为总数。采纳不代表最终审查通过，拒绝仅为疑似误报，不是正确案例。</p>
    {error?<p role="alert">{error}<button onClick={()=>setRetry(n=>n+1)} className="ml-3 underline">重试</button></p>:!data?<p role="status">加载差异…</p>:<>
      <p className="text-sm">当前范围：AI原始建议 {data.ruleSummary?.aiSuggestions ?? 0} 条 · 采纳 {data.ruleSummary?.handling.accepted ?? 0} · 拒绝 {data.ruleSummary?.handling.dismissed ?? 0} · 待审建议 {data.ruleSummary?.handling.suggested ?? 0} · 保护未覆盖 {data.ruleSummary?.handling.protected ?? 0} · 拆分对齐 {data.filteredTotal} 行</p>
      {/* 明细顶部统计：随当前规则筛选变化，并区分任务全局（右侧灰字），防多规则重复计数 */}
      {data.ruleSummary ? (()=>{const rs=data.ruleSummary;return <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm">
        当前范围 <strong>{[rule,type,tag].filter(Boolean).join(' · ') || '全部规则'}</strong>：原始建议 {rs.aiSuggestions} · 人工标注总数 {rs.humanLabels} · 人工确认命中 {rs.humanConfirmed} · 拆分对齐 {rs.alignedRows} 行
        {RULE_TAG_ORDER.map(t=><span key={t}> · {RULE_TAG_LABEL[t] ?? t} {rs.tag[t] ?? 0}</span>)}
        <button onClick={()=>{setRule('');setPage(1);}} className="ml-3 underline">清除规则筛选</button>
      </div>;})() : null}
      <p className="text-xs text-zinc-400">任务全局：原始AI建议 {data.globalByRule.aiSuggestions} 条 · 人工标注总数 {data.globalByRule.humanLabels} 条 · 人工确认命中 {data.globalByRule.humanConfirmed} 条 · 拆分对齐 {data.globalByRule.alignedRows} 行 · 待审核 {data.globalByRule.tag['待审核']} 行（多规则关联在全局合计中已去重）</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{DIFF_TAGS.map(t=><button key={t} onClick={()=>{setTag(tag===t?'':t);setPage(1);}} className={`rounded-lg border p-3 text-left text-sm ${tag===t?'border-indigo-400 bg-indigo-50':'border-zinc-200'}`}>{t}<strong className="ml-2">{data.ruleSummary?.counts[t]??0}</strong></button>)}</div>
      {/* 按规则统计表：点击规则筛选下方明细；字段口径见表头提示 */}
      <nav aria-label="差异展示方式" className="flex gap-3">{(['rules','details'] as const).map(v=><button key={v} aria-pressed={view===v} className={`rounded border px-3 py-2 ${view===v?'bg-indigo-50 text-indigo-700':''}`} onClick={()=>setView(v)}>{v==='rules'?'按规则统计':'差异明细'}</button>)}</nav>
      <p className="text-xs text-zinc-500">人工标注总数按原始人工ID去重（含未确认及无类型记录）；人工确认命中仅计最终有效且本行非待审核的人工ID。待审核行不计一致或差异效果指标；差异指标按行计，可重叠。已确认优先，随后按任务项、会话、轮次和ID稳定排序。</p>
      {view==='rules' && <section className="rounded-xl border border-zinc-200" aria-label="按规则统计">
        <div className="overflow-x-auto px-2 pb-2">
          <table className="w-full min-w-[860px] text-xs">
            <thead><tr className="border-b text-left text-zinc-500">
              <th className="py-2 pr-2 font-normal">规则名</th><th className="py-2 pr-2 text-right font-normal" title="该规则涉及的唯一AI快照/独立建议条数；一条建议含多规则时分别计入各规则行，全局合计已去重">AI建议数</th>
              <th className="py-2 pr-2 text-right font-normal" title="与该规则对齐且为最终有效人工结论的唯一标注条数；待审核不计入">人工确认命中</th>
              {RULE_TAG_ORDER.map(t=><th key={t} className={`py-2 pr-2 text-right font-normal ${t==='待审核'?'text-amber-600':''}`} title={t==='待审核'?'单独统计，不进入已确认指标':undefined}>{RULE_TAG_LABEL[t] ?? t}</th>)}
              <th className="py-2 font-normal">查看明细</th>
            </tr></thead>
            <tbody>{data.byRules.map(r=><tr key={r.rule} className={`border-b border-zinc-50 ${rule===r.rule?'bg-indigo-50':''}`}>
              <td className="max-w-[180px] truncate py-2 pr-2 text-zinc-800" title={r.rule}>{r.rule}</td>
              <td className="py-2 pr-2 text-right text-zinc-700">{r.aiSuggestions}</td>
              <td className="py-2 pr-2 text-right font-medium text-emerald-600">{r.humanConfirmed}</td>
              {RULE_TAG_ORDER.map(t=><td key={t} className={`py-2 pr-2 text-right ${t==='待审核'?'text-amber-600':'text-zinc-600'}`}>{r.tag[t]??0}</td>)}
              <td className="py-2"><button onClick={()=>{setRule(r.rule);setTag('');setType('');setPage(1);setView('details');}} className="rounded border border-indigo-300 px-2 py-0.5 font-medium text-indigo-600 hover:bg-indigo-50">查看明细</button></td>
            </tr>)}</tbody>
          </table>
          <p className="px-2 pt-2 text-[11px] leading-4 text-zinc-400">口径：AI建议数=该规则涉及的唯一建议条数；人工确认命中=该规则下最终有效的人工标注（去重）；差异列按对齐行计。分类差异行（AI=A、人工=B）同时关联A、B两个规则，两行各计一次；任务全局合计按唯一建议/行去重，不重复相加。</p>
        </div>
      </section>}
      <p className="text-xs text-amber-700">运行证据：{data.coverage.length} 次，成功 {data.coverage.filter(c=>c.state==='succeeded').length} 次，失败/中断 {data.coverage.filter(c=>['failed','interrupted'].includes(c.state)).length} 次。历史批次未保存规则及轮次覆盖快照，成功或零建议不等于全规则已覆盖；无明确覆盖的人工独有问题保守归「纯人工标注」，不假称漏标。</p>
      <label className="text-sm">类型 / 规则 <select className="rounded border p-2" value={type} onChange={e=>{setType(e.target.value);setPage(1);}}><option value="">全部类型和规则</option>{data.types.map(t=><option key={t}>{t}</option>)}</select></label>
      <div hidden={view!=='details'}>
      {data.rows.map(row=>{const key=`${row.taskItemId}/${row.turnIndex}`;return <article key={row.id} className="rounded-xl border border-zinc-200 p-4 text-sm">
        <p className="font-medium">任务项 {row.taskItemId} · 会话 {row.sessionId} · 轮次 {row.turnIndex} · {row.problemType}</p>
        <div className="my-2 flex flex-wrap gap-2">{row.tags.map(t=><span className="rounded bg-amber-50 px-2 py-1 text-amber-800" key={t}>{t}</span>)}</div>
        <div className="grid gap-3 sm:grid-cols-2">{[['AI原始快照',row.ai],['人工最终判定',row.human]].map(([title,value])=>{const l=value as DiffRow['ai'];return <div key={title as string} className="rounded bg-zinc-50 p-3"><h4 className="font-semibold">{title as string}</h4>{l?<><p className={row.tags.includes('问题分类差异')?'bg-amber-100':''}>{l.problemTypes.join(' / ')}</p><p className={row.tags.includes('严重程度差异')?'bg-amber-100':''}>严重度：{l.severity}</p><p className={`whitespace-pre-wrap ${row.tags.includes('标注原因差异')?'bg-amber-100':''}`}>原因：{l.comment||'未填写'}</p><p className="mt-2 text-xs">ID {l.id} · 处理/任务状态 {l.status??'无'} · 审查 {l.reviewDecision??'未明确'} {l.valid===false?'· 非最终有效结论（草稿/未审/驳回或无效）':l.valid?'· 最终有效':''}</p>{!!l.reviews?.length&&<details><summary>审查记录（{l.reviews.length}）</summary><pre className="overflow-auto whitespace-pre-wrap text-xs">{JSON.stringify(l.reviews,null,2)}</pre></details>}</>:<p>无可配对记录（不代表正确或最终无问题）</p>}</div>;})}</div>
        <p className="my-2 text-xs text-zinc-500">{row.evidence}</p>
        <details onToggle={e=>{if(e.currentTarget.open)void context(row);}}><summary className="cursor-pointer">真实上下文（目标及前5条）</summary>{contextErrors[key]?<button onClick={()=>void context(row)}>{contextErrors[key]}，重试</button>:contexts[key]?<div>{contexts[key].length>(visible[key]??6)&&<div className="flex gap-4 py-2"><button onClick={()=>setVisible(o=>({...o,[key]:(o[key]??6)+5}))}>查看更早</button><button onClick={()=>setVisible(o=>({...o,[key]:contexts[key].length}))}>展开全部</button></div>}{reviewContextWindow(contexts[key],visible[key]).map(t=><p key={t.turnIndex} className={`whitespace-pre-wrap p-2 ${t.turnIndex===row.turnIndex?'bg-indigo-50':''}`}>{t.turnIndex} · {t.role}：{t.text}</p>)}</div>:<p>加载中…</p>}</details>
      </article>;})}
      {!data.rows.length&&<p>暂无符合筛选的差异记录</p>}
      <div className="flex justify-between text-sm"><span>共 {data.filteredTotal} 行 · 第 {page} 页</span><div className="flex gap-4"><button disabled={page===1} onClick={()=>setPage(n=>n-1)}>上一页</button><button disabled={page*30>=data.filteredTotal} onClick={()=>setPage(n=>n+1)}>下一页</button></div></div>
      </div>
    </>}
  </section>;
}
