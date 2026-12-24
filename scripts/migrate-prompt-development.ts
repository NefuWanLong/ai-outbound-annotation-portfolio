// Dedicated development connection only: never falls back to the application's business database.
import {config} from 'dotenv';
import {existsSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import pg from 'pg';
async function main(){
 const env=resolve('.env.local');if(existsSync(env))config({path:env,override:true,quiet:true} as any);
 const connectionString=process.env.PROMPT_DEVELOPMENT_POSTGRESQL_URL;
 if(!connectionString||process.env.PROMPT_MIGRATION_DEVELOPMENT_ONLY!=='1'){
  console.log('NOT EXECUTED: no explicitly authorized dedicated development database. Business/production connection was not used.');return;
 }
 const client=new pg.Client({connectionString,ssl:{rejectUnauthorized:false},connectionTimeoutMillis:5000});
 try{
  await client.connect();await client.query('BEGIN');
  const sql=readFileSync(resolve('supabase/migrations/20261218000000_prompt_configuration.sql'),'utf8');
  await client.query(sql);
  const check=await client.query("SELECT to_regclass('vbe44tzkgsjg_prompt_heads') IS NOT NULL AND to_regclass('vbe44tzkgsjg_rule_versions') IS NOT NULL AS ready");
  if(!check.rows[0].ready)throw Error('Verification failed');
  await client.query('COMMIT');console.log('Dedicated development prompt migration applied and verified. No business rows edited.');
 }catch{await client.query('ROLLBACK').catch(()=>{});console.error('Development migration failed; no credentials or database error details printed.');process.exitCode=1;}
 finally{await client.end();}
}
main();
