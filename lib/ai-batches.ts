import { getClient, query, queryOne, TABLES } from '@/lib/db';
import { sessionLdapFromRequest } from '@/lib/auth';
import { getSavedModel } from '@/lib/ai-model';
import { loadAgentConfig } from '@/lib/agent-runtime/loader';

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export class BatchError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
export async function batchAdmin(request: Request) {
  const actor = sessionLdapFromRequest(request);
  if (!actor) throw new BatchError('未登录', 401);
  const member = await queryOne<{role: string}>(`SELECT role FROM ${TABLES.members} WHERE name=$1`, [actor]);
  if (member?.role !== 'admin') throw new BatchError('仅管理员可管理AI统计批次', 403);
  return actor;
}
export function parseBatchInput(body: unknown) {
  const b = body as {requestKey?: unknown; source?: unknown; taskId?: unknown; itemIds?: unknown; regenerate?: unknown};
  if (!b || typeof b.requestKey !== 'string' || !UUID.test(b.requestKey) || !['ai-review','task'].includes(String(b.source))) throw new BatchError('批次参数无效');
  if (!Array.isArray(b.itemIds) || !b.itemIds.length || b.itemIds.length > 10000 || b.itemIds.some(n => !Number.isSafeInteger(n) || n <= 0) || new Set(b.itemIds).size !== b.itemIds.length) throw new BatchError('case列表无效（1至10000条且不可重复）');
  if (b.source === 'task' && (!Number.isSafeInteger(b.taskId) || Number(b.taskId) <= 0)) throw new BatchError('taskId无效');
  if (b.source === 'ai-review' && b.taskId != null) throw new BatchError('全局入口不能指定taskId');
  if (b.regenerate !== undefined && typeof b.regenerate !== 'boolean') throw new BatchError('regenerate无效');
  return {requestKey: b.requestKey, source: String(b.source), taskId: b.source === 'task' ? Number(b.taskId) : null, itemIds: b.itemIds as number[], regenerate: b.regenerate === true};
}
export async function createAiBatch(actor: string, input: ReturnType<typeof parseBatchInput>) {
  const modelId = await getSavedModel() ?? loadAgentConfig('annotation-agent').modelId ?? 'sonnet';
  const client = await getClient();
  try {
    await client.query('BEGIN');
    // Serialize creation per actor, including requests from another tab.
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`ai-batch:${actor}`]);
    const old = (await client.query('SELECT * FROM vbe44tzkgsjg_ai_batches WHERE actor=$1 AND request_key=$2', [actor,input.requestKey])).rows[0];
    if (old) {
      const ids = (await client.query('SELECT task_item_id FROM vbe44tzkgsjg_ai_batch_cases WHERE batch_id=$1 ORDER BY task_item_id',[old.id])).rows.map(r=>Number(r.task_item_id));
      if (old.source !== input.source || Number(old.task_id ?? 0) !== Number(input.taskId ?? 0) || old.regenerate !== input.regenerate || JSON.stringify(ids) !== JSON.stringify([...input.itemIds].sort((a,b)=>a-b))) throw new BatchError('幂等键已用于不同请求',409);
      await client.query('COMMIT');
      return old;
    }
    const rows = (await client.query(`SELECT id,task_id,status FROM ${TABLES.taskItems} WHERE id=ANY($1::bigint[]) ORDER BY id FOR UPDATE`,[input.itemIds])).rows;
    if (rows.length !== input.itemIds.length || rows.some(r=>r.status === 'approved' || (input.taskId && Number(r.task_id)!==input.taskId))) throw new BatchError('case不存在、已验收或不属于指定任务',409);
    const active = await client.query(`SELECT 1 FROM vbe44tzkgsjg_ai_batch_cases WHERE task_item_id=ANY($1::bigint[]) AND state IN ('pending','running') AND deadline>now() LIMIT 1`,[input.itemIds]);
    if (active.rows.length) throw new BatchError('所选case已有未完成批次，请等待或取消旧批次',409);
    const batch = (await client.query(`INSERT INTO vbe44tzkgsjg_ai_batches(request_key,actor,source,task_id,model_id,regenerate) VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,[input.requestKey,actor,input.source,input.taskId,modelId,input.regenerate])).rows[0];
    await client.query(`INSERT INTO vbe44tzkgsjg_ai_batch_cases(batch_id,task_item_id) SELECT $1,unnest($2::bigint[])`,[batch.id,input.itemIds]);
    await client.query('COMMIT');
    return batch;
  } catch(e) { await client.query('ROLLBACK'); throw e; }
  finally { client.release(); }
}
export async function listAiBatches() {
  // Persist abandoned work as interrupted; no final client success callback is required.
  await query(`UPDATE vbe44tzkgsjg_ai_batch_cases SET state='interrupted',error='运行中断或超时',finished_at=now() WHERE state IN ('pending','running') AND deadline<now()`);
  return query(`SELECT b.*,count(c.id)::int AS total,
   count(*) FILTER(WHERE c.state='succeeded')::int AS succeeded,
   count(*) FILTER(WHERE c.state='failed')::int AS failed,
   count(*) FILTER(WHERE c.state='interrupted')::int AS interrupted,
   count(*) FILTER(WHERE c.state='pending')::int AS pending,
   count(*) FILTER(WHERE c.state='running')::int AS running,
   CASE WHEN bool_or(c.state IN ('pending','running')) THEN 'running'
    WHEN bool_or(c.state='interrupted') THEN 'interrupted'
    WHEN bool_or(c.state='failed') THEN 'failed' ELSE 'succeeded' END AS state
   FROM vbe44tzkgsjg_ai_batches b JOIN vbe44tzkgsjg_ai_batch_cases c ON c.batch_id=b.id
   GROUP BY b.id ORDER BY b.created_at DESC,b.id DESC LIMIT 100`);
}
export async function claimBatchCase(batchId: string, itemId: number, actor: string) {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT id FROM ${TABLES.taskItems} WHERE id=$1 FOR UPDATE`,[itemId]);
    const b = (await client.query(`SELECT * FROM vbe44tzkgsjg_ai_batches WHERE id=$1 AND actor=$2`,[batchId,actor])).rows[0];
    if (!b) throw new BatchError('批次不存在或非本次发起人',403);
    const run = (await client.query(`UPDATE vbe44tzkgsjg_ai_batch_cases SET state='running',started_at=now(),deadline=now()+interval '15 minutes' WHERE batch_id=$1 AND task_item_id=$2 AND state='pending' AND deadline>now() RETURNING id`,[batchId,itemId])).rows[0];
    if (!run) throw new BatchError('case不属于批次或已运行/已中断，不能重复写入',409);
    await client.query('COMMIT');
    return {runId: Number(run.id), modelId: String(b.model_id), regenerate: Boolean(b.regenerate)};
  } catch(e) { await client.query('ROLLBACK'); throw e; }
  finally {client.release();}
}
export async function failBatchCase(runId: number, message: string) {
  await query(`UPDATE vbe44tzkgsjg_ai_batch_cases SET state='failed',error=$2,finished_at=now() WHERE id=$1 AND state='running'`,[runId,message.slice(0,500)]);
}
export async function cancelAiBatch(batchId: string, actor: string) {
  await query(`UPDATE vbe44tzkgsjg_ai_batch_cases c SET state='interrupted',error='发起人取消',finished_at=now() FROM vbe44tzkgsjg_ai_batches b WHERE b.id=c.batch_id AND b.id=$1 AND b.actor=$2 AND c.state IN ('pending','running')`,[batchId,actor]);
}
