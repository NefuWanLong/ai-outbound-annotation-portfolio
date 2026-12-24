import { execute, getClient, query, TABLES } from '@/lib/db';

// 会话删除共用逻辑：单个删除与批量删除共用。
// 数据库层面 turns / task_items / labels / ai_labels 均以 ON DELETE CASCADE 挂在
// sessions / task_items 上，删除 sessions 行即可级联清空全部关联数据；
// 这里额外负责：1) 清理自上传音频的 Storage 对象（尽力而为，失败不阻塞删除）；
// 2) 删除后如任务被清空（无任务项），连带删除空任务，避免列表残留“0 条任务”

function supabaseConfig() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? { url: url.replace(/\/$/, ''), key } : null;
}

// 尽力清理 Storage 音频对象：audio bucket 的 delete policy 已配置
async function cleanupStorageAudios(audioUrls: (string | null)[]) {
  const paths = audioUrls
    .filter((u): u is string => !!u)
    .map((u) => u.split('/object/audio/')[1])
    .filter((p): p is string => !!p);
  if (paths.length === 0) return;
  const cfg = supabaseConfig();
  if (!cfg) return;
  try {
    // Storage 支持批量删除（最多 100 个对象），分批提交
    for (let i = 0; i < paths.length; i += 100) {
      const chunk = paths.slice(i, i + 100);
      const res = await fetch(`${cfg.url}/storage/v1/object/audio`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${cfg.key}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ prefixes: chunk }),
      });
      if (!res.ok) {
        console.error('[session-delete] storage cleanup failed', res.status, await res.text());
      }
    }
  } catch (e) {
    console.error('[session-delete] storage cleanup error', e);
  }
}

export interface DeleteSessionsResult {
  deleted: number;
  removedEmptyTasks: number;
}

/**
 * 按会话 ID 批量删除会话（含全部级联数据与 Storage 音频）。
 * 事务执行：labels/ai_labels/task_items/turns 随 FK 级联删除；
 * 随后清理被清空的任务（task_items 全部消失的任务本身也删掉）。
 */
export async function deleteSessionsByIds(ids: number[]): Promise<DeleteSessionsResult> {
  const clean = ids.filter((n) => Number.isInteger(n) && n > 0);
  if (clean.length === 0) return { deleted: 0, removedEmptyTasks: 0 };

  // 先取音频 URL（删除前），用于 Storage 清理
  const audioRows = await query<{ audioUrl: string | null }>(
    `SELECT audio_url AS "audioUrl" FROM ${TABLES.sessions} WHERE id = ANY($1::int[])`,
    [clean]
  );

  const client = await getClient();
  try {
    await client.query('BEGIN');
    // 级联删除：turns/task_items/labels/ai_labels 由 FK ON DELETE CASCADE 自动处理
    const del = await client.query(
      `DELETE FROM ${TABLES.sessions} WHERE id = ANY($1::int[])`,
      [clean]
    );
    // 清理被删空的任务
    const empty = await client.query<{ id: number }>(
      `DELETE FROM ${TABLES.tasks} t
       WHERE NOT EXISTS (SELECT 1 FROM ${TABLES.taskItems} i WHERE i.task_id = t.id)
       RETURNING t.id`
    );
    await client.query('COMMIT');
    const removedEmptyTasks = empty.rowCount ?? 0;
    // Storage 清理放在事务外，失败不影响删除结果
    void cleanupStorageAudios(audioRows.map((r) => r.audioUrl));
    return { deleted: del.rowCount ?? 0, removedEmptyTasks };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}
