'use client';
import { useEffect, useRef, useState } from 'react';
import { plainPreview, type RequestPreview } from '@/lib/prompt-request-preview';
type Item={key:string;title:string;role:string;scope:string;source:string;variables:string[];protocol:string;content:string;version:number;updated_by:string|null};
type Revision={version:number;content:string;created_by:string;created_at:string;action:string};
type NodeDef={id:string;name:string;desc:string;type:'model'|'fragment'|'program'|'rules';prompts?:string[]};
// UI/交互重构：仅展示层调整；流程顺序、Prompt key 绑定与既有 API 行为保持不变。
const flows:{title:string;nodes:NodeDef[]}[]=[
 {title:'AI预标注',nodes:[
  {id:'rules',name:'标注规则管理',desc:'维护标注规则、判定要点与AI开关；规则是预标注的最高依据',type:'rules'},
  {id:'anno-agent',name:'基础Agent设定',desc:'定义标注专家角色与基本原则',type:'fragment',prompts:['annotation.base']},
  {id:'anno-wrap',name:'任务与规则包装',desc:'组装任务指令、规则集与对话投递模板',type:'fragment',prompts:['annotation.system','annotation.rule','annotation.user']},
  {id:'anno-rank',name:'知识候选评分',desc:'排除当前会话后，为知识候选的相关性打分',type:'model',prompts:['knowledge.rank.system']},
  {id:'anno-budget',name:'阈值与预算筛选',desc:'按评分阈值与长度预算挑选入选知识（程序自动执行）',type:'program'},
  {id:'anno-inject',name:'知识动态注入',desc:'入选知识作为只读参考注入，不覆盖规则',type:'fragment',prompts:['knowledge.reference']},
  {id:'anno-run',name:'预标注执行与保存',desc:'调用预标注模型、JSON校验、保存结果（程序自动执行）',type:'model'},
 ]},
 {title:'知识提取',nodes:[
  {id:'ke-source',name:'人工结论与来源快照',desc:'由有效人工标注与有据拒绝生成来源快照（程序自动执行）',type:'program'},
  {id:'ke-raw',name:'原始批次提取',desc:'按批次调用提取模型（并发2）',type:'model',prompts:['knowledge.extract.system']},
  {id:'ke-merge',name:'疑似项归并',desc:'指纹先做确定性归并，仅疑似项再调用模型',type:'model',prompts:['knowledge.extract.system']},
  {id:'ke-judge',name:'入库语义判定',desc:'指纹筛选后，最多8项候选一次语义判定',type:'model',prompts:['knowledge.semantic.system']},
  {id:'ke-save',name:'保护与持久化',desc:'人工保护与版本检查通过后保存（程序自动执行）',type:'program'},
 ]},
 {title:'Prompt优化',nodes:[
  {id:'ro-pair',name:'结论配对',desc:'已确认的人工结论与AI标注快照自动配对（程序自动执行）',type:'program'},
  {id:'ro-opt',name:'逐规则优化建议',desc:'基于逐规则证据生成优化建议，不会自动应用规则',type:'model',prompts:['review.optimize.system']},
  {id:'ro-check',name:'输出与引用校验',desc:'校验建议输出与证据引用（程序自动执行）',type:'program'},
  {id:'ro-save',name:'建议保存',desc:'仅保存建议；规则修改仍需人工确认（程序自动执行）',type:'program'},
 ]},
];
const typeMeta:Record<NodeDef['type'],{label:string;cls:string}>={
 fragment:{label:'Prompt片段',cls:'bg-purple-50 text-purple-600'},
 model:{label:'模型调用',cls:'bg-purple-100 text-purple-700'},
 program:{label:'纯程序',cls:'bg-zinc-100 text-zinc-500'},
 rules:{label:'规则管理',cls:'bg-amber-100 text-amber-700'},
};
const variableInfo:Record<string,string>={
 basePrompt:'基础Agent设定内容',ruleBlock:'启用规则集拼装文本',transcript:'待标注对话全文',
 number:'规则序号',name:'规则名称',description:'判定说明',prompt:'判定要点（规则表权威值）',
 rule:'规则名称',references:'入选知识引用内容',
};
export default function PromptWorkbench({rules,rulesDirty=false}:{rules?:React.ReactNode;rulesDirty?:boolean}={}){
 const [tab,setTab]=useState(0),[items,setItems]=useState<Item[]>([]),[nodeId,setNodeId]=useState(''),[promptKey,setPromptKey]=useState(''),[draft,setDraft]=useState(''),[canEdit,setCanEdit]=useState(false),[message,setMessage]=useState(''),[preview,setPreview]=useState(''),[history,setHistory]=useState<Revision[]>([]),[busy,setBusy]=useState(false),[confirm,setConfirm]=useState<null|{label:string;run:()=>void}>(null);
 const [transcript,setTranscript]=useState(''),[sessionId,setSessionId]=useState('');
 const [fullPreview,setFullPreview]=useState<RequestPreview|null>(null),[callId,setCallId]=useState('annotation');
 const [previewBusy,setPreviewBusy]=useState(false),[previewError,setPreviewError]=useState('');
 async function refreshPreview(){setPreviewBusy(true);setPreviewError('');try{const r=await fetch('/api/prompt-configuration',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'full-preview',transcript,sessionId:sessionId||undefined})});const data=await r.json();if(!r.ok)throw Error(data.error);setFullPreview(data.preview);}catch(e){setFullPreview(null);setPreviewError(e instanceof Error?e.message:'预览失败');}finally{setPreviewBusy(false);}}
 function editSource(key:string){const index=key==='rules'?0:flows.findIndex(f=>f.nodes.some(n=>n.prompts?.includes(key)));if(index<0)return;switchTo(()=>{const target=key==='rules'?flows[0].nodes[0]:flows[index].nodes.find(n=>n.prompts?.includes(key))!;setTab(index);selectNode(target);if(key!=='rules')selectPrompt(key);document.getElementById('prompt-flow-editor')?.scrollIntoView({behavior:'smooth'});});}
 const activeCall=fullPreview?.calls.find(c=>c.id===callId)??fullPreview?.calls[0];
 const nodes=flows[tab].nodes;
 const node=nodes.find(n=>n.id===nodeId);
 const item=items.find(i=>i.key===promptKey);
 const dirty=!!item&&draft!==item.content;
 async function load(){const r=await fetch('/api/prompt-configuration');const data=await r.json();if(!r.ok)throw Error(data.error);setItems(data.prompts);setCanEdit(data.canEdit);return data.prompts as Item[];}
 useEffect(()=>{load().catch(e=>setMessage(e.message));},[]);
 // 默认选中当前流程第一个「模型调用」节点，避免空白；用户已选中有效节点时不打断。
 // items 异步到达时回填未编辑过的草稿，避免加载竞态导致 dirty 误报。
 const edited=useRef(false);
 useEffect(()=>{if(nodes.some(n=>n.id===nodeId)){const k=node?.prompts?.[0]??'';if(!edited.current&&k&&draft!==items.find(i=>i.key===k)?.content)setDraft(items.find(i=>i.key===k)?.content??'');return;}const first=nodes.find(n=>n.prompts?.length);if(first){const k=first.prompts![0];setNodeId(first.id);setPromptKey(k);setDraft(items.find(i=>i.key===k)?.content??'');setPreview('');setHistory([]);}},[tab,items,nodeId,nodes,node,draft]);
 useEffect(()=>{const guard=(e:BeforeUnloadEvent)=>{if(dirty)e.preventDefault();};window.addEventListener('beforeunload',guard);return()=>window.removeEventListener('beforeunload',guard);},[dirty]);
 function switchTo(run:()=>void){if(dirty||rulesDirty)setConfirm({label:'有未保存修改，确认切换？公共Prompt草稿将放弃，规则草稿仍保留。',run});else run();}
 function selectNode(n:NodeDef){edited.current=true;const k=n.prompts?.[0]??'';setNodeId(n.id);setPromptKey(k);setDraft(k?items.find(i=>i.key===k)?.content??'':'');setPreview('');setHistory([]);}
 function selectPrompt(k:string){edited.current=true;setPromptKey(k);setDraft(items.find(i=>i.key===k)?.content??'');setPreview('');setHistory([]);}
 async function post(action:string,targetVersion?:number){if(!item)return;setBusy(true);try{const values=Object.fromEntries(item.variables.map(v=>[v,`【示例变量：${v}】`]));const r=await fetch('/api/prompt-configuration',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:item.key,version:item.version,content:draft,action,targetVersion,values,transcript,sessionId:sessionId||undefined})});const data=await r.json();if(!r.ok)throw Error(data.error);if(action==='preview')setPreview(data.rendered);else{const rows=await load();setDraft(rows.find(i=>i.key===item.key)!.content);setMessage('已创建新版本');setHistory([]);setPreview('');}}catch(e){setMessage(e instanceof Error?e.message:'操作失败');}finally{setBusy(false);}}
 async function versions(){if(!item)return;try{const r=await fetch(`/api/prompt-configuration?key=${encodeURIComponent(item.key)}`);const data=await r.json();if(!r.ok)throw Error(data.error);setHistory(data.history);}catch(e){setMessage(String(e));}}
 const roleLabel=item?.role==='user'?'用户提示词':'系统提示词';
 return <section className="mb-8 w-full rounded-xl border border-zinc-200 bg-white p-4">
 <div className="flex flex-wrap items-baseline gap-x-3"><h2 className="text-lg font-semibold">规则与Prompt配置</h2><p className="text-sm text-zinc-500">完整预览独立展示各模型请求；下方流程节点用于编辑公共Prompt与规则。仅组装，不调用模型、不写入。</p></div>
 <section aria-label="完整Prompt预览" className="mt-4 rounded-xl border border-purple-200 p-4">
 <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">完整Prompt预览</h2><button disabled={previewBusy} onClick={()=>void refreshPreview()} className="rounded bg-purple-600 px-3 py-2 text-sm text-white disabled:opacity-50">{previewBusy?'正在组装…':'读取已保存配置并预览'}</button></div>
 <p className="mt-2 text-sm text-zinc-600">无需会话即可查看全部模型请求模板。仅使用已保存配置与启用规则，不含未保存草稿；0模型调用，不生成评分或知识引用。修改保存后请重新读取。</p>
 {(dirty||rulesDirty)&&<p className="mt-2 text-sm text-amber-700">有未保存修改，完整预览不会包含这些草稿。</p>}
 <details className="mt-3 rounded border p-3"><summary className="cursor-pointer text-sm">高级：已有会话 / 自定义对话</summary><label className="mt-2 block text-sm">会话ID（优先）<input aria-label="预览会话ID" value={sessionId} onChange={e=>{setSessionId(e.target.value);setFullPreview(null);}} className="ml-2 rounded border p-1"/></label><label className="mt-2 block text-sm">自定义对话<textarea aria-label="预览自定义对话" value={transcript} onChange={e=>{setTranscript(e.target.value);setFullPreview(null);}} className="mt-1 w-full rounded border p-2"/></label><p className="text-xs text-zinc-500">仅影响标注与评分请求；读取真实候选但不评分。提取和优化仍显示动态业务数据占位。</p></details>
 {previewError&&<p role="alert" className="mt-2 text-sm text-red-700">{previewError}</p>}
 {fullPreview&&<><div role="tablist" aria-label="模型请求" className="mt-4 flex flex-wrap gap-2">{fullPreview.calls.map(c=><button key={c.id} role="tab" aria-selected={activeCall?.id===c.id} onClick={()=>setCallId(c.id)} className={`rounded px-3 py-2 text-sm ${activeCall?.id===c.id?'bg-purple-600 text-white':'bg-zinc-100 text-zinc-700'}`}>{c.title}</button>)}</div>
 {activeCall&&<article className="mt-4 min-w-0"><div className="flex flex-wrap justify-between gap-2"><p className="text-sm text-amber-700">{activeCall.status} · 非已发送请求</p><button className="text-sm text-purple-700 underline" onClick={()=>void navigator.clipboard.writeText(plainPreview(activeCall)).then(()=>setMessage('已复制纯Prompt正文（不含来源标签）')).catch(()=>setMessage('复制失败，请检查剪贴板权限'))}>复制纯文本</button></div>{activeCall.messages.map((m,i)=><section key={i} className="mt-3 rounded-lg border p-4"><h3 className="font-semibold">{m.role==='system'?'System · 系统消息':'User · 用户消息'}</h3><div className="my-2 flex flex-wrap gap-2">{m.sources.map((s,j)=><button key={j} disabled={!s.key} onClick={()=>s.key&&editSource(s.key)} className={`rounded px-2 py-1 text-xs ${s.kind==='prompt'?'bg-purple-100 text-purple-800':s.kind==='rules'?'bg-amber-100 text-amber-800':'bg-blue-50 text-blue-800'}`}>{s.label}{s.key?' · 编辑':''}</button>)}</div><div className="whitespace-pre-wrap break-words text-sm leading-7 text-zinc-800">{m.text}</div></section>)}</article>}
 <details className="mt-3 text-xs text-zinc-500"><summary className="cursor-pointer">开发者详情（配置版本与来源快照）</summary><pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap break-words">{JSON.stringify(fullPreview.details,null,2)}</pre></details></>}
 </section>
 <div id="prompt-flow-editor" role="tablist" aria-label="业务流程" className="mt-3 flex flex-wrap gap-2">{flows.map((f,i)=><button key={f.title} role="tab" aria-selected={tab===i} onClick={()=>switchTo(()=>{setTab(i);setNodeId('');setPromptKey('');setPreview('');setHistory([]);})} className={`rounded px-4 py-2 text-sm ${tab===i?'bg-purple-600 text-white':'bg-purple-50 text-purple-700 hover:bg-purple-100'}`}>{f.title}</button>)}</div>
 <div className="mt-4 grid min-w-0 items-stretch gap-4 xl:min-h-[620px] xl:grid-cols-[minmax(0,3fr)_minmax(0,7fr)]">
 <nav aria-label="流程节点" className="relative rounded-xl border border-zinc-200 bg-zinc-50 p-3">
 <span aria-hidden className={`absolute bottom-4 left-[26px] top-4 w-px bg-purple-200 ${node?'':'hidden'}`}/>
 <ol className="space-y-1">{nodes.map(n=>{const active=nodeId===n.id;const tm=typeMeta[n.type];return <li key={n.id}><button onClick={()=>switchTo(()=>selectNode(n))} className={`relative flex w-full items-start gap-2.5 rounded-lg border p-2.5 text-left transition ${active?'border-purple-300 bg-purple-50 shadow-sm':'border-transparent hover:bg-white'}`}>
 <span aria-hidden className={`relative z-10 mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ring-4 ring-zinc-50 ${active?'bg-purple-600':n.type==='model'?'bg-purple-300':'bg-zinc-300'}`}/>
 <span className="min-w-0 flex-1"><span className="flex items-center justify-between gap-2"><span className={`text-sm font-medium ${active?'text-purple-800':'text-zinc-800'}`}>{n.name}</span><span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] ${tm.cls}`}>{tm.label}</span></span><span className="mt-0.5 block text-xs leading-5 text-zinc-500">{n.desc}</span></span>
 </button></li>;})}</ol>
 </nav>
 <div className="min-w-0">
 {node?.type==='rules'?<div className="h-full rounded-xl border border-zinc-200 p-4"><div className="flex items-center gap-2"><h3 className="text-base font-semibold">标注规则管理</h3><span className={`rounded px-1.5 py-0.5 text-[10px] ${typeMeta.rules.cls}`}>规则管理</span></div><p className="mb-3 mt-1 text-sm text-zinc-500">规则是预标注与知识提取的最高依据；每条规则的独立Prompt历史与回滚在规则内部管理。</p><div>{rules??'Fixture不包含完整规则管理'}</div></div>
 :node&&(node.type==='program'||!node.prompts?.length)?<div className="h-full rounded-xl border border-zinc-200 bg-zinc-50 p-4"><div className="flex items-center gap-2"><h3 className="text-base font-semibold">{node.name}</h3><span className={`rounded px-1.5 py-0.5 text-[10px] ${typeMeta[node.type].cls}`}>{typeMeta[node.type].label}</span></div><p className="mt-2 text-sm leading-6 text-zinc-600">{node.desc}。</p><p className="mt-4 text-sm text-zinc-500">{node.type==='model'?'此处实际调用一次预标注模型；请求由基础、规则、对话及评分后的知识片段共同组装。前置评分批次数 B 加本次1次，成功共 B+1 次；预览为0次。':'此节点由程序自动执行，不单独调用模型。'}</p></div>
 :node&&item?<div className="h-full rounded-xl border border-zinc-200 p-4">
 <div className="flex flex-wrap items-center gap-2"><h3 className="text-base font-semibold">{node.name}</h3><span className={`rounded px-1.5 py-0.5 text-[10px] ${typeMeta[node.type].cls}`}>{typeMeta[node.type].label}</span><span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-500">{roleLabel}</span></div>
 <p className="mt-1 text-sm leading-6 text-zinc-600">{node.desc}。</p>
 <p className="mt-1 text-sm text-zinc-500">影响范围：{item.scope}</p>
 <p className="mt-0.5 text-xs text-zinc-500">当前版本 v{item.version} · 修改人：{item.updated_by??'系统默认'}</p>
 {node.prompts&&node.prompts.length>1&&<div role="tablist" aria-label="节点内Prompt" className="mt-3 flex flex-wrap gap-1.5">{node.prompts.map(k=>{const p=items.find(i=>i.key===k);return <button key={k} role="tab" aria-selected={promptKey===k} onClick={()=>switchTo(()=>selectPrompt(k))} className={`rounded px-2.5 py-1 text-xs ${promptKey===k?'bg-purple-600 text-white':'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'}`}>{p?.title??k}</button>;})}</div>}
 <p className="mt-3 text-sm">必要变量：{item.variables.map(v=><span key={v} className="mr-1.5 inline-block rounded bg-purple-50 px-1.5 py-0.5 font-mono text-xs text-purple-700" title={variableInfo[v]??'由程序自动填充'}>{`{{${v}}}`}</span>)}{item.variables.length===0&&<span className="text-zinc-500">无（提示词整体投递给模型）</span>}</p>
 <p className="mt-1 text-xs text-zinc-400">变量由程序在调用时自动填充，仅单次替换。</p>
 <label className="mt-3 block text-sm">{item.title}<textarea aria-label="Prompt内容" value={draft} readOnly={!canEdit} onChange={e=>{edited.current=true;setDraft(e.target.value);setPreview('');}} className="mt-1 min-h-64 w-full rounded border bg-white p-2 font-mono text-xs"/></label>
 {tab===0&&<fieldset className="mt-3 space-y-2 rounded border p-3"><legend>调用组装输入（不运行模型）</legend><label className="block text-sm">已有会话ID（只读，填写后优先于自定义文本）<input aria-label="已有会话ID" value={sessionId} onChange={e=>{setSessionId(e.target.value);setPreview('');}} className="ml-2 rounded border p-1"/></label><a href="/admin/data" target="_blank" rel="noreferrer" className="text-sm text-purple-700 underline">在会话池查询真实会话ID</a><label className="block text-sm">自定义对话（模拟输入）<textarea aria-label="自定义对话" value={transcript} onChange={e=>{setTranscript(e.target.value);setPreview('');}} className="mt-1 w-full rounded border p-2"/></label><p className="text-xs text-zinc-500">使用保存的规则，不包含未保存规则草稿。候选不是引用，评分未运行，最终知识注入请求尚未形成；不复用历史审计引用。</p><button disabled className="text-sm text-zinc-400">模型评分未运行（本页不提供执行）</button></fieldset>}
 <div className="mt-3 flex flex-wrap gap-2">{canEdit&&<><button disabled={busy} onClick={()=>setConfirm({label:`保存将影响${item.scope}，确认创建新版本？`,run:()=>void post('save')})} className="rounded bg-purple-600 px-3 py-1.5 text-sm text-white hover:bg-purple-700 disabled:opacity-50">保存修改</button><button disabled={busy} onClick={()=>setConfirm({label:'恢复默认将创建新版本，确认？',run:()=>void post('default')})} className="rounded border border-purple-300 px-3 py-1.5 text-sm text-purple-700 hover:bg-purple-50 disabled:opacity-50">恢复默认</button></>}<button disabled={busy} onClick={()=>void post('preview')} className="rounded border border-zinc-300 px-3 py-1.5 text-sm text-zinc-700 hover:bg-zinc-50 disabled:opacity-50">{tab===0?'调用组装预览':'片段示例预览'}</button><button onClick={()=>{if(history.length)setHistory([]);else void versions();}} className="rounded border border-zinc-300 px-3 py-1.5 text-sm text-zinc-700 hover:bg-zinc-50">历史版本</button></div>
 {!canEdit&&<p className="mt-2 text-sm text-zinc-500">只读；仅管理员可修改。</p>}
 <details className="mt-3 text-xs text-zinc-500"><summary className="cursor-pointer select-none">技术细节（代码路径与输出协议）</summary><p className="mt-1 break-all">代码：{item.source}</p><p className="mt-1 leading-5">{item.protocol}</p></details>
 {preview&&<pre className="mt-3 max-h-96 overflow-auto whitespace-pre-wrap break-words rounded bg-zinc-50 p-2 text-xs">组装预览（非已发送请求；0模型调用）{'\n'}{preview}</pre>}
 {history.map(h=><div className="mt-3 border-t pt-2 text-sm" key={h.version}><p>v{h.version} · {h.action} · {h.created_by} · {h.created_at}</p><details><summary>查看内容</summary><pre className="whitespace-pre-wrap break-words text-xs">{h.content}</pre></details>{canEdit&&<button onClick={()=>setConfirm({label:`回滚到v${h.version}将创建新版本，确认？`,run:()=>void post('rollback',h.version)})}>回滚为新版本</button>}</div>)}
 </div>
 :<p className="p-4 text-sm text-zinc-500">正在加载流程配置…</p>}
 </div>
 </div>
 {message&&<p role="status" className="mt-3 text-sm">{message}</p>}{confirm&&<div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"><div className="rounded bg-white p-5"><p>{confirm.label}</p><div className="mt-4 flex gap-4"><button onClick={()=>{const run=confirm.run;setConfirm(null);run();}}>确认</button><button onClick={()=>setConfirm(null)}>取消</button></div></div></div>}
 </section>;
}
