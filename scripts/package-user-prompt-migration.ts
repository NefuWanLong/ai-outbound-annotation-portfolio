// Keep a review artifact, not an execution list. Never package historical data resets.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { STARTUP_MIGRATIONS } from '../lib/startup-migrations';
import { versions } from '../lib/migration-state';
import { checkPlan } from './migration-plan.cjs';
import type { MigrationFile } from './run-migrations';

const files: MigrationFile[] = checkPlan();
const out = path.join(process.cwd(), process.env.NEXT_BUILD_DIR || '.next', 'safe-migrations');
mkdirSync(out, {recursive:true});
const legacy = new Set(['20261215000100_knowledge_preannotation_requests.sql',
  '20261215000200_review_prompt_suggestions.sql']);
for (const migration of STARTUP_MIGRATIONS) {
  const sql = files.find(f=>f.file===migration.file)!.sql;
  migration.validate(sql);
  legacy.add(migration.file);
}
const packaged = files.filter(f=>legacy.has(f.file) || f.file >= versions[0].file);
for (const {file,sql} of packaged) writeFileSync(path.join(out,file),sql);
writeFileSync(path.join(out,'manifest.json'),JSON.stringify({
  execution:'manual-only', files:packaged.map(f=>f.file),
  checksums:packaged.map(({file,sha256})=>({file,sha256})), versions
},null,2));
console.log('Verified and packaged migration review files (no SQL executed):',packaged.length);
