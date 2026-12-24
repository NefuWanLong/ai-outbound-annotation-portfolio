import {config} from 'dotenv';
import {existsSync} from 'node:fs';
if(existsSync('.env.local')) config({path:'.env.local',override:true});
async function main(){
 const {callExtractionModel,collectSources,start,advance}=await import('../lib/knowledge-extraction');
 const {getSavedModel}=await import('../lib/ai-model');
 const {query,execute}=await import('../lib/db');
 const {validateGroups}=await import('../lib/knowledge-extraction-core');
 try{
  const tasks=await query<{id:number}>('SELECT id FROM vbe44tzkgsjg_tasks ORDER BY id DESC LIMIT 3');
  for(const task of tasks){const sources=await collectSources(task.id);console.log('snapshot query verified',task.id,'eligible sources',sources.length);}
  const result=await callExtractionModel([{id:1,goal:'网关探测（合成测试，不是真实会话）',rules:['测试规则'],conclusion:{severity:'低',comment:'合成问题用于测试JSON引用协议'},history:[]}],await getSavedModel()||'sonnet');
  validateGroups(result,[1]);console.log('REAL_GATEWAY_JSON_REFERENCE_OK');
  if(process.argv.includes('--real-task')){
   let record=await start(tasks[0].id,'verification');
   for(let i=0;i<20&&record.status!=='completed'&&record.status!=='failed';i++) record=(await advance(tasks[0].id,record.id,false))!;
   console.log('REAL_TASK_EXTRACTION',record.status,'sources',record.total,'groups',record.groups.length);
   if(record.status!=='completed') process.exitCode=1;
   const cached=await start(tasks[0].id,'verification');console.log('DATABASE_CACHE_SAME_ID',cached.id===record.id);
  }
 }catch{console.log('REAL_GATEWAY_OR_QUERY_FAILED (redacted)');process.exitCode=1;}
 finally{await execute('SELECT 1');await global.__evalPgPool?.end();}
}
void main();
