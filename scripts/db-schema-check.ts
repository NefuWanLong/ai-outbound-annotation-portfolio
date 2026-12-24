#!/usr/bin/env node
// Read-only diagnostics. Never print credentials or business records.
import { config } from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from 'pg';
config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.env.local'), override: true });
const c = new Client({ connectionString: process.env.USER_POSTGRESQL_URL, connectionTimeoutMillis: 10000 });
async function main() {
 try {
  await c.connect();
  const host = new URL(process.env.USER_POSTGRESQL_URL!).hostname;
  console.log('TARGET_ENVIRONMENT', host.startsWith('cp-loyal-shade-') ? 'test' : host.startsWith('cp-ritzy-tide-') ? 'production' : 'unknown');
  await c.query('BEGIN READ ONLY');
  const tables = await c.query("SELECT relname FROM pg_class WHERE relnamespace='public'::regnamespace AND relname LIKE 'vbe44tzkgsjg_knowledge%'");
  const functions = await c.query("SELECT proname FROM pg_proc WHERE pronamespace='public'::regnamespace AND (proname LIKE 'vbe44tzkgsjg_%knowledge%' OR proname='vbe44tzkgsjg_queue_knowledge')");
  const triggers = await c.query("SELECT tgname FROM pg_trigger WHERE NOT tgisinternal AND tgname LIKE 'vbe44tzkgsjg_%knowledge%'");
  const settings = await c.query("SELECT key FROM public.vbe44tzkgsjg_settings WHERE left(key,10)='knowledge_'");
  console.log('RETIRED_OBJECTS', JSON.stringify({tables:tables.rows,functions:functions.rows,triggers:triggers.rows,settings:settings.rows}));
  if ([tables,functions,triggers,settings].some(r=>r.rows.length)) throw Error('Retired library objects remain');
  for (const table of ['sessions','turns','tasks','task_items','labels','custom_tags','ai_labels','ai_batches','ai_batch_cases','ai_suggestion_snapshots','ai_case_context','ai_batch_human_turns']) {
   await c.query(`SELECT * FROM public.vbe44tzkgsjg_${table} LIMIT 0`);
  }
  await c.query('SELECT * FROM public.vbe44tzkgsjg_ai_labels_unbatched LIMIT 0');
  const feedback = await c.query("SELECT tgname FROM pg_trigger WHERE NOT tgisinternal AND tgname IN ('vbe44tzkgsjg_ai_snapshot_feedback_trigger','vbe44tzkgsjg_ai_human_snapshot_trigger')");
  if(feedback.rows.length!==2) throw Error('AI feedback triggers missing');
  await c.query('COMMIT');
  console.log('CORE_AND_AI_BATCH_SCHEMA PASS; LIBRARY_REMOVAL PASS');
 } finally { await c.end(); }
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
