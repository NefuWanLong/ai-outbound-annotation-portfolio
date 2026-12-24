import { query, queryOne, TABLES } from '@/lib/db';
import { KNOWLEDGE_REVIEW_CONDITION } from '@/lib/evalset';
import { isDismissalQA, humanSourceEligible, type HumanValidity, batchesFor, hydrate, inputHash, selectiveMergeStep, extractionFailure, validateGroups, VERSION, type Group, type Source, type MergeCheckpoint } from './knowledge-extraction-core';
import { getSavedModel } from './ai-model';
import { buildChildEnv } from './agent-runtime/create-agent';
import { acquireGatewaySlot } from './gateway-rate-limit';
import { createHash, randomUUID } from 'node:crypto';
const TABLE = 'vbe44tzkgsjg_knowledge_extractions';
interface RecordRow { id: string; snapshot: Source[]; batches: number[][]; partials: (Group[] | null)[]; result: Group[] | MergeCheckpoint | null; status: string; error: string | null; model: string; ingestion_status?:string; ingestion_error?:string|null; ingestion_results?:unknown[]|null }
export async function collectSources(taskId: number): Promise<Source[]> {
  const negative = await query<Source>(`SELECT l.id, 'negative' AS "caseType", to_jsonb(l) - 'problem_types' AS conclusion, types.rules,
    (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]') FROM ${TABLES.aiLabels} a
      WHERE a.task_item_id=l.task_item_id AND a.turn_index=l.turn_index AND a.status='accepted'
        AND a.snapshot_id=l.ai_source_snapshot_id
        AND a.reviewed_by IS NOT NULL AND a.reviewed_at IS NOT NULL) AS "humanFeedback",
    jsonb_build_object('status',i.status,'needsReview',t.needs_review,'submittedAt',i.submitted_at,'auditStatus',i.audit_status,
      'rejectNote',i.reject_note,'reviewDecision',l.review_decision,'missed',l.missed,'rejectType',l.reject_type,
      'reviewReason',l.review_reason,'reviewedBy',l.reviewed_by,'reviewedAt',l.reviewed_at,
      'latestDecision',(SELECT lr.decision FROM ${TABLES.labelReviews} lr WHERE lr.task_item_id=l.task_item_id AND lr.turn_index=l.turn_index ORDER BY lr.id DESC LIMIT 1)) AS validity,
    i.task_id AS "taskId", l.turn_index AS "targetIndex", to_jsonb(s)->>'user_prompt' AS goal,
    (SELECT COALESCE(jsonb_agg(jsonb_build_object('turnIndex',u.turn_index,'role',u.role,'text',u.text) ORDER BY u.turn_index),'[]')
      FROM ${TABLES.turns} u WHERE u.session_id=l.session_id AND u.turn_index<=l.turn_index) AS history,
    (SELECT u.text FROM ${TABLES.turns} u WHERE u.session_id=l.session_id AND u.turn_index=l.turn_index) AS "actualReply",
    (SELECT u.text FROM ${TABLES.turns} u WHERE u.session_id=l.session_id AND u.turn_index<l.turn_index AND u.role='user' ORDER BY u.turn_index DESC LIMIT 1) AS "userExpression"
    FROM ${TABLES.labels} l JOIN ${TABLES.taskItems} i ON i.id=l.task_item_id
    JOIN ${TABLES.tasks} t ON t.id=i.task_id JOIN ${TABLES.sessions} s ON s.id=l.session_id
    CROSS JOIN LATERAL (SELECT jsonb_agg(jsonb_build_object('name',pt,'definition',to_jsonb(ct))) AS rules
      FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(l.problem_types)='array' THEN l.problem_types ELSE '[]'::jsonb END) pt
      LEFT JOIN ${TABLES.customTags} ct ON ct.name=pt
      WHERE btrim(pt)<>'' AND pt !~* '^TTS([｜|:： /-]|$)' AND COALESCE(upper(btrim(ct.category)),'')<>'TTS') types
    WHERE i.task_id=$1 AND ${KNOWLEDGE_REVIEW_CONDITION} AND types.rules IS NOT NULL ORDER BY l.id`, [taskId]);
  // A dismissal is evidence about the named rules only, never a whole-call approval.
  // Negative synthetic IDs distinguish AI feedback from human label IDs without DDL.
  const positive = await query<Source>(`SELECT -a.id AS id, 'positive' AS "caseType",
    jsonb_build_object('feedbackAction','dismiss','aiLabelId',a.id,'reviewedBy',a.reviewed_by,'reviewedAt',a.reviewed_at,
      'taskItemId',a.task_item_id,'turnIndex',a.turn_index,'originalSuggestion',to_jsonb(a)) AS conclusion,
    jsonb_build_object('status',i.status,'needsReview',t.needs_review,'submittedAt',i.submitted_at,'auditStatus',i.audit_status,'rejectNote',i.reject_note) AS validity,
    types.rules, i.task_id AS "taskId", a.turn_index AS "targetIndex", to_jsonb(s)->>'user_prompt' AS goal,
    (SELECT COALESCE(jsonb_agg(jsonb_build_object('turnIndex',u.turn_index,'role',u.role,'text',u.text) ORDER BY u.turn_index),'[]')
      FROM ${TABLES.turns} u WHERE u.session_id=a.session_id AND u.turn_index<=a.turn_index) AS history,
    (SELECT u.text FROM ${TABLES.turns} u WHERE u.session_id=a.session_id AND u.turn_index=a.turn_index) AS "actualReply",
    (SELECT u.text FROM ${TABLES.turns} u WHERE u.session_id=a.session_id AND u.turn_index<a.turn_index AND u.role='user' ORDER BY u.turn_index DESC LIMIT 1) AS "userExpression"
    FROM ${TABLES.aiLabels} a JOIN ${TABLES.taskItems} i ON i.id=a.task_item_id
    JOIN ${TABLES.tasks} t ON t.id=i.task_id JOIN ${TABLES.sessions} s ON s.id=a.session_id
    CROSS JOIN LATERAL (SELECT jsonb_agg(jsonb_build_object('name',pt,'definition',to_jsonb(ct))) AS rules
      FROM unnest(a.problem_types) pt LEFT JOIN ${TABLES.customTags} ct ON ct.name=pt
      WHERE btrim(pt)<>'' AND pt !~* '^TTS([｜|:： /-]|$)' AND COALESCE(upper(btrim(ct.category)),'')<>'TTS') types
    WHERE i.task_id=$1 AND a.status='dismissed' AND NULLIF(btrim(a.reviewed_by),'') IS NOT NULL AND a.reviewed_at IS NOT NULL
      AND i.status='approved' AND i.submitted_at IS NOT NULL
      AND (t.needs_review=FALSE OR i.audit_status='audited')
      AND COALESCE(i.reject_note,'') !~ '原始数据.*无效' AND types.rules IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM ${TABLES.labels} l WHERE l.task_item_id=a.task_item_id AND l.turn_index=a.turn_index
        AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(l.problem_types) pt WHERE pt=ANY(a.problem_types)))
    ORDER BY a.id`, [taskId]);
  return [...negative.filter(s => humanSourceEligible(s.validity as HumanValidity) && typeof s.actualReply === 'string' && !!s.actualReply.trim() && typeof s.userExpression === 'string' && !!s.userExpression.trim()), ...positive.filter(s => humanSourceEligible(s.validity as HumanValidity, true) && isDismissalQA(s))];
}
import { configuredPrompt } from './prompt-configuration';
export async function callExtractionModel(payload: unknown, model: string, instruction?:string): Promise<unknown> {
  instruction ??= await configuredPrompt('knowledge.extract.system');
  const input = JSON.stringify(payload);
  if (input.length > 80000) throw new Error('全局归并超过当前安全窗口（80000字符），未截断；请调整窗口后重试');
  const { createClaudeCode } = await import('ai-sdk-provider-claude-code');
  const { generateText } = await import('ai');
  const provider = createClaudeCode({ defaultSettings: { env: await buildChildEnv(), tools: [], allowedTools: [], settingSources: [] } });
  await acquireGatewaySlot();
  const result = await generateText({ model: provider(model), system: instruction, prompt: input, maxRetries: 0, abortSignal: AbortSignal.timeout(150000) });
  return JSON.parse(result.text.trim().replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, ''));
}
export function publicRecord(r: RecordRow) { return { mergeProgress: r.result && !Array.isArray(r.result) ? {completed:r.result.offset,total:r.result.input.length} : null, id: r.id, status: r.status, error: r.error, ingestionStatus:r.ingestion_status||'pending', ingestionError:r.ingestion_error||null, results:r.ingestion_results||null, total: r.snapshot.length, completedBatches: r.batches.filter((_, i) => Array.isArray(r.partials[i])).length, batchCount: r.batches.length, groups: r.status === 'completed' && Array.isArray(r.result) ? hydrate(r.result, r.snapshot) : [] }; }
export async function latest(taskId: number) { const r = await queryOne<RecordRow>(`SELECT * FROM ${TABLE} WHERE task_id=$1 ORDER BY created_at DESC LIMIT 1`, [taskId]); return r ? publicRecord(r) : null; }
export async function start(taskId: number, ldap: string) {
  const snapshot = await collectSources(taskId);
  if (!snapshot.length) throw new Error('暂无有效人工标注或有据拒绝QA');
  const batches = batchesFor(snapshot), model = await getSavedModel() || 'sonnet';
  // Each explicit start owns fresh checkpoints; never reset or reuse an older run.
  const runHash = createHash('sha256').update(inputHash(snapshot)).update(randomUUID()).digest('hex');
  const r = await queryOne<RecordRow>(`INSERT INTO ${TABLE}(task_id,input_hash,version,model,snapshot,batches,created_by)
    VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [taskId,runHash,VERSION,model,JSON.stringify(snapshot),JSON.stringify(batches),ldap]);
  return publicRecord(r!);
}
export async function advance(taskId: number, id: string, retry: boolean, runModel = callExtractionModel) {
  if(runModel===callExtractionModel){
    let instruction:Promise<string>|undefined;
    runModel=async(payload,model)=>{instruction??=configuredPrompt('knowledge.extract.system');return callExtractionModel(payload,model,await instruction);};
  }
  const token = randomUUID();
  const r = await queryOne<RecordRow>(`UPDATE ${TABLE} SET status='running', error=NULL,lease_token=$3,lease_until=now()+interval '5 minutes',updated_at=now()
    WHERE id=$1 AND task_id=$2 AND (status='pending' OR (status='failed' AND $4) OR (status='running' AND lease_until<now())) RETURNING *`, [id,taskId,token,retry]);
  if (!r) { const existing = await queryOne<RecordRow>(`SELECT * FROM ${TABLE} WHERE id=$1 AND task_id=$2`,[id,taskId]); return existing ? publicRecord(existing) : null; }
  try {
    let result: Group[] | MergeCheckpoint | null = null;
    const pending = r.batches.map((_, i) => i).filter(i => !Array.isArray(r.partials[i]));
    if (pending.length) {
      const settled = await Promise.allSettled(pending.slice(0, 2).map(async index => {
        const ids = r.batches[index];
        const groups = validateGroups(await runModel(r.snapshot.filter(s => ids.includes(s.id)), r.model), ids, r.snapshot);
        // Rebuild fixed slots atomically from the CURRENT JSONB, never a stale local copy.
        // Missing legacy suffixes become null, so an out-of-order success cannot shift indices.
        const saved = await queryOne<{id:string}>(`UPDATE ${TABLE} SET partials=(
          SELECT jsonb_agg(CASE WHEN n=$3 THEN $4::jsonb ELSE COALESCE(partials->n,'null'::jsonb) END ORDER BY n)
          FROM generate_series(0,jsonb_array_length(batches)-1) n),updated_at=now()
          WHERE id=$1 AND lease_token=$2 RETURNING id`, [id,token,index,JSON.stringify(groups)]);
        if (!saved) throw Error('Extraction lease lost');
      }));
      const failed = settled.find(s => s.status === 'rejected');
      if (failed?.status === 'rejected') throw failed.reason;
      // Do not overwrite independently saved slots when releasing the lease.
      await query(`UPDATE ${TABLE} SET status='pending',lease_token=NULL,lease_until=NULL,updated_at=now() WHERE id=$1 AND lease_token=$2`, [id,token]);
    } else {
      // One independently persisted step; no unconditional all-summary AI finishing pass.
      const old = r.result && !Array.isArray(r.result) ? r.result as MergeCheckpoint : null;
      result = await selectiveMergeStep(r.partials as Group[][], old, r.snapshot, payload => runModel(payload,r.model));
    await query(`UPDATE ${TABLE} SET partials=$3,result=$4,status=$5,lease_token=NULL,lease_until=NULL,updated_at=now() WHERE id=$1 AND lease_token=$2`,
      [id,token,JSON.stringify(r.partials),result ? JSON.stringify(result) : null,Array.isArray(result) ? 'completed' : 'pending']);
    }
  } catch (e) {
    const message = extractionFailure(e);
    await query(`UPDATE ${TABLE} SET status='failed',error=$3,lease_token=NULL,lease_until=NULL,updated_at=now() WHERE id=$1 AND lease_token=$2`,[id,token,message]);
  }
  const saved = await queryOne<RecordRow>(`SELECT * FROM ${TABLE} WHERE id=$1 AND task_id=$2`,[id,taskId]);
  return publicRecord(saved!);
}
