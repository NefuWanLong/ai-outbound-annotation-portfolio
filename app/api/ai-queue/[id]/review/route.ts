import { NextResponse } from 'next/server';
import { getClient, TABLES } from '@/lib/db';
import type { QueryResultRow } from 'pg';
import { sessionLdapFromRequest } from '@/lib/auth';
import type { ContextRange, Turn } from '@/lib/types';

export const runtime = 'nodejs';

interface ReviewBody {
  labelId: number;
  decision: 'accept' | 'dismiss';
  reviewer?: string;
}

// POST /api/ai-queue/[id]/review：审核单条 AI 预标注建议
// accept → 更新状态为 accepted，并把该建议写入人工标注表（labels，草稿语义，不改任务状态）
// dismiss → 更新状态为 dismissed
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const client = await getClient();
  const query = async <T extends QueryResultRow = QueryResultRow>(sql:string,args:unknown[]=[]) => (await client.query<T>(sql,args)).rows;
  const queryOne = async <T extends QueryResultRow = QueryResultRow>(sql:string,args:unknown[]=[]) => (await query<T>(sql,args))[0] ?? null;
  const execute = (sql:string,args:unknown[]=[]) => client.query(sql,args);
  try {
    await client.query('BEGIN');
    const actor = sessionLdapFromRequest(request);
    const member = actor ? await queryOne<{role:string}>(`SELECT role FROM ${TABLES.members} WHERE name=$1`,[actor]) : null;
    if (!actor || !member) return NextResponse.json({success:false,error:'未授权'},{status:403});
    const { id } = await params;
    const itemId = Number.parseInt(id, 10);
    if (Number.isNaN(itemId)) {
      return NextResponse.json({ success: false, error: '无效的任务项 ID' }, { status: 400 });
    }
    const body = (await request.json()) as ReviewBody;
    if (!Number.isSafeInteger(body.labelId) || !['accept','dismiss'].includes(body.decision)) {
      return NextResponse.json({ success: false, error: '缺少 labelId 或 decision' }, { status: 400 });
    }
    const permission = await queryOne<{assignee:string}>(`SELECT assignee FROM ${TABLES.taskItems} WHERE id=$1 FOR UPDATE`,[itemId]);
    if (member.role !== 'admin' && permission?.assignee !== actor) return NextResponse.json({success:false,error:'不可审核他人任务'},{status:403});
    const ai = await queryOne<{
      snapshotId: number | null;
      id: number;
      sessionId: number;
      turnIndex: number;
      speaker: string;
      problemTypes: string[];
      severity: string;
      comment: string | null;
      status: string;
      modelId: string | null;
    }>(
      `SELECT id, snapshot_id AS "snapshotId", session_id AS "sessionId", turn_index AS "turnIndex", speaker,
              problem_types AS "problemTypes", severity, comment, status, model_id AS "modelId"
       FROM ${TABLES.aiLabels} WHERE id = $1 AND task_item_id = $2`,
      [body.labelId, itemId]
    );
    if (!ai) {
      return NextResponse.json({ success: false, error: 'AI 建议不存在' }, { status: 404 });
    }
    if (ai.status !== 'suggested') {
      return NextResponse.json({ success: false, error: '该建议已审核过' }, { status: 409 });
    }

    // 审核人：强制使用当前会话的 LDAP 账号（服务端权威）；写入 labels 的署名同样用会话账号
    const reviewer = sessionLdapFromRequest(request)?.slice(0, 50) ?? '管理员';

    if (body.decision === 'dismiss') {
      await execute(
        `UPDATE ${TABLES.aiLabels} SET status = 'dismissed', reviewed_by = $1, reviewed_at = now() WHERE id = $2`,
        [reviewer, ai.id]
      );
      await client.query('COMMIT');
      return NextResponse.json({ success: true, decision: 'dismiss' });
    }

    // accept：写入人工标注（全量合并语义：按 turnIndex 追加/覆盖该轮）
    const item = await queryOne<{ sessionId: number; assignee: string; status: string }>(
      `SELECT session_id AS "sessionId", assignee, status FROM ${TABLES.taskItems} WHERE id = $1`,
      [itemId]
    );
    if (!item) {
      return NextResponse.json({ success: false, error: '任务项不存在' }, { status: 404 });
    }

    // 构造 context（默认全量前文，与人工标注逻辑一致）
    const allTurns = await query<Turn>(
      `SELECT turn_index AS "turnIndex", role, text FROM ${TABLES.turns}
       WHERE session_id = $1 ORDER BY turn_index ASC`,
      [item.sessionId]
    );
    const idx = allTurns.findIndex((t) => t.turnIndex === ai.turnIndex);
    const contextTurns = allTurns.slice(0, idx >= 0 ? idx : 0);
    const contextRange: ContextRange = { mode: 'full' };

    // 已有人工标注里若存在同一轮，替换之；否则追加
    const existing = await queryOne<{ id: number }>(
      `SELECT id FROM ${TABLES.labels} WHERE task_item_id = $1 AND turn_index = $2`,
      [itemId, ai.turnIndex]
    );
    if (existing) {
      await execute(
        `DELETE FROM ${TABLES.labels} WHERE id = $1`,
        [existing.id]
      );
    }
    await execute(
      `INSERT INTO ${TABLES.labels}
        (task_item_id, session_id, turn_index, speaker, problem_types, severity,
         comment, expected_behavior, context_range, context, annotator, ai_source_snapshot_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        itemId,
        item.sessionId,
        ai.turnIndex,
        ai.speaker,
        // labels 表三列均为 jsonb，需 stringify（ai_labels 的 TEXT[] 经 pg 驱动返回 JS 数组，不能直传）
        JSON.stringify(ai.problemTypes),
        ai.severity,
        ai.comment,
        null,
        JSON.stringify(contextRange),
        JSON.stringify(
          contextTurns.map((t: { turnIndex: number; role: string; text: string }) => ({
            turn: t.turnIndex,
            role: t.role,
            text: t.text,
          }))
        ),
        reviewer,
        ai.snapshotId,
      ]
    );

    await execute(
      `UPDATE ${TABLES.aiLabels} SET status = 'accepted', reviewed_by = $1, reviewed_at = now() WHERE id = $2`,
      [reviewer, ai.id]
    );
    // 若任务项还未开始，置为进行中（不改变已有提交/验收状态）
    if (item.status === 'pending') {
      await execute(`UPDATE ${TABLES.taskItems} SET status = 'in_progress' WHERE id = $1`, [itemId]);
    }
    await client.query('COMMIT');
    return NextResponse.json({ success: true, decision: 'accept' });
  } catch (err) {
    console.error('[ai-queue review POST]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '审核失败' },
      { status: 500 }
    );
  } finally {
    await client.query('ROLLBACK').catch(()=>{});
    client.release();
  }
}
