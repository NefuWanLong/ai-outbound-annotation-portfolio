import { getClient, query } from './db';
import { PROMPTS, promptDefinition, renderPrompt, validatePrompt } from './prompt-registry';
export class PromptConflict extends Error {}
export type PromptHead={key:string;version:number;content:string;updated_by:string;updated_at:string};
export async function loadPromptSnapshot() {
 const rows=await query<PromptHead>('SELECT key,version,content,updated_by,updated_at FROM vbe44tzkgsjg_prompt_heads');
 const heads=new Map(rows.map(r=>[r.key,r]));
 return PROMPTS.map(p=>({...p,...(heads.get(p.key)??{version:0,content:p.defaultContent,updated_by:null,updated_at:null})}));
}
export async function promptRenderer() {
 const snapshot=await loadPromptSnapshot();
 return (key:string,values:Record<string,string>={})=>{
  const item=snapshot.find(p=>p.key===key);
  if(!item)throw Error('Unknown prompt key');
  return renderPrompt(promptDefinition(key),item.content,values);
 };
}
export async function configuredPrompt(key:string,values:Record<string,string>={}) {
 const snapshot=await loadPromptSnapshot();
 const item=snapshot.find(p=>p.key===key);
 if(!item)throw Error('Unknown prompt key');
 return renderPrompt(promptDefinition(key),item.content,values);
}
export async function savePrompt(args:{key:string;version:number;content?:unknown;action:'save'|'default'|'rollback';targetVersion?:number},actor:string) {
 const definition=promptDefinition(args.key);
 if(!Number.isSafeInteger(args.version)||args.version<0)throw Error('Invalid version');
 const client=await getClient();
 try {
  await client.query('BEGIN');
  // Serializes both first-insert and subsequent writes, without process-local locks.
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`prompt:${args.key}`]);
  const current=await client.query('SELECT version FROM vbe44tzkgsjg_prompt_heads WHERE key=$1 FOR UPDATE',[args.key]);
  if((current.rows[0]?.version??0)!==args.version)throw new PromptConflict('配置已更新，请重新加载');
  let content=args.action==='default'?definition.defaultContent:args.content;
  if(args.action==='rollback') {
   const old=await client.query('SELECT content FROM vbe44tzkgsjg_prompt_versions WHERE key=$1 AND version=$2',[args.key,args.targetVersion]);
   if(!old.rows.length)throw Error('历史版本不存在');
   content=old.rows[0].content;
  }
  validatePrompt(definition,content);
  const version=args.version+1;
  await client.query('INSERT INTO vbe44tzkgsjg_prompt_versions(key,version,content,action,created_by) VALUES($1,$2,$3,$4,$5)',[args.key,version,content,args.action,actor]);
  await client.query('INSERT INTO vbe44tzkgsjg_prompt_heads(key,version,content,updated_by) VALUES($1,$2,$3,$4) ON CONFLICT(key) DO UPDATE SET version=EXCLUDED.version,content=EXCLUDED.content,updated_by=EXCLUDED.updated_by,updated_at=now()',[args.key,version,content,actor]);
  await client.query('COMMIT');
  return {key:args.key,version,content};
 } catch(e) {await client.query('ROLLBACK');throw e;} finally {client.release();}
}
