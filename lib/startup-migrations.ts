import pg from 'pg';
import { createHash } from 'node:crypto';
import { validateUserPromptMigration } from './user-prompt-migration';

// Frozen historical validators are used by packaging only. Never replay these files on startup.
interface StartupMigration {
  file: string;
  validate(sql: string): string;
}

export function validateKnowledgeMaintenanceRepair(sql: string): string {
  const normalized = sql.trim().replace(/\r\n/g, '\n');
  if (createHash('sha256').update(normalized + '\n').digest('hex') !== 'c4971a29b5a534ac7dd3cba7c5e80daf402c9210b1e3846cbc1dac50f1ed1275') {
    throw new Error('Invalid knowledge maintenance repair');
  }
  return normalized;
}

export function validateAnnotationRequestsMigration(sql: string): string {
  const normalized = sql.trim().replace(/\r\n/g, '\n');
  const digest = createHash('sha256').update(normalized + '\n').digest('hex');
  if (digest !== '84ecb18952251c5da4e3fb961761847a5ab2ad36c865a4184d9acc4166e3ff2f') {
    throw new Error('Invalid annotation requests reconciliation migration');
  }
  return normalized;
}

// Allowed top-level statement shapes for the prompt configuration migration
// (prompt heads/versions + append-only rule history). Additive and idempotent only.
const PROMPT_STATEMENT_SHAPES: RegExp[] = [
  /^CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+vbe44tzkgsjg_(?:rule_versions|prompt_heads|prompt_versions)\s*\(/i,
  /^CREATE\s+OR\s+REPLACE\s+FUNCTION\s+vbe44tzkgsjg_(?:prompt_history_immutable|rule_audit)\(\)\s+RETURNS\s+trigger\s+LANGUAGE\s+plpgsql\s+AS\s+\$\$/i,
  /^DROP\s+TRIGGER\s+IF\s+EXISTS\s+vbe44tzkgsjg_\w+\s+ON\s+vbe44tzkgsjg_(?:prompt_versions|rule_versions|custom_tags)$/i,
  /^CREATE\s+TRIGGER\s+vbe44tzkgsjg_\w+\s+(?:BEFORE\s+UPDATE\s+OR\s+DELETE|AFTER\s+INSERT\s+OR\s+UPDATE\s+OR\s+DELETE)\s+ON\s+vbe44tzkgsjg_(?:prompt_versions|rule_versions|custom_tags)\s+FOR\s+EACH\s+ROW\s+EXECUTE\s+FUNCTION\s+vbe44tzkgsjg_\w+\(\)$/i,
  /^ALTER\s+TABLE\s+vbe44tzkgsjg_(?:prompt_heads|prompt_versions|rule_versions)\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY$/i,
  /^REVOKE\s+ALL\s+ON\s+vbe44tzkgsjg_\w+(?:,\s*vbe44tzkgsjg_\w+)?\s+FROM\s+anon,\s*authenticated$/i,
];

export function validatePromptConfigurationMigration(sql: string): string {
  const cleaned = sql.replace(/--[^\r\n]*/g, '');
  const statements = splitTopLevelStatements(cleaned);
  if (statements.length === 0) {
    throw new Error('Invalid prompt configuration migration');
  }
  for (const statement of statements) {
    if (!PROMPT_STATEMENT_SHAPES.some((re) => re.test(statement))) {
      throw new Error('Invalid prompt configuration migration');
    }
  }
  return sql.trim().replace(/\r\n/g, '\n');
}

export const STARTUP_MIGRATIONS: StartupMigration[] = [
  { file: '20261211000000_ai_statistics_batches.sql', validate: validateAiStatisticsMigration },
  { file: '20261211030000_add_sessions_user_prompt.sql', validate: validateUserPromptMigration },
  { file: '20261211200000_knowledge_entries.sql', validate: validateKnowledgeEntriesMigration },
  { file: '20261214190000_knowledge_examples.sql', validate: validateKnowledgeExamplesMigration },
  { file: '20261214200000_knowledge_history.sql', validate: validateKnowledgeHistoryMigration },
  { file: '20261216000000_repair_knowledge_maintenance.sql', validate: validateKnowledgeMaintenanceRepair },
  { file: '20261217000000_reconcile_annotation_requests.sql', validate: validateAnnotationRequestsMigration },
  { file: '20261218000000_prompt_configuration.sql', validate: validatePromptConfigurationMigration },
];

function validateKnowledgeHistoryMigration(sql: string): string {
  const normalized = sql.trim().replace(/\r\n/g, '\n');
  const digest = createHash('sha256').update(normalized + '\n').digest('hex');
  if (digest !== '9a1cace2fddeafec1bc114f54cd78e4f63638b64c0a90c64d462ad4a9af657c4') {
    throw new Error('Invalid knowledge history migration');
  }
  return normalized;
}

function validateKnowledgeExamplesMigration(sql: string): string {
  const normalized = sql.trim().replace(/\r\n/g, '\n');
  const digest = createHash('sha256').update(normalized + '\n').digest('hex');
  if (digest !== '9c2d10f7c9dedcfdf7332f3268bfa4bd32af64bc55e51aa435d9ddafdcf225f0') {
    throw new Error('Invalid knowledge examples migration');
  }
  return normalized;
}

// Split top-level statements on ';', ignoring separators inside $$ dollar-quoted
// plpgsql bodies so function-internal UPDATE/DELETE are not inspected as DDL.
function splitTopLevelStatements(sql: string): string[] {
  const parts: string[] = [];
  let buf = '';
  let i = 0;
  let inDollar = false;
  while (i < sql.length) {
    if (sql.startsWith('$$', i)) {
      inDollar = !inDollar;
      buf += '$$';
      i += 2;
      continue;
    }
    if (sql[i] === ';' && !inDollar) {
      const statement = buf.trim();
      if (statement) parts.push(statement);
      buf = '';
      i += 1;
      continue;
    }
    buf += sql[i];
    i += 1;
  }
  const tail = buf.trim();
  if (tail) parts.push(tail);
  return parts;
}

// Allowed top-level statement shapes for the AI statistics migration. Everything is
// idempotent (IF NOT EXISTS / OR REPLACE / DROP TRIGGER IF EXISTS); destructive or
// non-additive DDL fails validation and the file is skipped with a warning.
const AI_STATEMENT_SHAPES: RegExp[] = [
  /^CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+vbe44tzkgsjg_ai_\w+\s*\(/i,
  /^ALTER\s+TABLE\s+vbe44tzkgsjg_(?:ai_labels|labels)\s+ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+(?:snapshot_id|ai_source_snapshot_id)\s+bigint\s+REFERENCES\s+vbe44tzkgsjg_ai_suggestion_snapshots\(id\)$/i,
  /^CREATE\s+OR\s+REPLACE\s+VIEW\s+vbe44tzkgsjg_ai_labels_unbatched\s+AS\s+SELECT\s+\*\s+FROM\s+vbe44tzkgsjg_ai_labels\s+WHERE\s+snapshot_id\s+IS\s+NULL$/i,
  /^CREATE\s+INDEX\s+IF\s+NOT\s+EXISTS\s+vbe44tzkgsjg_ai_\w+idx\s+ON\s+vbe44tzkgsjg_ai_\w+\(/i,
  /^CREATE\s+OR\s+REPLACE\s+FUNCTION\s+vbe44tzkgsjg_ai_\w+\(\)\s+RETURNS\s+trigger\s+LANGUAGE\s+plpgsql\s+AS\s+\$\$/i,
  /^DROP\s+TRIGGER\s+IF\s+EXISTS\s+vbe44tzkgsjg_ai_\w+\s+ON\s+vbe44tzkgsjg_(?:ai_labels|labels)$/i,
  /^CREATE\s+TRIGGER\s+vbe44tzkgsjg_ai_\w+\s+AFTER\s+/i,
];

export function validateAiStatisticsMigration(sql: string): string {
  const cleaned = sql.replace(/--[^\r\n]*/g, '');
  const statements = splitTopLevelStatements(cleaned);
  if (statements.length === 0) {
    throw new Error('Invalid AI statistics migration');
  }
  for (const statement of statements) {
    if (!AI_STATEMENT_SHAPES.some((re) => re.test(statement))) {
      throw new Error('Invalid AI statistics migration');
    }
  }
  return sql.trim();
}

// Allowed top-level statement shapes for the knowledge entries migration
// (knowledge Q&A table for AI pre-labeling reference). Additive and idempotent only.
const KNOWLEDGE_STATEMENT_SHAPES: RegExp[] = [
  /^CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+vbe44tzkgsjg_knowledge_entries\s*\(/i,
  /^ALTER\s+TABLE\s+vbe44tzkgsjg_knowledge_entries\s+ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+tags\s+text\[\]\s+NOT\s+NULL\s+DEFAULT\s+'\{\}'$/i,
  /^CREATE\s+INDEX\s+IF\s+NOT\s+EXISTS\s+vbe44tzkgsjg_knowledge_\w+\s+ON\s+vbe44tzkgsjg_knowledge_entries\(/i,
];

export function validateKnowledgeEntriesMigration(sql: string): string {
  const cleaned = sql.replace(/--[^\r\n]*/g, '');
  const statements = splitTopLevelStatements(cleaned);
  if (statements.length === 0) {
    throw new Error('Invalid knowledge entries migration');
  }
  for (const statement of statements) {
    if (!KNOWLEDGE_STATEMENT_SHAPES.some((re) => re.test(statement))) {
      throw new Error('Invalid knowledge entries migration');
    }
  }
  return sql.trim();
}

export async function checkDevelopmentSchema(): Promise<void> {
  const url = process.env.USER_POSTGRESQL_URL;
  if (!url || process.env.NODE_ENV !== 'development') return;
  const { assertProductionSchema } = await import('./production-schema');
  const { verifyHistory } = await import('./migration-state');
  const client = new pg.Client({connectionString:url,connectionTimeoutMillis:5000,statement_timeout:15000,
    ssl:{rejectUnauthorized:false}});
  try {
    await client.connect();
    await assertProductionSchema(client);
    await verifyHistory(client);
  } catch (error) {
    const reason = error instanceof Error && error.message.startsWith('Database incompatible:') ? error.message : 'Database unavailable';
    throw new Error(reason + ' Run pnpm db:check; use db:init only on an empty project.');
  } finally { await client.end().catch(()=>{}); }
}
