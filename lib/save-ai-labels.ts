import type { PoolClient } from 'pg';

export interface GeneratedLabel {
  turnIndex: number;
  problemTypes: string[];
  severity: string;
  comment: string;
}

// The caller supplies a dedicated connection; never transact on pooled query().
export async function saveAiLabels(
  client: Pick<PoolClient, 'query'>,
  itemId: number,
  sessionId: number,
  modelId: string,
  labels: GeneratedLabel[],
  runId?: number,
  execution?: {requestId: string; signal: AbortSignal},
) {
  await client.query('BEGIN');
  try {
    // Serialize writers for this case, including concurrent regeneration requests.
    const item = await client.query(
      'SELECT status FROM vbe44tzkgsjg_task_items WHERE id = $1 FOR UPDATE', [itemId],
    );
    if (!item.rows[0] || item.rows[0].status === 'approved') {
      throw new Error('任务项不存在或已验收，不能写入预标注');
    }
    if (runId) {
      const run = await client.query(`SELECT id FROM vbe44tzkgsjg_ai_batch_cases WHERE id=$1 AND task_item_id=$2 AND state='running' AND deadline>now() FOR UPDATE`,[runId,itemId]);
      if (!run.rows[0]) throw new Error('批次运行已中断或归属无效');
    }
    // Detach the previous human context before replacing the current display.
    await client.query(`INSERT INTO vbe44tzkgsjg_ai_case_context(task_item_id,run_id) VALUES($1,$2) ON CONFLICT(task_item_id) DO UPDATE SET run_id=EXCLUDED.run_id`,[itemId,runId ?? null]);
    await client.query(
      "DELETE FROM vbe44tzkgsjg_ai_labels WHERE task_item_id = $1 AND status = 'suggested'", [itemId],
    );
    for (const label of labels) {
      let snapshotId: number | null = null;
      if (runId) {
        const protectedRow = await client.query(`SELECT id FROM vbe44tzkgsjg_ai_labels WHERE task_item_id=$1 AND turn_index=$2 AND status<>'suggested'`,[itemId,label.turnIndex]);
        const snapshot = await client.query(`INSERT INTO vbe44tzkgsjg_ai_suggestion_snapshots(run_id,task_item_id,turn_index,problem_types,severity,comment,model_id,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,[runId,itemId,label.turnIndex,JSON.stringify(label.problemTypes),label.severity,label.comment,modelId,protectedRow.rows.length ? 'protected' : 'suggested']);
        snapshotId = snapshot.rows[0].id;
      }
      await client.query(
        `INSERT INTO vbe44tzkgsjg_ai_labels
          (task_item_id, session_id, turn_index, speaker, problem_types, severity, comment, model_id, status, snapshot_id)
         VALUES ($1,$2,$3,'assistant',$4,$5,$6,$7,'suggested',$8)
         ON CONFLICT (task_item_id, turn_index) DO UPDATE SET
           problem_types = EXCLUDED.problem_types, severity = EXCLUDED.severity,
           comment = EXCLUDED.comment, model_id = EXCLUDED.model_id,
           created_at = now(), snapshot_id = EXCLUDED.snapshot_id
         WHERE vbe44tzkgsjg_ai_labels.status = 'suggested'`,
        [itemId, sessionId, label.turnIndex, label.problemTypes,
          label.severity, label.comment, modelId, snapshotId],
      );
    }
    if (runId) {
      await client.query(`INSERT INTO vbe44tzkgsjg_ai_batch_human_turns(run_id,turn_index,missed) SELECT $1,turn_index,bool_or(coalesce(missed,false)) FROM vbe44tzkgsjg_labels WHERE task_item_id=$2 GROUP BY turn_index`,[runId,itemId]);
      await client.query(`UPDATE vbe44tzkgsjg_ai_batch_cases SET state='succeeded',finished_at=now(),error=NULL WHERE id=$1`,[runId]);
    }
    if (execution) {
      execution.signal.throwIfAborted();
      const completed=await client.query(`UPDATE vbe44tzkgsjg_knowledge_annotation_requests SET state='completed',updated_at=now() WHERE request_id=$1 AND task_item_id=$2 AND state='saving' AND execution_deadline>clock_timestamp() RETURNING id`,[execution.requestId,itemId]);
      if (!completed.rows.length) throw new Error('知识执行状态或期限无效，拒绝保存');
    }
    // PostgreSQL now() is fixed at BEGIN; deadline checks must use wall-clock time.
    execution?.signal.throwIfAborted();
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}
