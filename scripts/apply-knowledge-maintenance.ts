import { config } from 'dotenv';
import { readFileSync, existsSync, appendFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Client } from 'pg';
if(existsSync('.env.local')) config({path:'.env.local',override:true});
const file='20261214210000_knowledge_auto_maintenance.sql';
async function main(){
 const c=new Client({connectionString:process.env.USER_POSTGRESQL_URL,ssl:{rejectUnauthorized:false}});
 try{
 if(!process.env.USER_POSTGRESQL_URL) throw Error('Missing project database');
 await c.connect(); await c.query('BEGIN'); await c.query(readFileSync(`supabase/migrations/${file}`,'utf8')); await c.query('COMMIT');
 console.log('Maintenance migration applied');
 const schema='supabase/full-schema.sql', sql=readFileSync(`supabase/migrations/${file}`,'utf8');
 if(!readFileSync(schema,'utf8').includes('-- Knowledge ownership, immutable provenance')) appendFileSync(schema,'\n'+sql);
 writeFileSync('supabase/.schema-sync-record.json',JSON.stringify({last_migration:file,last_sync_date:new Date().toISOString(),full_schema_hash:'sha256:'+createHash('sha256').update(readFileSync(schema)).digest('hex')},null,2)+'\n');
 }catch{await c.query('ROLLBACK').catch(()=>{});console.error('Maintenance migration failed (redacted)');process.exitCode=1;}finally{await c.end();}
}void main();
