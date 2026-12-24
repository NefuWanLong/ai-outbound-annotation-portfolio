import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addition,checkPlan,discover,plan } from './migration-plan.cjs';
import { appliedCount,versions,verifyHistory } from '../lib/migration-state';
import { requireProductionTarget } from '../lib/production-schema';
import contract from '../lib/production-schema-contract.json';

const ddl = 'ALTER TABLE public.vbe44tzkgsjg_sessions ADD COLUMN IF NOT EXISTS extra_info text;';
test('automatic DDL accepts only a single typed nullable addition',()=>{
  assert.deepEqual(addition(ddl),{table:'vbe44tzkgsjg_sessions',column:'extra_info',type:'text'});
  for(const sql of [ddl+' COMMIT;',ddl+' -- comment',ddl.replace('text;', 'text NOT NULL;'),
    ddl.replace('text;', 'text DEFAULT now();'),ddl.replace('public.', 'private.'),
    ddl.replace('vbe44tzkgsjg_', ''),ddl.replace('extra_info','x'.repeat(64)),
    'DROP TABLE vbe44tzkgsjg_sessions;', 'BEGIN;', 'UPDATE vbe44tzkgsjg_members SET name=null;'])
    assert.equal(addition(sql),null);
});
test('lock covers all SQL, including the lifecycle repair; edits change the fingerprint',()=>{
  const files=checkPlan();
  assert.deepEqual(plan(files),versions);
  assert.match(versions[0].file,/annotation_execution_lifecycle/);
  assert.notDeepEqual(plan([{...files[0],sha256:'changed'},...files.slice(1)]),versions);
  assert.throws(()=>plan([]),/baseline/);
});
test('two files with the same migration number fail before execution',async t=>{
  const folder=mkdtempSync(join(tmpdir(),'migration-test-'));
  t.after(async()=>{await (await import('node:fs/promises')).rm(folder,{recursive:true});});
  for(const x of ['a','b'])writeFileSync(join(folder,'20270101000000_'+x+'.sql'),ddl);
  assert.throws(()=>discover(folder),/duplicate/);
});
test('a missing, divergent or more recent ledger blocks incompatible releases',async()=>{
  const fake=(rows:Record<string,unknown>[])=>({async query(q:string){
    return {rows:q.includes('to_regclass')?[{relation:'ledger'}]:rows};
  }});
  const next={file:'20270101000000_add.sql',sha256:'x'};
  await assert.rejects(verifyHistory(fake([]),[versions[0],next]),/pending migration/);
  await assert.rejects(appliedCount(fake([{...versions[0],sha256:'changed'}]),versions),/history/);
  await assert.rejects(appliedCount(fake([{...versions[0]},next]),[versions[0]]),/history/);
});
test('production target cannot be overridden through connection parameters',()=>{
  assert.throws(()=>requireProductionTarget('postgres://'+contract.productionHost+'/db?host=localhost'),/Explicit verified/);
});
