import lock from '../supabase/migration-lock.json';
import type { SchemaReader } from './production-schema';

export interface Version {
  file: string;
  sha256: string;
  addition?: { table: string; column: string; type: string } | null;
}
export const versions: Version[] = lock;
export const ledger = 'public.vbe44tzkgsjg_schema_migrations';

export async function appliedCount(client: SchemaReader, plan: Version[]) {
  const result = await client.query('SELECT to_regclass($1) AS relation', [ledger]);
  if (!result.rows[0]?.relation) return 0;
  const { rows } = await client.query(`SELECT file,sha256 FROM ${ledger} ORDER BY file COLLATE "C"`);
  for (const [i,row] of rows.entries()) {
    if (plan[i]?.file !== row.file || plan[i]?.sha256 !== row.sha256)
      throw new Error('Database incompatible: unrecognized migration history at position ' + (i+1));
  }
  return rows.length;
}

// Running instances need only the bundled lock, not filesystem access or write privileges.
export async function verifyHistory(client: SchemaReader, plan = versions) {
  const count = await appliedCount(client, plan);
  // A pre-ledger installation may adopt the baseline via a full catalog check.
  if (plan.length > Math.max(count,1))
    throw new Error('Database incompatible: pending migration ' + plan[Math.max(count,1)].file);
  for (const {addition} of plan) {
    if (!addition) continue;
    const {table,column,type} = addition;
    const {rows} = await client.query(
      `SELECT 1 FROM information_schema.columns WHERE table_schema='public'
         AND table_name=$1 AND column_name=$2 AND udt_schema='pg_catalog'
         AND udt_name=(SELECT typname FROM pg_type WHERE oid=$3::regtype)
         AND is_nullable='YES' AND column_default IS NULL AND is_generated='NEVER'`,
      [table,column,type]);
    if (!rows.length) throw new Error('Database incompatible: '+table+'.'+column);
  }
}
