import type { Client } from 'pg';
import { readFileSync } from 'node:fs';
import { appliedCount, ledger, verifyHistory, versions, type Version } from '../lib/migration-state';
import { assertProductionSchema } from '../lib/production-schema';
import { checkPlan, plan as compile } from './migration-plan.cjs';

export interface MigrationFile { file: string; sha256: string; sql: string }
export async function migrate(client: Client, options: {
  init?: boolean; reviewed?: string[]; files?: MigrationFile[]; plan?: Version[];
} = {}) {
  const files: MigrationFile[] = options.files ?? checkPlan();
  const plan = options.plan ?? versions;
  if (JSON.stringify(compile(files)) !== JSON.stringify(plan)) throw new Error('Migration plan mismatch');
  const changes: string[] = [];
  await client.query('BEGIN');
  try {
    await client.query("SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='60s'; SET LOCAL search_path=public,pg_temp");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('vbe44tzkgsjg:migrations',0))");
    const count = await appliedCount(client,plan);
    if (options.init) {
      const {rows} = await client.query("SELECT 1 FROM pg_tables WHERE schemaname='public' AND starts_with(tablename,'vbe44tzkgsjg_') LIMIT 1");
      if (rows.length) throw new Error('Database incompatible: db:init requires an empty project; use db:migrate');
      await client.query(readFileSync('supabase/full-schema.sql','utf8'));
    }
    if (!count) {
      // No historical SQL is replayed, especially old resets and destructive rebuilds.
      await client.query(`CREATE TABLE IF NOT EXISTS ${ledger} (
        file text PRIMARY KEY, sha256 text NOT NULL, mode text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now(), applied_by text NOT NULL DEFAULT current_user
      ); REVOKE ALL ON ${ledger} FROM PUBLIC, anon, authenticated`);
    }
    const receipts = new Set(options.reviewed);
    for (const [i,version] of plan.entries()) {
      if (i < count) continue;
      const {file,sha256,addition} = version;
      let mode = 'verified-baseline';
      if (i && addition) {
        // Reconstruct only the parsed DDL. Never execute the raw file automatically.
        const {table,column,type} = addition;
        await client.query(`ALTER TABLE public."${table}" ADD COLUMN IF NOT EXISTS "${column}" ${type}`);
        mode = 'automatic';
      } else if (i && options.init) {
        // The full snapshot includes reviewed structural changes; no old business data exists.
        mode = 'fresh-snapshot';
      } else if (i) {
        if (!receipts.delete(file+':'+sha256))
          throw new Error('Manual migration required: '+file+' SHA256 '+sha256);
        // DBA already applied the reviewed SQL. This command records it, not executes it.
        mode = 'reviewed-external';
      }
      await client.query(`INSERT INTO ${ledger}(file,sha256,mode) VALUES($1,$2,$3)`,[file,sha256,mode]);
      changes.push(mode+': '+file);
    }
    if (receipts.size) throw new Error('Review receipt does not match pending migration');
    await assertProductionSchema(client);
    await verifyHistory(client,plan);
    if (changes.length) await client.query("NOTIFY pgrst, 'reload schema'");
    await client.query('COMMIT');
    return changes;
  } catch (error) {
    await client.query('ROLLBACK').catch(()=>{});
    throw error;
  }
}
