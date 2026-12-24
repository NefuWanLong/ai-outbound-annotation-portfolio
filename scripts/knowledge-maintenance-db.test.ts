import {test} from 'node:test';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
test('real PostgreSQL rollback: five outcomes, historical replay, human hide/edit/restore and concurrent locking',{skip: !process.env.KNOWLEDGE_MAINTENANCE_TEST_DATABASE_URL ? 'Requires an explicitly provisioned isolated fixture database; never use the business database' : false},()=>{
 const output=execFileSync(process.execPath,['--import','tsx','scripts/verify-knowledge-maintenance.ts'],{cwd:process.cwd(),encoding:'utf8',timeout:120000});
 assert.match(output,/REAL_DB_FIVE_OUTCOMES_AND_CONCURRENT_LOCK_OK/);
 assert.match(output,/REAL_DB_ROLLBACK_OK/);
});
