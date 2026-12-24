import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STARTUP_MIGRATIONS, validateKnowledgeMaintenanceRepair } from '../lib/startup-migrations';
const file='20261216000000_repair_knowledge_maintenance.sql';
test('repair is immutable, additive and startup-whitelisted',()=>{
 const sql=readFileSync(`supabase/migrations/${file}`,'utf8');
 assert.ok(validateKnowledgeMaintenanceRepair(sql));
 assert.throws(()=>validateKnowledgeMaintenanceRepair(sql+'\nDROP TABLE test;'));
 assert.ok(STARTUP_MIGRATIONS.some(m=>m.file===file));
 assert.doesNotMatch(sql,/\b(?:DROP|TRUNCATE)\s+(?:TABLE|COLUMN)|^\s*(?:UPDATE|DELETE FROM)\s+vbe44tzkgsjg_/mi);
});
test('packaging validates legacy migrations and covers all post-baseline versions',()=>{
 const script=readFileSync('scripts/package-user-prompt-migration.ts','utf8');
 assert.match(script,/for \(const migration of STARTUP_MIGRATIONS\)/);
 assert.match(script,/migration\.validate\(sql\)/);
 assert.match(script,/legacy.add\(migration.file\)/);
 assert.match(script,/f.file >= versions\[0\].file/);
});
