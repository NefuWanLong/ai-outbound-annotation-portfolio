// Explicit migration-only command; never called by the generation endpoint.
import { Client } from 'pg';
import { readFile } from 'node:fs/promises';
const client = new Client({connectionString:process.env.USER_POSTGRESQL_URL,ssl:{rejectUnauthorized:false}});
async function main() {
  if (!process.env.USER_POSTGRESQL_URL) throw new Error('Database environment missing');
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query(await readFile(new URL('../supabase/migrations/20261215000200_review_prompt_suggestions.sql',import.meta.url),'utf8'));
    await client.query('COMMIT');
    console.log('Suggestion history migration applied');
  } catch(e) { await client.query('ROLLBACK'); throw e; }
  finally { await client.end(); }
}
main().catch(()=>{console.error('Suggestion history migration failed (connection details omitted)');process.exitCode=1;});
