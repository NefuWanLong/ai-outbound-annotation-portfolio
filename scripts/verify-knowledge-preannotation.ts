import {config} from 'dotenv';
import {readFileSync} from 'node:fs';
import {Client} from 'pg';
config({path:'/workspace/vbe44tzkgsjg/.env.local',override:true,quiet:true} as never);
async function main(){
 const c=new Client({connectionString:process.env.USER_POSTGRESQL_URL,ssl:{rejectUnauthorized:false}});await c.connect();
 try{
 const sql=readFileSync('/workspace/vbe44tzkgsjg/supabase/migrations/20261215000100_knowledge_preannotation_requests.sql','utf8');
 await c.query(sql);
 console.log(JSON.stringify({migration:'applied',table:(await c.query("SELECT to_regclass('vbe44tzkgsjg_knowledge_annotation_requests') IS NOT NULL AS exists")).rows[0]}));
 const entries=(await c.query('SELECT id,case_type,enabled,rule_names FROM vbe44tzkgsjg_knowledge_entries ORDER BY id')).rows;
 const sources=(await c.query("SELECT entry_id,snapshot->'conclusion'->>'session_id' AS session_id,snapshot->'conclusion'->>'task_item_id' AS task_item_id FROM vbe44tzkgsjg_knowledge_sources ORDER BY entry_id")).rows;
 console.log(JSON.stringify({entries,sources}));
 }finally{await c.end();}
}
main().catch(e=>{console.error(JSON.stringify({error:e.code??e.name}));process.exitCode=1;});
