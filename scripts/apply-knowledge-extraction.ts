import { config } from 'dotenv';
import { readFileSync, existsSync } from 'node:fs';
import { Client } from 'pg';
// Read configuration only; never write credentials or environment files.
if (existsSync('.env.local')) config({ path: '.env.local', override: true });
const client = new Client({ connectionString: process.env.USER_POSTGRESQL_URL, ssl: { rejectUnauthorized: false } });
async function main() {
try {
  if (!process.env.USER_POSTGRESQL_URL) throw new Error('Missing configuration');
  await client.connect();
  await client.query(readFileSync('supabase/migrations/20261214070000_knowledge_extractions.sql', 'utf8'));
  const result = await client.query("SELECT to_regclass('vbe44tzkgsjg_knowledge_extractions') IS NOT NULL AS exists");
  console.log('Extraction migration applied and verified:', result.rows[0].exists);
} catch { console.error('Extraction migration failed (details redacted)'); process.exitCode = 1; }
finally { await client.end(); }
}
void main();
