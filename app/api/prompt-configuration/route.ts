import { sessionLdapFromRequest } from '@/lib/auth';
import { query, queryOne, TABLES } from '@/lib/db';
import { loadPromptSnapshot, savePrompt, PromptConflict } from '@/lib/prompt-configuration';
import { promptDefinition, renderPrompt } from '@/lib/prompt-registry';
import { assembleAnnotationPrompts } from '@/lib/annotation-prompt-assembly';
import { loadCandidates, annotationRankingPayloads } from '@/lib/knowledge-preannotation';
import { buildRequestPreview } from '@/lib/prompt-request-preview';
import { isLocalMockMode, mockPromptSnapshot, mockRules } from '@/lib/mock-data';
export const runtime='nodejs';
export async function GET(request:Request) {
 const actor=sessionLdapFromRequest(request);
 if(!actor)return Response.json({error:'请登录'},{status:401});
 if (isLocalMockMode()) {
  const key = new URL(request.url).searchParams.get('key');
  if (key) return Response.json({ history: [] });
  return Response.json({ prompts: mockPromptSnapshot, canEdit: true });
 }
 try {
  const member=await queryOne<{role:string}>(`SELECT role FROM ${TABLES.members} WHERE name=$1`,[actor]);
  const key=new URL(request.url).searchParams.get('key');
  if(key) {
   promptDefinition(key);
   return Response.json({history:await query('SELECT key,version,content,action,created_by,created_at FROM vbe44tzkgsjg_prompt_versions WHERE key=$1 ORDER BY version DESC',[key])});
  }
  return Response.json({prompts:await loadPromptSnapshot(),canEdit:member?.role==='admin'});
 } catch {return Response.json({error:'配置读取失败，请确认迁移已执行'},{status:503});}
}
export async function POST(request:Request) {
 const actor=sessionLdapFromRequest(request);
 if(!actor)return Response.json({error:'请登录'},{status:401});
 if (isLocalMockMode()) {
  try {
   const body=await request.json();
   if(body.action==='full-preview') {
    const snapshot=mockPromptSnapshot;
    const rules=mockRules.filter(r=>r.aiEnabled).map(r=>({name:r.name,description:r.description,prompt:r.prompt}));
    const render=(key:string,values:Record<string,string>={})=>renderPrompt(promptDefinition(key),snapshot.find(p=>p.key===key)?.content ?? promptDefinition(key).defaultContent,values);
    return Response.json({ preview: buildRequestPreview(snapshot,rules,render,body.transcript || undefined) });
   }
   if(body.action==='preview') {
    const def=promptDefinition(body.key);
    const fragment=renderPrompt(def,String(body.content ?? ''),body.values ?? {});
    return Response.json({ rendered: `仅 Prompt 片段预览（离线模拟，未调用模型）\n${fragment}`, example: true });
   }
   if(['save','default','rollback'].includes(body.action)) {
    const item=mockPromptSnapshot.find(p=>p.key===body.key);
    if(!item) return Response.json({error:'Prompt 不存在'},{status:404});
    const def=promptDefinition(body.key);
    const content=body.action==='default'?def.defaultContent:String(body.content ?? item.content);
    renderPrompt(def,content,{});
    item.content=content; item.version += 1; item.updated_by=actor; item.updated_at=new Date().toISOString();
    return Response.json({key:item.key,version:item.version,content:item.content});
   }
   return Response.json({error:'无效操作'},{status:400});
  } catch(e) { return Response.json({error:e instanceof Error?e.message:'离线处理失败'},{status:400}); }
 }
 const member=await queryOne<{role:string}>(`SELECT role FROM ${TABLES.members} WHERE name=$1`,[actor]);
 if(member?.role!=='admin')return Response.json({error:'仅管理员可修改配置'},{status:403});
 try {
  const body=await request.json();
  if(body.action==='full-preview'){
   const snapshot=await loadPromptSnapshot();
   const render=(key:string,values:Record<string,string>={})=>renderPrompt(promptDefinition(key),snapshot.find(p=>p.key===key)!.content,values);
   const rules=await query<{name:string;description:string;prompt:string}>(`SELECT name, description, prompt FROM ${TABLES.customTags} WHERE ai_enabled = true ORDER BY id ASC`);
   let transcript=String(body.transcript??''),exclusionText=transcript,sessionId=0;
   if(body.sessionId){
    sessionId=Number(body.sessionId);
    if(!Number.isSafeInteger(sessionId)||sessionId<1)throw Error('无效会话ID');
    const turns=await query<{turnIndex:number;role:string;text:string}>(`SELECT turn_index AS "turnIndex", role, text FROM ${TABLES.turns} WHERE session_id=$1 ORDER BY turn_index ASC`,[sessionId]);
    if(!turns.length)throw Error('会话不存在或无对话轮次');
    transcript=turns.map(t=>`${t.turnIndex}. ${t.role==='assistant'?'AI':'用户'}: ${t.text}`).join('\n');
    exclusionText=turns.map(t=>t.text).join('');
   }
   if(transcript.length>70000)throw Error('对话最多70000字符');
   const ranking=transcript.trim()?annotationRankingPayloads(await loadCandidates(sessionId,exclusionText),rules,assembleAnnotationPrompts(render,rules,transcript).user).map(b=>b.prompt):undefined;
   return Response.json({preview:buildRequestPreview(snapshot,rules,render,transcript.trim()?transcript:undefined,ranking)});
  }
  if(body.action==='preview'){
   const fragment=renderPrompt(promptDefinition(body.key),body.content,body.values??{});
   if(body.key.startsWith('annotation.')||body.key==='knowledge.reference'||body.key==='knowledge.rank.system'){
    const snapshot=await loadPromptSnapshot();
    const render=(key:string,values:Record<string,string>={})=>renderPrompt(promptDefinition(key),key===body.key?body.content:snapshot.find(p=>p.key===key)!.content,values);
    const rules=await query<{name:string;description:string;prompt:string}>(`SELECT name, description, prompt FROM ${TABLES.customTags} WHERE ai_enabled = true ORDER BY id ASC`);
    if(!rules.length)throw Error('没有启用 AI 的标注规则');
    let transcript=String(body.transcript??'');
    let exclusionText=transcript, sessionId=0;
    if(body.sessionId){
     sessionId=Number(body.sessionId);
     if(!Number.isSafeInteger(sessionId)||sessionId<1)throw Error('无效会话ID');
     const turns=await query<{turnIndex:number;role:string;text:string}>(`SELECT turn_index AS "turnIndex", role, text FROM ${TABLES.turns} WHERE session_id=$1 ORDER BY turn_index ASC`,[sessionId]);
     if(!turns.length)throw Error('会话不存在或无对话轮次');
     transcript=turns.map(t=>`${t.turnIndex}. ${t.role==='assistant'?'AI':'用户'}: ${t.text}`).join('\n');
     exclusionText=turns.map(t=>t.text).join('');
    }
    if(!transcript.trim()||transcript.length>70000)throw Error('请提供非空对话（最多70000字符）或已有会话ID');
    const assembled=assembleAnnotationPrompts(render,rules,transcript);
    const entries=await loadCandidates(sessionId,exclusionText);
    const batches=annotationRankingPayloads(entries,rules,assembled.user);
    return Response.json({rendered:JSON.stringify({
     kind:'invocation-preview',modelCallsMade:0,scoring:'not_run',references:'pending_scoring',
     provenance:{conversation:sessionId?{source:'saved_session',sessionId}:{source:'custom_simulation'},rules:'saved_ai_enabled_rules',rulesSnapshot:rules,prompts:snapshot.map(p=>({key:p.key,version:p.version,source:p.key===body.key?'unsaved_draft':'saved'})),draftKey:body.key},
     rankingCalls:batches.map(({prompt},i)=>({index:i+1,status:'not_run',system:assembled.rankingSystem,user:prompt})),
     annotationCall:{status:'blocked_pending_scoring',systemBeforeKnowledge:assembled.system,user:assembled.user,knowledgeModules:'Pending scoring; no scores or empty-reference conclusion fabricated'},
     fragment:{status:'fragment_only',text:fragment},
     callCount:{preview:0,successfulExecution:batches.length+1,formula:'B + 1; B is actual greedy batches of rule-entry pairs (<=12 pairs and <=70000 JSON characters each); no retries. Failures may stop earlier.'}
    },null,2),example:false});
   }
   return Response.json({rendered:`仅Prompt片段（非完整调用；0模型调用）\n${fragment}\n业务JSON输入未组装，未读取该流程真实来源，不能作为实际请求预览。`,example:true});
  }
  if(!['save','default','rollback'].includes(body.action))return Response.json({error:'无效操作'},{status:400});
  return Response.json(await savePrompt(body,actor));
 } catch(e) {
  return Response.json({error:e instanceof PromptConflict?'配置已更新，请重新加载':e instanceof Error&&!('code' in e)?e.message:'配置保存失败'}, {status:e instanceof PromptConflict?409:400});
 }
}
