import { getClient, TABLES } from './db';
import { configuredPrompt } from './prompt-configuration';
import { validateGroups, type Source, type Group } from './knowledge-extraction-core';
import { getSavedModel } from './ai-model';
import { buildChildEnv } from './agent-runtime/create-agent';
import { acquireGatewaySlot } from './gateway-rate-limit';
const prefix='vbe44tzkgsjg_knowledge_';
export type Relation={id:number;relation:'unrelated'|'duplicate'|'similar'|'conflict'};
export function validateRelations(raw:unknown,ids:number[]):Relation[]{
 if(!Array.isArray(raw)||raw.length!==ids.length)throw Error('Incomplete semantic coverage');
 const seen=new Set<number>();
 for(const r of raw){if(!r||!ids.includes(r.id)||seen.has(r.id)||!['unrelated','duplicate','similar','conflict'].includes(r.relation)||Object.keys(r).some(k=>!['id','relation'].includes(k)))throw Error('Invalid semantic response');seen.add(r.id);}
 return raw;
}
export async function semanticMatch(incoming:unknown,candidates:Record<string,unknown>[],instruction?:string):Promise<Relation[]>{
 const all:Relation[]=[];
 if(candidates.length>8)throw Error('Too many suspected duplicates; manual review required');
 // Caller supplies only locally screened suspects. One bounded gateway request.
 if(!candidates.length)return [];
 const chunk=candidates.map(c=>({...c,id:Number(c.id)})),prompt=JSON.stringify({incoming,candidates:chunk});
 if(prompt.length>70000)throw Error('Semantic safe window exceeded');
 const {createClaudeCode}=await import('ai-sdk-provider-claude-code');const {generateText}=await import('ai');
 const provider=createClaudeCode({defaultSettings:{env:await buildChildEnv(),tools:[],allowedTools:[],settingSources:[]}});
 await acquireGatewaySlot();
 const r=await generateText({maxRetries:0,model:provider(await getSavedModel()||'sonnet'),system:instruction??await configuredPrompt('knowledge.semantic.system'),prompt,abortSignal:AbortSignal.timeout(150000)});
 all.push(...validateRelations(JSON.parse(r.text.trim().replace(/^```(?:json)?\s*/,'').replace(/\s*```$/,'')),chunk.map(c=>Number(c.id))));
 return all;
}
export function chooseOutcome(matches:Relation[],rows:Record<string,unknown>[]){
 const related=matches.filter(m=>m.relation!=='unrelated');
 const protectedMatch=related.find(m=>{const r=rows.find(r=>r.id===m.id)!;return r.human_protected||!r.ai_owned||!r.enabled;});
 if(protectedMatch)return {outcome:'protected',id:protectedMatch.id};
 const conflict=related.find(m=>m.relation==='conflict');if(conflict)return {outcome:'conflict',id:conflict.id};
 if(related.length>1)return {outcome:'conflict',id:related[0].id};
 const match=related[0];return {outcome:!match?'new':match.relation==='duplicate'?'duplicate':'updated',id:match?.id};
}
// Punctuation/space/case only: do not remove negation, numbers or business words.
export const normalizeFingerprint=(v:unknown)=>String(v??'').normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}\s]/gu,'');
const ruleKey=(rules:unknown)=>JSON.stringify(Array.isArray(rules)?[...new Set(rules.map(normalizeFingerprint).filter(Boolean))].sort():[]);
function similarity(a:unknown,b:unknown){
 const x=normalizeFingerprint(a),y=normalizeFingerprint(b);
 // Short generic labels are never retrieval evidence, even when identical.
 if(Math.min(x.length,y.length)<8)return 0;
 const grams=(s:string)=>new Set(Array.from({length:s.length-1},(_,i)=>s.slice(i,i+2)));
 const l=grams(x),r=grams(y);return 2*[...l].filter(g=>r.has(g)).length/(l.size+r.size);
}
export function screenCandidates(g:Group,representative:Source,rules:string[],rows:Record<string,any>[]){
 const exact:Relation[]=[],suspects:Record<string,any>[]=[];
 const payload=[representative.userExpression||'',representative.actualReply||'',g.reason].map(normalizeFingerprint);
 for(const row of rows){
  // An explicit different rule set is never merged, including via AI.
  if((row.case_type || 'negative') !== (g.caseType || 'negative') || ruleKey(rules)!==ruleKey(row.rule_names))continue;
  const stored=[row.question,row.answer,row.error_reason].map(normalizeFingerprint);
  const summary=row.dedup_summary as Group|undefined;
  const sameSummary=!summary||['scenario','intent','essence'].every(k=>normalizeFingerprint(g[k as keyof Group])===normalizeFingerprint(summary[k as keyof Group]));
  if(sameSummary&&payload.every((v,i)=>v&&v===stored[i])){exact.push({id:Number(row.id),relation:'duplicate'});continue;}
  // Two independent long text signals required; shared short scenario/intent is insufficient.
  const context=similarity(g.scenario,summary?.scenario||row.question);
  const intent=similarity(g.intent,summary?.intent||row.question);
  const essence=similarity(g.essence,summary?.essence||row.error_reason);
  const reason=similarity(g.reason,row.error_reason);
  const question=similarity(representative.userExpression,row.question);
  if(Math.max(context,intent,question)>=0.55&&Math.max(essence,reason)>=0.55)suspects.push(row);
 }
 // Never silently drop a possible hidden/manual candidate to fit top-N.
 if(suspects.length>8)throw Error('Too many suspected duplicates; manual review required');
 return {exact,suspects};
}
export async function maintain(taskId:number,extractionId:string,matcher=semanticMatch){
 if(matcher===semanticMatch){let instruction:Promise<string>|undefined;matcher=async(incoming,candidates)=>{if(!candidates.length)return [];instruction??=configuredPrompt('knowledge.semantic.system');return semanticMatch(incoming,candidates,await instruction);};}
 const c=await getClient();
 try{
 // Never hold a transaction/table lock while waiting for the model or gateway.
 const rec=(await c.query(`SELECT * FROM ${prefix}extractions WHERE id=$1 AND task_id=$2 AND status='completed'`,[extractionId,taskId])).rows[0];
 if(!rec)throw Error('Completed extraction required');
 const snapshot=rec.snapshot as Source[], groups=validateGroups(rec.result,snapshot.map(s=>s.id),snapshot);
 for(let index=0;index<groups.length;index++){
 if((await c.query(`SELECT 1 FROM ${prefix}processing WHERE extraction_id=$1 AND item_index=$2`,[extractionId,index])).rowCount)continue;
 const g:Group=groups[index],representative=snapshot.find(s=>s.id===g.representativeId)!;
 const rows=(await c.query(`SELECT k.*, (SELECT p.detail->'summary' FROM ${prefix}processing p WHERE p.entry_id=k.id AND p.detail ? 'summary' ORDER BY p.created_at DESC,p.extraction_id,p.item_index DESC LIMIT 1) AS dedup_summary FROM ${TABLES.knowledgeEntries} k ORDER BY k.id`)).rows;
 const rules=[...new Set(g.sourceIds.flatMap(id=>((snapshot.find(s=>s.id===id)?.rules||[]) as {name:string}[]).map(r=>r.name)))];
 const screened=screenCandidates(g,representative,rules,rows);
 const relations=[...screened.exact,...(screened.suspects.length?validateRelations(await matcher(g,screened.suspects.map(({correct_answer: _ignored, ...row}) => row)),screened.suspects.map(r=>Number(r.id))):[])];
 // pg bigint IDs are strings: normalize once for deterministic identity checks.
 await c.query('BEGIN');
 await c.query("SET LOCAL lock_timeout='15s'");
 // Lock only for the short persistence phase; revalidate the entire candidate set.
 await c.query(`LOCK TABLE ${TABLES.knowledgeEntries} IN SHARE ROW EXCLUSIVE MODE`);
 await c.query(`SELECT id FROM ${prefix}extractions WHERE id=$1 FOR UPDATE`,[extractionId]);
 if((await c.query(`SELECT 1 FROM ${prefix}processing WHERE extraction_id=$1 AND item_index=$2`,[extractionId,index])).rowCount){await c.query('COMMIT');continue;}
 const current=(await c.query(`SELECT k.*, (SELECT p.detail->'summary' FROM ${prefix}processing p WHERE p.entry_id=k.id AND p.detail ? 'summary' ORDER BY p.created_at DESC,p.extraction_id,p.item_index DESC LIMIT 1) AS dedup_summary FROM ${TABLES.knowledgeEntries} k ORDER BY k.id`)).rows;
 if(JSON.stringify(current)!==JSON.stringify(rows))throw Error('Knowledge changed during matching');
 const normalized=rows.map(r=>({...r,id:Number(r.id)}));
 const decision=chooseOutcome(relations,normalized);let entryId=decision.id;
 const history=((representative.history||[]) as {role:string;text:string}[]).filter(t=>['user','ai','assistant'].includes(t.role)).map(t=>({role:t.role==='assistant'?'ai':t.role,content:t.text}));
 if(decision.outcome==='new'){
 const r=await c.query(`INSERT INTO ${TABLES.knowledgeEntries}(question,answer,case_type,rule_names,error_reason,correct_answer,history,created_by,updated_by,ai_owned,human_protected) VALUES($1,$2,$7,$3,$4,$5,$6,'ai-extraction','ai-extraction',true,false) RETURNING id`,[String(representative.userExpression||''),String(representative.actualReply||''),rules,g.reason,'',JSON.stringify(history),g.caseType || 'negative']);entryId=Number(r.rows[0].id);
 }else if(decision.outcome==='updated'){
 const old=normalized.find(r=>r.id===entryId)!;
 await c.query("SELECT set_config('app.knowledge_actor','ai',true)");
 const changed=await c.query(`UPDATE ${TABLES.knowledgeEntries} SET error_reason=$2,correct_answer=$3,rule_names=$4,updated_at=now(),updated_by='ai-extraction' WHERE id=$1 AND revision=$5 AND ai_owned AND NOT human_protected AND enabled`,[entryId,`${old.error_reason}\n${g.reason}`,old.correct_answer,[...new Set([...(old.rule_names||[]),...rules])],old.revision]);
 if(changed.rowCount!==1)throw Error('Knowledge changed during matching');
 await c.query("SELECT set_config('app.knowledge_actor','',true)");
 }
 if(entryId&&decision.outcome!=='conflict')for(const id of g.sourceIds){const source=snapshot.find(s=>s.id===id)!;await c.query(`INSERT INTO ${prefix}sources(entry_id,extraction_id,label_id,task_id,snapshot) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,[entryId,extractionId,id,taskId,JSON.stringify(source)]);}
 await c.query(`INSERT INTO ${prefix}processing(extraction_id,item_index,outcome,entry_id,detail) VALUES($1,$2,$3,$4,$5)`,[extractionId,index,decision.outcome,entryId||null,JSON.stringify({title:g.title,sourceIds:g.sourceIds,relations,...(decision.outcome==='new'?{summary:{scenario:g.scenario,intent:g.intent,essence:g.essence}}:{}),reason:decision.outcome==='protected'?'人工保护或隐藏优先，内容和启用状态未改':decision.outcome==='conflict'?'冲突或多个相关知识，保守跳过':'自动处理完成'})]);
 await c.query('COMMIT');
 }
 const results=(await c.query(`SELECT item_index,outcome,entry_id,detail FROM ${prefix}processing WHERE extraction_id=$1 ORDER BY item_index`,[extractionId])).rows;
 await c.query(`UPDATE ${prefix}extractions SET ingestion_status='completed',ingestion_error=NULL,ingestion_results=$2 WHERE id=$1`,[extractionId,JSON.stringify(results)]);
 return results;
 }catch(e){await c.query('ROLLBACK');
 const code=(e as {code?:string}).code;const message=e instanceof Error?e.message:'';
 const safe=/^(Invalid semantic response|Incomplete semantic coverage|Semantic safe window exceeded|Knowledge changed during matching|Completed extraction required|Too many suspected duplicates; manual review required)$/.test(message)?message:code&&/^[A-Z0-9]{5}$/.test(code)?`Database error ${code}`:'Semantic gateway failed';
 console.error('[knowledge-ingestion]',JSON.stringify({taskId,extractionId,error:safe}));
 await c.query(`UPDATE ${prefix}extractions SET ingestion_status='failed',ingestion_error=$2,ingestion_results=(SELECT COALESCE(jsonb_agg(COALESCE((SELECT jsonb_build_object('item_index',p.item_index,'outcome',p.outcome,'entry_id',p.entry_id,'detail',p.detail) FROM ${prefix}processing p WHERE p.extraction_id=$1 AND p.item_index=n),jsonb_build_object('item_index',n,'outcome','failed','entry_id',NULL,'detail',jsonb_build_object('title',result->n->>'title','reason',$2::text)))),'[]'::jsonb) FROM generate_series(0,jsonb_array_length(result)-1) n) WHERE id=$1 AND task_id=$3 AND status='completed'`,[extractionId,safe,taskId]);
 throw e;}finally{c.release();}
}
