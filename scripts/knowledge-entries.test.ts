import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import {
  STARTUP_MIGRATIONS,
  validateKnowledgeEntriesMigration,
} from '../lib/startup-migrations';

const root = path.resolve(__dirname, '..');
const source = (p: string) => readFileSync(path.join(root, p), 'utf8');

test('knowledge entries migration exists and is additive-only', () => {
  const sql = source('supabase/migrations/20261211200000_knowledge_entries.sql');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_knowledge_entries/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS tags/);
  assert.match(sql, /CREATE INDEX IF NOT EXISTS/);
  assert.doesNotMatch(sql, /\b(DROP|TRUNCATE|DELETE|ALTER\s+COLUMN|CASCADE)\b/i);
});

test('shipped knowledge migration passes shape validation', () => {
  const sql = source('supabase/migrations/20261211200000_knowledge_entries.sql');
  assert.equal(validateKnowledgeEntriesMigration(sql), sql.trim());
});

test('knowledge validation rejects destructive or non-whitelisted statements', () => {
  const base = source('supabase/migrations/20261211200000_knowledge_entries.sql');
  assert.throws(() =>
    validateKnowledgeEntriesMigration(base + '\nDROP TABLE vbe44tzkgsjg_knowledge_entries;')
  );
  assert.throws(() =>
    validateKnowledgeEntriesMigration(base + "\nDELETE FROM vbe44tzkgsjg_knowledge_entries;")
  );
  assert.throws(() =>
    validateKnowledgeEntriesMigration(base + '\nCREATE TABLE vbe44tzkgsjg_other (id int);')
  );
  assert.throws(() => validateKnowledgeEntriesMigration(''));
});

test('startup whitelist includes exactly the eight additive migrations', () => {
  assert.deepEqual(
    STARTUP_MIGRATIONS.map((m) => m.file).sort(),
    [
      '20261211000000_ai_statistics_batches.sql',
      '20261211030000_add_sessions_user_prompt.sql',
      '20261211200000_knowledge_entries.sql',
      '20261214190000_knowledge_examples.sql',
      '20261214200000_knowledge_history.sql',
      '20261216000000_repair_knowledge_maintenance.sql',
      '20261217000000_reconcile_annotation_requests.sql',
      '20261218000000_prompt_configuration.sql',
    ].sort()
  );
});

test('knowledge API guards auth, validates input and keeps writes narrow', () => {
  const api = source('app/api/knowledge/route.ts');
  assert.match(api, /sessionLdapFromRequest/);
  assert.match(api, /status: 401/);
  assert.match(api, /问题和答案不能为空/);
  assert.match(api, /TABLES\.knowledgeEntries/);
  // delete only touches its own table — never business data
  const deleteBlock = api.slice(api.indexOf("action === 'delete'"));
  assert.match(deleteBlock, /UPDATE \$\{TABLES\.knowledgeEntries\} SET enabled=false/);
  assert.doesNotMatch(api, /DELETE FROM \$\{TABLES\.(sessions|labels|tasks|turns|evalset)/);
  // tag inputs are normalized and bounded
  assert.match(api, /slice\(0, 30\)/);
  assert.match(api, /slice\(0, 10\)/);
});

test('knowledge page renders management UI with page-level confirm dialog', () => {
  const page = source('app/admin/knowledge/page.tsx');
  assert.match(page, /新增知识条目/);
  assert.match(page, /ConfirmDialog/);
  assert.doesNotMatch(page, /window\.confirm/);
  assert.match(page, /action: 'set-enabled'/);
  assert.match(page, /action: 'delete'/);
  assert.match(page, /action: 'create'/);
  assert.match(page, /action: 'update'/);
});

test('nav exposes knowledge page and legacy removal tests unaffected', () => {
  const layout = source('app/admin/layout.tsx');
  assert.match(layout, /'\/console\/knowledge', label: '知识库'/);
  // entry page lives inside the admin layout tree (sidebar + container)
  assert.ok(existsSync(path.join(root, 'app/admin/knowledge/page.tsx')));
});

test('AI pre-labeling uses audited dynamic references, never first-50 positive-only injection', () => {
  const ai = source('app/api/task-items/[id]/ai-labels/route.ts');
  const retrieval = source('lib/knowledge-preannotation.ts');
  assert.match(ai, /annotationWithKnowledge/);
  assert.match(retrieval, /k.enabled=true/);
  assert.doesNotMatch(ai + retrieval, /LIMIT 50|case_type = 'positive'/);
  assert.match(retrieval, /独立动态知识参考模块/);
  // core labeling flow untouched
  for (const part of ['streamText', 'saveAiLabels', 'claimBatchCase', 'acquireGatewaySlot']) {
    assert.ok(ai.includes(part), part);
  }
});

test('full-schema contains knowledge_entries and packaging covers it', () => {
  assert.match(source('supabase/full-schema.sql'), /CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_knowledge_entries/);
  const pack = source('scripts/package-user-prompt-migration.ts');
  assert.match(pack, /legacy.add\(migration.file\)/);
  const config = source('next.config.js');
  assert.match(config, /checkPlan\(\)/);
});

test('library-removal contract still holds for legacy knowledge infra', () => {
  // new table is entries-only: no queue/snapshot/trigger revival
  const sql = source('supabase/migrations/20261211200000_knowledge_entries.sql');
  assert.doesNotMatch(sql, /vbe44tzkgsjg_knowledge_(jobs|sources|conflicts|logs|state|checkpoints|snapshots|edits|cases|control)/);
  assert.doesNotMatch(sql, /CREATE\s+(OR\s+REPLACE\s+)?FUNCTION|CREATE\s+TRIGGER/i);
});
