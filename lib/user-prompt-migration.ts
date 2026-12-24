import { readFileSync } from 'node:fs';
import path from 'node:path';
import pg from 'pg';

export function validateUserPromptMigration(sql: string): string {
  const statement = sql.replace(/--[^\r\n]*/g, '').trim();
  if (!/^ALTER\s+TABLE\s+vbe44tzkgsjg_sessions\s+ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+user_prompt\s+TEXT\s*;$/i.test(statement)) {
    throw new Error('Invalid single user_prompt migration');
  }
  return statement;
}

export async function migrateUserPromptAtStartup(): Promise<void> {
  // Builds must not connect or execute any SQL.
  if (process.env.NEXT_PHASE === 'phase-production-build') return;
  let client: pg.Client | undefined;
  try {
    const connectionString = process.env.USER_POSTGRESQL_URL;
    if (!connectionString) return;
    const sql = validateUserPromptMigration(readFileSync(path.join(process.cwd(),
      'supabase/migrations/20261211030000_add_sessions_user_prompt.sql'), 'utf8'));
    client = new pg.Client({ connectionString, connectionTimeoutMillis: 5000,
      statement_timeout: 10000, ssl: { rejectUnauthorized: false } });
    await client.connect();
    await client.query(sql);
    await client.query("NOTIFY pgrst, 'reload schema'");
  } catch {
    // Never log errors/connection strings: driver errors can contain credentials.
    console.warn('[user-prompt-migration] Single additive migration unavailable; startup continues');
  } finally {
    await client?.end().catch(() => {});
  }
}
