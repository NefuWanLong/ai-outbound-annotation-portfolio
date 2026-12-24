import { query, queryOne, TABLES } from './db';
import { readReviewDiff } from './ai-review-diff-query';
import { evidenceForRule, analyzeRule, type PromptRule } from './review-prompt-core';
import { configuredPrompt } from './prompt-configuration';
import { getSavedModel } from './ai-model';
import { buildChildEnv } from './agent-runtime/create-agent';
import { acquireGatewaySlot } from './gateway-rate-limit';
export class PromptModelError extends Error {
  constructor() { super('Prompt model generation or output validation failed'); this.name='PromptModelError'; }
}
const TABLE = 'vbe44tzkgsjg_review_prompt_suggestions';
export async function latestPromptReview(taskId: number) {
  return queryOne(`SELECT id, created_at, model, result FROM ${TABLE} WHERE task_id=$1 ORDER BY created_at DESC,id DESC LIMIT 1`, [taskId]);
}
async function runModel(input: string, model: string, system: string) {
  const { createClaudeCode } = await import('ai-sdk-provider-claude-code');
  const { generateText } = await import('ai');
  const provider = createClaudeCode({defaultSettings:{env:await buildChildEnv(),tools:[],allowedTools:[],settingSources:[]}});
  await acquireGatewaySlot();
  const result = await generateText({model:provider(model),system,prompt:input,abortSignal:AbortSignal.timeout(150000)});
  return JSON.parse(result.text.trim().replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, ''));
}
export async function generatePromptReview(taskId: number, ldap: string) {
  const system = await configuredPrompt('review.optimize.system');
  const diff = await readReviewDiff(taskId);
  const rules = await query<PromptRule>(`SELECT id,name,prompt,description FROM ${TABLES.customTags} ORDER BY id`);
  const model = await getSavedModel() || 'sonnet';
  const snapshot = [];
  const result = [];
  // Bound each request to one existing rule: no cross-rule output or apply path.
  for (const rule of rules) {
    const evidence = evidenceForRule(diff.rows,rule.name);
    if (!evidence.length) {
      result.push({rule, before:rule.prompt, status:'insufficient', after:null, attribution:'证据不足', rationale:'无已明确确认且与 AI 快照配对的最终人工结论；纯人工或未知覆盖不推断漏标。',caseIds:[],cases:[]});
      continue;
    }
    const contexts = await query(`SELECT i.id AS "taskItemId",s.id AS "sessionId",to_jsonb(s)->>'user_prompt' AS "userPrompt",
      (SELECT COALESCE(jsonb_agg(jsonb_build_object('turnIndex',u.turn_index,'role',u.role,'text',u.text) ORDER BY u.turn_index),'[]'::jsonb)
       FROM ${TABLES.turns} u WHERE u.session_id=s.id) AS turns
      FROM ${TABLES.taskItems} i JOIN ${TABLES.sessions} s ON s.id=i.session_id WHERE i.task_id=$1 AND i.id=ANY($2::int[])`,[taskId,[...new Set(evidence.map(r=>r.taskItemId))]]);
    const payload = {rule, evidence, contexts};
    snapshot.push(payload);
    let proposal;
    try {
      proposal = await analyzeRule(rule,evidence,contexts,input=>runModel(input,model,system));
    } catch (error) {
      if (error instanceof Error && error.message.includes('安全窗口')) throw error;
      throw new PromptModelError();
    }
    result.push({rule,before:rule.prompt,...proposal,cases:evidence.filter(r=>proposal.caseIds.includes(r.id)).map(r=>({...r,context:contexts.find(c=>c.taskItemId===r.taskItemId)}))});
  }
  // Only this isolated history table is written, after all outputs pass validation.
  return queryOne(`INSERT INTO ${TABLE}(task_id,created_by,model,snapshot,result) VALUES($1,$2,$3,$4,$5)
    RETURNING id,created_at,model,result`,[taskId,ldap,model,JSON.stringify(snapshot),JSON.stringify(result)]);
}
