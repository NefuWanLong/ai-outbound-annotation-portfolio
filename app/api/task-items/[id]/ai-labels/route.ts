import { NextResponse } from 'next/server';
import { annotationModelRunner } from '@/lib/annotation-model-runner';
import { randomUUID } from 'node:crypto';
import { annotationWithKnowledge, AUDIT, latestKnowledgeRequest } from '@/lib/knowledge-preannotation';
import { promptRenderer } from '@/lib/prompt-configuration';
import { assembleAnnotationPrompts } from '@/lib/annotation-prompt-assembly';
import { query, queryOne, getClient, TABLES } from '@/lib/db';
import { saveAiLabels } from '@/lib/save-ai-labels';
import { batchAdmin, BatchError, claimBatchCase, failBatchCase, UUID } from '@/lib/ai-batches';
import { loadAgentConfig } from '@/lib/agent-runtime/loader';
import { buildAgent } from '@/lib/agent-runtime/create-agent';
import { getSavedModel } from '@/lib/ai-model';
import { acquireGatewaySlot } from '@/lib/gateway-rate-limit';
import type { Turn } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 300;

interface AiLabelRow {
  turnIndex: number;
  problemTypes: string[];
  severity: string;
  comment: string;
}

// GET：任务项的 AI 预标注结果列表
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const itemId = Number.parseInt(id, 10);
    if (Number.isNaN(itemId)) {
      return NextResponse.json({ success: false, error: '无效的任务项 ID' }, { status: 400 });
    }
    const rows = await query(
      `SELECT id, turn_index AS "turnIndex", speaker, problem_types AS "problemTypes",
              severity, comment, model_id AS "modelId", status, reviewed_by AS "reviewedBy",
              created_at AS "createdAt"
       FROM ${TABLES.aiLabels} WHERE task_item_id = $1 ORDER BY turn_index ASC`,
      [itemId]
    );
    // Auxiliary audit table must never block the core label list: degrade with an
    // explicit, queryable failure_stage instead of failing the whole GET.
    let knowledgeRequests: unknown[] = [];
    let auditAvailable = true;
    try {
      // Rules are inserted separately: MAX(created_at) could promote an older
      // overlapping request. Order by its first persisted row; UUID only breaks ties.
      // No row LIMIT: a request's rule collection must never be truncated.
      knowledgeRequests = latestKnowledgeRequest(await query<{request_id:string}>(`SELECT * FROM ${AUDIT} WHERE task_item_id=$1 ORDER BY MIN(created_at) OVER (PARTITION BY request_id) DESC, request_id DESC, created_at ASC, id ASC`,[itemId]));
    } catch (auditErr) {
      auditAvailable = false;
      const stage = `audit_table_unavailable:${(auditErr as {code?:string}).code ?? 'UNKNOWN'}`;
      console.error('[ai-labels GET] audit table unavailable', { stage, taskItemId: itemId });
      knowledgeRequests = []; // Unavailable audit is not a fabricated request record.
    }
    // Age is an observation, not evidence of proxy interruption or failure.
    // Use the most recent persisted activity and never rewrite historical state.
    const staleWindowSec = 300;
    knowledgeRequests = (knowledgeRequests as Record<string, unknown>[]).map(r => {
      const active=['preparing','scoring','prepared','sent','validating','saving'].includes(String(r.state));
      if(active && r.execution_deadline && new Date(String(r.execution_deadline)).getTime()<=Date.now()) {
        return {...r,state:'failed',persisted_state:r.state,failure_stage:`timeout:${r.state}`,timeout_evidence:'execution_deadline_exceeded'};
      }
      if (r && active && (r.updated_at || r.created_at) &&
          Date.now() - new Date(String(r.updated_at || r.created_at)).getTime() > staleWindowSec * 1000) {
        return { ...r, stale: true, stale_reason: `no_persisted_activity_over_${staleWindowSec}s` };
      }
      return r;
    });
    return NextResponse.json({ success: true, aiLabels: rows, knowledgeRequests, auditAvailable });
  } catch (err) {
    console.error('[ai-labels GET]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '查询失败' },
      { status: 500 }
    );
  }
}

// POST：运行 AI 预标注（streamText，非流式消费 —— 结果校验后落库，返回结构化 JSON）
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  let batchRun: Awaited<ReturnType<typeof claimBatchCase>> | undefined;
  let saved = false;
  let knowledgeRequestId: string | undefined;
  let executionSignal: AbortSignal | undefined;
  let failure = '运行未完成（校验失败、模型输出无效或请求中断）';
  try {
    const { id } = await params;
    const itemId = Number.parseInt(id, 10);
    if (Number.isNaN(itemId)) {
      return NextResponse.json({ success: false, error: '无效的任务项 ID' }, { status: 400 });
    }
    const body = (await request.json().catch(() => ({}))) as { regenerate?: boolean; batchId?: string };
    if (body.batchId !== undefined) {
      if (typeof body.batchId !== 'string' || !UUID.test(body.batchId) || !/^\d+$/.test(id) || !Number.isSafeInteger(itemId)) throw new BatchError('batchId或case参数无效');
      const actor = await batchAdmin(request);
      batchRun = await claimBatchCase(body.batchId, itemId, actor);
      body.regenerate = batchRun.regenerate;
    }
    const item = await queryOne<{ id: number; sessionId: number; status: string }>(
      `SELECT id, session_id AS "sessionId", status FROM ${TABLES.taskItems} WHERE id = $1`,
      [itemId]
    );
    if (!item) {
      return NextResponse.json({ success: false, error: '任务项不存在' }, { status: 404 });
    }
    if (item.status === 'approved') {
      return NextResponse.json(
        { success: false, error: '已验收通过的任务项不需要 AI 预标注' },
        { status: 409 }
      );
    }

    // 已有人工提交标注的任务项不允许重跑（避免覆盖人工劳动），除非显式 regenerate
    const existingHuman = await queryOne<{ n: string }>(
      `SELECT count(*)::text AS n FROM ${TABLES.labels} WHERE task_item_id = $1`,
      [itemId]
    );
    if (!body.regenerate && existingHuman && Number(existingHuman.n) > 0) {
      return NextResponse.json(
        { success: false, error: '该任务项已有人工标注，如需重跑请勾选「重新生成」' },
        { status: 409 }
      );
    }

    // 读取启用了 AI 的规则及其 prompt
    const rules = await query<{ name: string; description: string; prompt: string }>(
      `SELECT name, description, prompt FROM ${TABLES.customTags}
       WHERE ai_enabled = true ORDER BY id ASC`
    );
    if (rules.length === 0) {
      return NextResponse.json(
        { success: false, error: '没有启用 AI 的标注规则，请先在「标注规则」页配置 Prompt' },
        { status: 400 }
      );
    }

    // 读取对话轮次
    const turns = await query<Turn>(
      `SELECT turn_index AS "turnIndex", role, text FROM ${TABLES.turns}
       WHERE session_id = $1 ORDER BY turn_index ASC`,
      [item.sessionId]
    );
    if (turns.length === 0) {
      return NextResponse.json({ success: false, error: '该会话没有对话轮次' }, { status: 400 });
    }

    // 组装系统提示：Agent 基础 prompt + 规则集（含每个规则的专用判定 prompt）
    const agentConfig = loadAgentConfig('annotation-agent');
    const render = await promptRenderer();
    const { provider } = await buildAgent(agentConfig);

    const transcript = turns
      .map((t) => `${t.turnIndex}. ${t.role === 'assistant' ? 'AI' : '用户'}: ${t.text}`)
      .join('\n');
    const {system,user:userMessage,rankingSystem} = assembleAnnotationPrompts(render,rules,transcript);

    // 模型选择优先级：DB 全局设置（规则页配置）> agents/*.json 的 modelId 别名
    const savedModel = await getSavedModel();
    const modelId = batchRun?.modelId ?? savedModel ?? agentConfig.modelId ?? 'sonnet';
    // 网关 60s 滑动窗口限流：批量并发 4 时短任务扎堆可达 20~48 rpm，
    // 超过平台新限额（GLM/GPT 系 30/min）——发调用前先占窗口名额，满则排队
    knowledgeRequestId=randomUUID();
    const deadline=new Date(Date.now()+270000);
    const signal=AbortSignal.any([request.signal,AbortSignal.timeout(270000)]);
    executionSignal=signal;
    const text = await annotationWithKnowledge({
      requestId: knowledgeRequestId, deadline, signal, runId: batchRun?.runId, itemId, sessionId: item.sessionId,
      modelId, rules, system, userMessage, transcript: turns.map(t=>t.text).join(''),
      referenceRender: values=>render('knowledge.reference',values),
      rank: async prompt => {
        await acquireGatewaySlot(signal);
        return annotationModelRunner.rank({model:provider(modelId),system:rankingSystem,prompt,maxRetries:0,abortSignal:AbortSignal.any([signal,AbortSignal.timeout(120000)])});
      },
      run: async preparedSystem => {
        return annotationModelRunner.annotate({model:provider(modelId),system:preparedSystem,prompt:userMessage,maxRetries:0,abortSignal:AbortSignal.any([signal,AbortSignal.timeout(150000)])});
      },
    });
    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (!jsonMatch) {
      return NextResponse.json(
        { success: false, error: `AI 输出无法解析为 JSON：${text.slice(0, 200)}` },
        { status: 502 }
      );
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonMatch[0]);
    } catch {
      return NextResponse.json(
        { success: false, error: `AI 输出 JSON 解析失败：${jsonMatch[0].slice(0, 200)}` },
        { status: 502 }
      );
    }
    if (!Array.isArray(parsed)) {
      return NextResponse.json(
        { success: false, error: 'AI 输出不是 JSON 数组' },
        { status: 502 }
      );
    }

    // 校验并规范化
    const validTypeNames = new Set(rules.map((r) => r.name));
    const validTurns = new Set(turns.map((t) => t.turnIndex));
    const severities = new Set(['低', '中', '高']);
    const cleaned: AiLabelRow[] = [];
    for (const raw of parsed) {
      const r = raw as Partial<AiLabelRow>;
      if (typeof r.turnIndex !== 'number' || !validTurns.has(r.turnIndex)) continue;
      const types = Array.isArray(r.problemTypes)
        ? r.problemTypes.filter((t): t is string => typeof t === 'string' && validTypeNames.has(t))
        : [];
      if (types.length === 0) continue;
      cleaned.push({
        turnIndex: r.turnIndex,
        problemTypes: [...new Set(types)],
        severity: severities.has(r.severity ?? '') ? (r.severity as string) : '中',
        comment: typeof r.comment === 'string' ? r.comment.slice(0, 500) : '',
      });
    }

    // 落库：先清掉旧的 suggested 结果，再插入新结果（accepted/dismissed 的保留审核痕迹）
    const client = await getClient();
    try {
      signal.throwIfAborted();
      await query(`UPDATE ${AUDIT} SET state='saving',updated_at=now() WHERE request_id=$1 AND state='validating'`,[knowledgeRequestId]);
      await saveAiLabels(client, itemId, item.sessionId, modelId, cleaned, batchRun?.runId,{requestId:knowledgeRequestId,signal});
      saved = true;
    } finally {
      client.release();
    }

    const aiLabels = await query(
      `SELECT id, turn_index AS "turnIndex", speaker, problem_types AS "problemTypes",
              severity, comment, model_id AS "modelId", status, created_at AS "createdAt"
       FROM ${TABLES.aiLabels} WHERE task_item_id = $1 ORDER BY turn_index ASC`,
      [itemId]
    );
    return NextResponse.json({
      success: true,
      aiLabels,
      rawOutputChars: text.length,
      validCount: cleaned.length,
      discarded: parsed.length - cleaned.length,
    });
  } catch (err) {
    failure = err instanceof Error ? err.message : 'AI 预标注失败';
    console.error('[ai-labels POST]', { kind: err instanceof BatchError ? 'batch' : 'model-or-storage', code: (err as {code?:string})?.code ?? 'unknown' });
    return NextResponse.json(
      { success: false, error: failure },
      { status: err instanceof BatchError ? err.status : 500 }
    );
  } finally {
    if (knowledgeRequestId && !saved) {
      const reason=executionSignal?.aborted ? (executionSignal.reason?.name==='TimeoutError'?'timeout':'aborted') : 'validation_or_save';
      await query(`UPDATE ${AUDIT} SET state='failed',failure_stage=COALESCE(failure_stage,$2 || ':' || state),updated_at=now() WHERE request_id=$1 AND state<>'completed'`,[knowledgeRequestId,reason])
        .catch(()=>console.error('[knowledge-audit] final failure persistence unavailable',{requestId:knowledgeRequestId}));
    }
    if (batchRun && !saved) await failBatchCase(batchRun.runId, failure).catch(e=>console.error('[ai-batch failure persistence]',e));
  }
}
