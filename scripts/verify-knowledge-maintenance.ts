import {Client,type Pool} from 'pg';import assert from 'node:assert/strict';
import {maintain,semanticMatch} from '../lib/knowledge-maintenance';
import {POST} from '../app/api/knowledge/route';
import {createSessionToken,SESSION_COOKIE} from '../lib/auth';
// Explicit isolated fixture database only; do not load business credentials from dotenv.
const testDatabaseUrl=process.env.KNOWLEDGE_MAINTENANCE_TEST_DATABASE_URL;
async function main(){if(!testDatabaseUrl)throw new Error('Isolated fixture database required');const c=new Client({connectionString:testDatabaseUrl,ssl:{rejectUnauthorized:false}});await c.connect();
try{await c.query('BEGIN');
// Outer rollback owns all fixture and historical replay writes.
const proxy={query:async(sql:string,args?:unknown[])=>{if(['BEGIN','COMMIT','ROLLBACK'].includes(sql))return {rows:[],rowCount:0};return c.query(sql,args);},release(){}};
global.__evalPgPool={connect:async()=>proxy,query:(sql:string,args:unknown[])=>c.query(sql,args)} as unknown as Pool;
const originalTables=['labels','label_reviews','evalsets','evalset_items','custom_tags','ai_labels','settings'];
const hashes=async()=>{const out:Record<string,string>={};for(const t of originalTables)out[t]=(await c.query(`SELECT md5(COALESCE(string_agg(j::text,'' ORDER BY j::text),'')) AS hash FROM (SELECT to_jsonb(x) j FROM vbe44tzkgsjg_${t} x) q`)).rows[0].hash;return out;};const originalHashes=await hashes();
const before=(await c.query("SELECT md5(string_agg(to_jsonb(l)::text,'' ORDER BY id)) AS hash FROM vbe44tzkgsjg_labels l")).rows[0].hash;
const id=(await c.query("INSERT INTO vbe44tzkgsjg_knowledge_entries(question,answer,ai_owned,human_protected) VALUES('隔离验证问','隔离验证答',true,false) RETURNING id")).rows[0].id;
await c.query("UPDATE vbe44tzkgsjg_knowledge_entries SET answer='人工编辑' WHERE id=$1",[id]);
let row=(await c.query('SELECT * FROM vbe44tzkgsjg_knowledge_entries WHERE id=$1',[id])).rows[0];assert.equal(row.human_protected,true);
await c.query('UPDATE vbe44tzkgsjg_knowledge_entries SET enabled=false WHERE id=$1',[id]);
assert.ok((await c.query('SELECT * FROM vbe44tzkgsjg_knowledge_revisions WHERE entry_id=$1',[id])).rowCount===2);
const rec=(await c.query("SELECT id,task_id,result,snapshot FROM vbe44tzkgsjg_knowledge_extractions WHERE status='completed' ORDER BY created_at DESC LIMIT 1")).rows[0];assert.ok(rec);
// Clone historical payload: persisted real processing outcomes must not become mutable fixtures.
rec.id=(await c.query(`INSERT INTO vbe44tzkgsjg_knowledge_extractions(task_id,input_hash,version,model,snapshot,batches,result,status,created_by) SELECT task_id,gen_random_uuid()::text,version,model,snapshot,batches,result,'completed','rollback-fixture' FROM vbe44tzkgsjg_knowledge_extractions WHERE id=$1 RETURNING id`,[rec.id])).rows[0].id;
let calls=0;const matcher=async(_:unknown,rows:Record<string,unknown>[])=>{calls++;return rows.map(r=>({id:Number(r.id),relation:'unrelated' as const}));};
const first=await maintain(rec.task_id,rec.id,matcher),prior=calls;const replay=await maintain(rec.task_id,rec.id,matcher);assert.deepEqual(replay,first);assert.equal(calls,prior);
const baseline=Number((await c.query('SELECT max(id) AS id FROM vbe44tzkgsjg_knowledge_entries')).rows[0].id);
const sameBatch=(await c.query(`INSERT INTO vbe44tzkgsjg_knowledge_extractions(task_id,input_hash,version,model,snapshot,batches,result,status,created_by) SELECT task_id,gen_random_uuid()::text,version,model,snapshot,batches,result,'completed','rollback-fixture' FROM vbe44tzkgsjg_knowledge_extractions WHERE id=$1 RETURNING id`,[rec.id])).rows[0];
const deduplicated=await maintain(rec.task_id,sameBatch.id,async(_,rows)=>rows.map(r=>({id:Number(r.id),relation:Number(r.id)>baseline?'duplicate':'unrelated'})));assert.equal(deduplicated.filter(r=>r.outcome==='new').length,1);assert.equal(deduplicated.filter(r=>r.outcome==='duplicate').length,rec.result.length-1);
const target=Number(first.find(r=>r.outcome==='new')!.entry_id);
for(const relation of ['duplicate','similar','conflict'] as const){
 const clone=(await c.query(`INSERT INTO vbe44tzkgsjg_knowledge_extractions(task_id,input_hash,version,model,snapshot,batches,result,status,created_by) SELECT task_id,gen_random_uuid()::text,version,model,snapshot,batches,result,'completed','rollback-fixture' FROM vbe44tzkgsjg_knowledge_extractions WHERE id=$1 RETURNING id`,[rec.id])).rows[0];
 const output=await maintain(rec.task_id,clone.id,async(_,rows)=>rows.map(r=>({id:Number(r.id),relation:Number(r.id)===target?relation:'unrelated'})));
 assert.ok(output.every(r=>r.outcome===(relation==='similar'?'updated':relation)));
}
await c.query('UPDATE vbe44tzkgsjg_knowledge_entries SET enabled=false WHERE id=$1',[target]);
const protectedClone=(await c.query(`INSERT INTO vbe44tzkgsjg_knowledge_extractions(task_id,input_hash,version,model,snapshot,batches,result,status,created_by) SELECT task_id,gen_random_uuid()::text,version,model,snapshot,batches,result,'completed','rollback-fixture' FROM vbe44tzkgsjg_knowledge_extractions WHERE id=$1 RETURNING id`,[rec.id])).rows[0];
const protectedOutput=await maintain(rec.task_id,protectedClone.id,async(_,rows)=>rows.map(r=>({id:Number(r.id),relation:Number(r.id)===target?'duplicate':'unrelated'})));assert.ok(protectedOutput.every(r=>r.outcome==='protected'));
const revision=(await c.query('SELECT id,snapshot FROM vbe44tzkgsjg_knowledge_revisions WHERE entry_id=$1 ORDER BY id LIMIT 1',[target])).rows[0];
const admin=(await c.query("SELECT name FROM vbe44tzkgsjg_members WHERE role='admin' LIMIT 1")).rows[0].name;
const restored=await POST(new Request('http://localhost/api/knowledge',{method:'POST',headers:{cookie:`${SESSION_COOKIE}=${createSessionToken(admin)}`},body:JSON.stringify({action:'restore',id:target,revisionId:Number(revision.id)})}));assert.equal(restored.status,200);
assert.equal((await c.query('SELECT error_reason FROM vbe44tzkgsjg_knowledge_entries WHERE id=$1',[target])).rows[0].error_reason,revision.snapshot.error_reason);
assert.equal((await c.query('SELECT human_protected FROM vbe44tzkgsjg_knowledge_entries WHERE id=$1',[target])).rows[0].human_protected,true);
const c2=new Client({connectionString:testDatabaseUrl,ssl:{rejectUnauthorized:false}});await c2.connect();try{await c2.query("SET lock_timeout='100ms'");await assert.rejects(c2.query('UPDATE vbe44tzkgsjg_knowledge_entries SET enabled=true WHERE id=$1',[target]),(e:unknown)=>(e as {code:string}).code==='55P03');await assert.rejects(c2.query('LOCK TABLE vbe44tzkgsjg_knowledge_entries IN SHARE ROW EXCLUSIVE MODE'),(e:unknown)=>(e as {code:string}).code==='25P01');await c2.query('BEGIN');await assert.rejects(c2.query('LOCK TABLE vbe44tzkgsjg_knowledge_entries IN SHARE ROW EXCLUSIVE MODE'),(e:unknown)=>(e as {code:string}).code==='55P03');await c2.query('ROLLBACK');}finally{await c2.end();}
console.log('REAL_DB_FIVE_OUTCOMES_AND_CONCURRENT_LOCK_OK restore protected; human write and concurrent maintainer blocked');
const after=(await c.query("SELECT md5(string_agg(to_jsonb(l)::text,'' ORDER BY id)) AS hash FROM vbe44tzkgsjg_labels l")).rows[0].hash;assert.equal(before,after);
assert.deepEqual(await hashes(),originalHashes);console.log('ORIGINAL_TABLE_HASHES_UNCHANGED',originalTables.length);
console.log('REAL_DB_ROLLBACK_OK human edit / hide / revisions / completed historical replay / no reclassification on replay / labels unchanged; items',first.length);
if(process.argv.includes('--gateway')){const r=await semanticMatch({scenario:'用户明确拒绝后仍反复营销',intent:'停止推销',essence:'无视拒绝重复劝购',reason:'应尊重拒绝'},[{id:1,question:'客户说不需要，机器人继续多次推荐',answer:'再考虑一下优惠',error_reason:'用户已经拒绝仍持续劝购，应结束营销'}]);assert.ok(['similar','duplicate'].includes(r[0].relation));console.log('REAL_GATEWAY_PARAPHRASE_OK',r[0].relation);}
}finally{await c.query('ROLLBACK');await c.end();delete global.__evalPgPool;}}
main().catch((e)=>{console.error('Maintenance verification failed',e instanceof assert.AssertionError?e.message:(e as {code?:string}).code||'redacted');process.exitCode=1;});
