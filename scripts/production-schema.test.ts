import test from 'node:test';
import assert from 'node:assert/strict';
import { assertProductionSchema, checkPublishDatabase } from '../lib/production-schema';
import contract from '../lib/production-schema-contract.json';
const reader=(alter?:string)=>({async query(sql:string){
 if(sql.includes('information_schema')) return {rows:contract.columns.filter(c=>`${c.table_name}.${c.column_name}`!==alter)};
 if(sql.includes('pg_trigger')) return {rows:contract.triggers.filter(t=>t.tgname!==alter)};
 if(sql.includes('pg_indexes')) return {rows:contract.indexes.filter(i=>i.indexname!==alter)};
 return {rows:contract.constraints.filter(c=>c.conname!==alter)};
}});
test('audited complete schema passes read-only checks',async()=>{await assertProductionSchema(reader());});
test('missing prompt table column fails closed',async()=>{await assert.rejects(assertProductionSchema(reader('vbe44tzkgsjg_review_prompt_suggestions.result')),/Database incompatible/);});
test('missing dependency index fails closed',async()=>{await assert.rejects(assertProductionSchema(reader(contract.indexes[0].indexname)),/Database incompatible/);});
test('missing dependency constraint fails closed',async()=>{await assert.rejects(assertProductionSchema(reader(contract.constraints[0].conname)),/Database incompatible/);});
test('missing target or dev target blocks publish before connecting',async()=>{await assert.rejects(checkPublishDatabase(''),/Explicit verified main/);await assert.rejects(checkPublishDatabase('postgresql://user:password@dev.invalid/postgres'),/Explicit verified main/);});

test('preannotation cannot ship without the deadline or with the legacy state check', async () => {
  const table = 'vbe44tzkgsjg_knowledge_annotation_requests';
  await assert.rejects(assertProductionSchema(reader(table + '.execution_deadline')), /execution_deadline/);
  const legacy = reader();
  await assert.rejects(assertProductionSchema({ async query(sql: string) {
    const { rows } = await legacy.query(sql);
    return { rows: rows.map(row => 'conname' in row && row.conname === table + '_state_check'
      ? { ...row, definition: "CHECK ((state = ANY (ARRAY['preparing'::text, 'prepared'::text, 'sent'::text, 'completed'::text, 'failed'::text])))" }
      : row) };
  }}), /annotation_requests_state_check/);
});

test('disabled or missing trigger blocks publication',async()=>{await assert.rejects(assertProductionSchema(reader('knowledge_guard')),/trigger:knowledge_guard/);});
