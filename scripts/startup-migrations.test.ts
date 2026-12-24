import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  STARTUP_MIGRATIONS,
  validateAiStatisticsMigration,
  validatePromptConfigurationMigration,
} from '../lib/startup-migrations';
import { validateUserPromptMigration } from '../lib/user-prompt-migration';

const root = path.resolve(__dirname, '..');
const source = (p: string) => readFileSync(path.join(root, p), 'utf8');

test('startup whitelist contains only approved additive migrations in dependency order', () => {
  assert.deepEqual(
    STARTUP_MIGRATIONS.map((m) => m.file),
    [
      '20261211000000_ai_statistics_batches.sql',
      '20261211030000_add_sessions_user_prompt.sql',
      '20261211200000_knowledge_entries.sql',
      '20261214190000_knowledge_examples.sql',
      '20261214200000_knowledge_history.sql',
      '20261216000000_repair_knowledge_maintenance.sql',
      '20261217000000_reconcile_annotation_requests.sql',
      '20261218000000_prompt_configuration.sql',
    ]
  );
});

test('annotation requests reconciliation matches schema and rejects altered SQL', () => {
  const migration = STARTUP_MIGRATIONS.find(m => m.file === '20261217000000_reconcile_annotation_requests.sql')!;
  const sql = source(`supabase/migrations/${migration.file}`).trim();
  assert.equal(migration.validate(sql), sql);
  assert.ok(source('supabase/full-schema.sql').includes('CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_knowledge_annotation_requests'));
  assert.throws(() => migration.validate(sql.replace('CREATE TABLE IF NOT EXISTS', 'CREATE TABLE')));
  assert.throws(() => migration.validate(sql + ' DROP TABLE vbe44tzkgsjg_knowledge_annotation_requests;'));
});

test('knowledge history matches schema and rejects altered SQL', () => {
  const migration = STARTUP_MIGRATIONS.find(m => m.file === '20261214200000_knowledge_history.sql')!;
  const sql = source(`supabase/migrations/${migration.file}`).trim();
  assert.equal(migration.validate(sql.replace(/\n/g, '\r\n')), sql);
  assert.ok(source('supabase/full-schema.sql').includes(sql));
  assert.throws(() => migration.validate(sql.replace("'array'", "'object'")));
  assert.throws(() => migration.validate(sql + ' SELECT 1;'));
});

test('knowledge examples SQL matches schema and rejects extra statements', () => {
  const migration = STARTUP_MIGRATIONS.find(m => m.file === '20261214190000_knowledge_examples.sql')!;
  const sql = source(`supabase/migrations/${migration.file}`).trim();
  assert.equal(migration.validate(sql), sql);
  assert.ok(source('supabase/full-schema.sql').includes(sql));
  assert.throws(() => migration.validate(sql + ' DROP TABLE vbe44tzkgsjg_knowledge_entries;'));
});

test('shipped AI statistics migration passes shape validation', () => {
  const sql = source('supabase/migrations/20261211000000_ai_statistics_batches.sql');
  assert.equal(validateAiStatisticsMigration(sql), sql.trim());
});

test('validation rejects destructive or non-whitelisted statements', () => {
  const base = source('supabase/migrations/20261211000000_ai_statistics_batches.sql');
  assert.throws(() => validateAiStatisticsMigration(base + '\nDROP TABLE vbe44tzkgsjg_labels;'));
  assert.throws(() => validateAiStatisticsMigration('DELETE FROM vbe44tzkgsjg_labels;'));
  assert.throws(() => validateAiStatisticsMigration(base.replace('CREATE TABLE IF NOT EXISTS', 'CREATE TABLE')));
  assert.throws(() => validateAiStatisticsMigration(''));
});

test('prompt configuration migration passes shape validation and rejects alterations', () => {
  const sql = source('supabase/migrations/20261218000000_prompt_configuration.sql');
  assert.equal(validatePromptConfigurationMigration(sql), sql.trim().replace(/\r\n/g, '\n'));
  assert.equal(validatePromptConfigurationMigration(sql.replace(/\n/g, '\r\n')), sql.trim().replace(/\r\n/g, '\n'));
  assert.ok(source('supabase/full-schema.sql').includes('CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_prompt_heads'));
  assert.throws(() => validatePromptConfigurationMigration(sql + '\nDROP TABLE vbe44tzkgsjg_custom_tags;'));
  assert.throws(() => validatePromptConfigurationMigration('DELETE FROM vbe44tzkgsjg_prompt_versions;'));
  assert.throws(() => validatePromptConfigurationMigration(sql.replace('CREATE TABLE IF NOT EXISTS', 'CREATE TABLE')));
  assert.throws(() => validatePromptConfigurationMigration(''));
});

test('statements inside $$ bodies are not treated as top-level DDL', () => {
  const fn = `CREATE OR REPLACE FUNCTION vbe44tzkgsjg_ai_x() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM vbe44tzkgsjg_something;
  RETURN NEW;
END;
$$;`;
  assert.equal(validateAiStatisticsMigration(fn), fn.trim());
});

test('user_prompt migration validation still enforces exact single statement', () => {
  const sql = source('supabase/migrations/20261211030000_add_sessions_user_prompt.sql');
  assert.equal(validateUserPromptMigration(sql), sql.replace(/--[^\r\n]*/g, '').trim());
});

test('labels save reads provenance via to_jsonb and guards the carry UPDATE', () => {
  const labels = source('app/api/task-items/[id]/labels/route.ts');
  assert.ok(labels.includes("to_jsonb(l)->>'ai_source_snapshot_id'"));
  assert.ok(!labels.includes('SELECT ai_source_snapshot_id'));
  assert.match(labels, /carry\?\.aiSourceSnapshotId && !isLabelContentChanged/);
  assert.match(labels, /\/\^\\d\+\$\/\.test\(r\.aiSourceSnapshotId\)/);
});

test('startup verifies actual databases without replaying historical SQL', () => {
  const inst = source('instrumentation.ts');
  assert.ok(inst.includes('checkDevelopmentSchema'));
  assert.ok(inst.includes('checkPublishDatabase(process.env.USER_POSTGRESQL_URL)'));
  assert.ok(!inst.includes('migrateStartupSchema'));
  assert.ok(!inst.includes('migrateUserPromptAtStartup'));
});
