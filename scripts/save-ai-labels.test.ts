import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveAiLabels } from '../lib/save-ai-labels';

function connection(failInsert = false, status = 'pending') {
  const calls: { sql: string; values?: unknown[] }[] = [];
  return {
    calls,
    client: { query: async (sql: string, values?: unknown[]) => {
      calls.push({ sql, values });
      if (failInsert && sql.includes('INSERT INTO')) throw new Error('write failure');
      return { rows: sql.includes('SELECT status') ? [{ status }] : [] };
    } } as unknown as Parameters<typeof saveAiLabels>[0],
  };
}
test('expired or invalid knowledge execution rolls back generated labels instead of completing',async()=>{
 const {client,calls}=connection();
 await assert.rejects(saveAiLabels(client,1,2,'mock',[],undefined,{requestId:'mock-request',signal:new AbortController().signal}),/期限无效/);
 assert.ok(calls.some(c=>c.sql.includes("state='saving' AND execution_deadline>clock_timestamp()")));
 assert.equal(calls.at(-1)!.sql,'ROLLBACK');assert.ok(!calls.some(c=>c.sql==='COMMIT'));
});
test('cancellation after completion update still rolls back before COMMIT',async()=>{
 const controller=new AbortController();const calls:string[]=[];
 const client={query:async(sql:string)=>{
  calls.push(sql);
  if(sql.includes("state='completed'")){controller.abort();return {rows:[{id:1}]};}
  return {rows:sql.includes('SELECT status')?[{status:'pending'}]:[]};
 }} as unknown as Parameters<typeof saveAiLabels>[0];
 await assert.rejects(saveAiLabels(client,1,2,'mock',[],undefined,{requestId:'request',signal:controller.signal}));
 assert.equal(calls.at(-1),'ROLLBACK');assert.ok(!calls.includes('COMMIT'));
});
const labels = [{ turnIndex: 1, problemTypes: ['规则'], severity: '中', comment: '依据' }];
test('writes atomically, locks case, encodes native text array and preserves reviewed rows', async () => {
  const { client, calls } = connection();
  await saveAiLabels(client, 1, 2, 'test-only', labels);
  assert.equal(calls[0].sql, 'BEGIN');
  assert.match(calls[1].sql, /FOR UPDATE/);
  const insert = calls.find(c => c.sql.includes('INSERT INTO vbe44tzkgsjg_ai_labels'))!;
  assert.match(insert.sql, /WHERE vbe44tzkgsjg_ai_labels.status = 'suggested'/);
  assert.deepEqual(insert.values![3], ['规则']);
  assert.equal(calls.at(-1)!.sql, 'COMMIT');
});
test('failed batch rolls back without committing', async () => {
  const { client, calls } = connection(true);
  await assert.rejects(saveAiLabels(client, 1, 2, 'test-only', labels), /write failure/);
  assert.equal(calls.at(-1)!.sql, 'ROLLBACK');
  assert.ok(!calls.some(c => c.sql === 'COMMIT'));
});
test('case approved during inference is not overwritten', async () => {
  const { client, calls } = connection(false, 'approved');
  await assert.rejects(saveAiLabels(client, 1, 2, 'test-only', labels), /已验收/);
  assert.ok(!calls.some(c => /DELETE|INSERT/.test(c.sql)));
  assert.equal(calls.at(-1)!.sql, 'ROLLBACK');
});
