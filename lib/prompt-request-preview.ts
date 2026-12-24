import { assembleAnnotationPrompts } from './annotation-prompt-assembly';
export type PreviewSource={label:string;key?:string;kind:'prompt'|'rules'|'dynamic'};
export type PreviewMessage={role:'system'|'user';text:string;sources:PreviewSource[]};
export type PreviewCall={id:string;title:string;status:string;messages:PreviewMessage[]};
export type RequestPreview={modelCallsMade:0;calls:PreviewCall[];details:unknown};
type Saved={key:string;content:string;version:number};
type Rule={name:string;description:string;prompt:string};
const dynamic=(name:string)=>`【动态占位：${name}；运行时填充，未执行】`;
export function buildRequestPreview(snapshot:Saved[],rules:Rule[],render:(key:string,values?:Record<string,string>)=>string,transcript=dynamic('待标注对话'),ranking?:string[]):RequestPreview {
 const assembled=assembleAnnotationPrompts(render,rules,transcript);
 const source=(key:string):PreviewSource=>({label:`${key} · v${snapshot.find(p=>p.key===key)?.version??0}`,key,kind:'prompt'});
 const input:PreviewSource={label:'运行时业务数据（占位，不是实际结果）',kind:'dynamic'};
 const ruleSource:PreviewSource={label:`已保存启用规则（${rules.length}条）`,key:'rules',kind:'rules'};
 const msg=(role:'system'|'user',text:string,sources:PreviewSource[]):PreviewMessage=>({role,text,sources});
 const call=(id:string,title:string,key:string,user:string,status='动态请求模板'):PreviewCall=>({id,title,status,messages:[msg('system',render(key),[source(key)]),msg('user',user,[input])]});
 const referenceTemplate=rules.map(r=>render('knowledge.reference',{rule:r.name,references:dynamic('该规则经评分、阈值及预算筛选后的真实知识引用')})).join('\n\n');
 const calls:PreviewCall[]=[{id:'annotation',title:'预标注',status:'知识评分未运行；最终 system 待定',messages:[msg('system',assembled.system+'\n\n'+dynamic('以下知识模块是否注入及其内容均取决于评分结果')+'\n'+referenceTemplate,[source('annotation.base'),source('annotation.system'),source('annotation.rule'),ruleSource,source('knowledge.reference'),input]),msg('user',assembled.user,[source('annotation.user'),input])]}];
 if(ranking) ranking.forEach((text,i)=>calls.push(call(`ranking-${i+1}`,`知识评分 · 批次 ${i+1}`,'knowledge.rank.system',text,'真实候选请求，未评分')));
 else calls.push(call('ranking','知识评分','knowledge.rank.system',JSON.stringify({rule:'Each candidate must be judged ONLY against its applicableRule',context:{conversation:assembled.user},candidates:dynamic('排除当前会话后按适用规则配对并分批的知识候选；每批≤12对、≤70000字符')},null,2)));
 calls.push(call('extraction','知识提取 · 原始批次','knowledge.extract.system',`[\n  ${dynamic('有效人工标注或有据拒绝的 Source 快照，保留 id、caseType、conclusion、rules、humanFeedback、validity、taskId、targetIndex、goal、history、actualReply、userExpression')}\n]`));
 calls.push(call('merge','知识提取 · 疑似归并','knowledge.extract.system',JSON.stringify({phase:'suspected_merge',scope:dynamic('当前组的 caseType 与规则作用域'),groups:dynamic('疑似组及来源快照；确定性归并后仅疑似项调用')},null,2)));
 calls.push(call('semantic','知识提取 · 入库语义判定','knowledge.semantic.system',JSON.stringify({incoming:dynamic('待入库知识'),candidates:dynamic('本地筛出的疑似候选，id 转为数值，最多8项；无候选不调用')},null,2)));
 calls.push(call('optimization','Prompt优化 · 逐规则','review.optimize.system',JSON.stringify({rule:dynamic('当前已有规则 {id,name,prompt,description}，优化读取所有规则而非仅启用规则'),evidence:dynamic('已确认且与AI快照配对的该规则证据；无证据不调用'),contexts:dynamic('证据对应 taskItemId、sessionId、userPrompt、turns 完整上下文')},null,2)));
 return {modelCallsMade:0,calls,details:{prompts:snapshot.map(({key,version})=>({key,version})),rules,scoring:'not_run',references:'pending_scoring',note:'仅请求模板；动态占位不是模型输入或输出。提取批次为 JSON.stringify(Source[])，归并为 JSON.stringify({phase,scope,groups})，语义为 JSON.stringify({incoming,candidates})，优化为 JSON.stringify({rule,evidence,contexts})。'}};
}
export function plainPreview(call:PreviewCall){return call.messages.map(m=>m.text).join('\n\n');}
