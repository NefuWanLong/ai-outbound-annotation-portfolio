import { createHash } from 'node:crypto';
export interface Source { id: number; [key: string]: unknown }
export interface Group { caseType?: 'positive' | 'negative'; title: string; scenario: string; intent: string; essence: string; reason: string; suggestion?: string; sourceIds: number[]; representativeId: number }
export const VERSION = 'human-feedback-cases-v2';
export interface HumanValidity {
  status: string; needsReview: boolean; submittedAt?: unknown; auditStatus?: string;
  rejectNote?: string | null; reviewDecision?: string | null; missed?: boolean;
  rejectType?: string | null; reviewReason?: string | null; reviewedBy?: string | null;
  reviewedAt?: unknown; latestDecision?: string | null;
}
export function humanSourceEligible(v: HumanValidity, positive = false): boolean {
  if (/原始数据.*无效/.test(v.rejectNote || '')) return false;
  if (positive) return v.status === 'approved' && !!v.submittedAt && (!v.needsReview || v.auditStatus === 'audited');
  if (!v.needsReview && v.status === 'approved' && v.submittedAt && v.reviewDecision !== 'rejected') return true;
  return ['approved','rejected'].includes(v.status) && v.auditStatus === 'audited' &&
    (v.reviewDecision === 'approved' || (v.missed === true && v.reviewDecision === 'rejected' && v.rejectType == null &&
      v.reviewReason === '漏标（审查人标记）' && !!v.reviewedBy && !!v.reviewedAt && v.latestDecision === 'missed'));
}
export function isDismissalQA(s: Source): boolean {
  const e = s.conclusion as Record<string, unknown> | undefined;
  return s.caseType === 'positive' && e?.feedbackAction === 'dismiss' && Number.isSafeInteger(e.aiLabelId) && Number(e.aiLabelId)>0 && typeof e.reviewedBy === 'string' && !!e.reviewedBy.trim() && !!e.reviewedAt &&
    typeof s.actualReply === 'string' && !!s.actualReply.trim() && typeof s.userExpression === 'string' && !!s.userExpression.trim() && Array.isArray(s.rules) && s.rules.length>0;
}
export function inputHash(sources: Source[]) { return createHash('sha256').update(JSON.stringify(sources)).digest('hex'); }
export function batchesFor(sources: Source[], budget = 42000): number[][] {
  const batches: number[][] = []; let batch: number[] = []; let size = 0;
  for (const s of sources) {
    const n = JSON.stringify(s).length;
    if (n > budget) throw new Error('单条完整历史超出当前模型安全窗口（42000字符），未截断；请调整模型窗口后重试');
    if (size + n > budget) { batches.push(batch); batch = []; size = 0; }
    batch.push(s.id); size += n;
  }
  if (batch.length) batches.push(batch);
  return batches;
}
export function validateGroups(value: unknown, ids: number[], sources?: Source[]): Group[] {
  if (!Array.isArray(value) || !value.length) throw new Error('Invalid groups');
  const allowed = new Set(ids), used = new Set<number>();
  for (const g of value) {
    if (!g || Object.keys(g).some(k => !['caseType','title','scenario','intent','essence','reason','suggestion','sourceIds','representativeId'].includes(k))) throw new Error('Unexpected model fields');
    for (const k of ['title','scenario','intent','essence','reason']) if (typeof g[k] !== 'string' || !g[k].trim() || g[k].length > 1800) throw new Error('Invalid summary');
    if (!Array.isArray(g.sourceIds) || !g.sourceIds.length || !g.sourceIds.includes(g.representativeId)) throw new Error('Invalid representative');
    if (g.caseType !== undefined && !['negative','positive'].includes(g.caseType)) throw Error('Invalid case type');
    if (sources) {
      const members = g.sourceIds.map((id: number) => sources.find(s => s.id === id));
      const key = (s: Source) => JSON.stringify(((s.rules || []) as {name:string}[]).map(r => r.name).sort());
      if (members.some((s: Source | undefined) => !s || (s.caseType || 'negative') !== (g.caseType || 'negative') || key(s) !== key(members[0]!))) throw Error('Mixed type or rule scope');
    }
    for (const id of g.sourceIds) { if (!Number.isSafeInteger(id) || !allowed.has(id) || used.has(id)) throw new Error('Forged or duplicate reference'); used.add(id); }
  }
  if (used.size !== allowed.size) throw new Error('Incomplete coverage');
  // Accept historical suggestions, but never expose or propagate them.
  return value.map(({ suggestion: _ignored, ...group }) => {
    if (sources && group.caseType === 'positive') {
      const source = sources.find(s => s.id === group.representativeId)!;
      const evidence = source.conclusion as Record<string, unknown> | undefined;
      if (evidence?.feedbackAction !== 'dismiss' || !evidence.aiLabelId || !evidence.reviewedBy || !evidence.reviewedAt || !source.actualReply || !source.userExpression) throw Error('Missing human dismissal QA evidence');
      const rules = (source.rules || []) as {name:string}[];
      if (!rules.length) throw Error('Missing rejected rule scope');
      for (const id of group.sourceIds) {
        const s = sources.find(s => s.id === id)!;
        const e = s.conclusion as Record<string, unknown> | undefined;
        if (e?.feedbackAction !== 'dismiss' || !e.aiLabelId || !e.reviewedBy || !e.reviewedAt || !s.actualReply || !s.userExpression) throw Error('Missing human dismissal QA evidence');
      }
      return {...group, reason: `人工明确不采纳规则「${rules.map(r => r.name).join(' / ')}」对此QA的AI标注；仅记录该规则在此场景不应命中，不代表整段正确，未提供具体拒绝原因。`};
    }
    return group;
  });
}
export interface MergeCheckpoint { phase: 'merge_checkpoint'; version?: 2; input: Group[]; offset: number; output: Group[] }

// Same conservative text retrieval principles as ingestion, kept local to avoid changing it.
const normalizeMerge = (v: unknown) => String(v ?? '').normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}\s]/gu, '');
function mergeSimilarity(a: string, b: string) {
  const x = normalizeMerge(a), y = normalizeMerge(b);
  if (Math.min(x.length, y.length) < 8) return 0;
  const grams = (s: string) => new Set(Array.from({length:s.length-1}, (_, i) => s.slice(i,i+2)));
  const l=grams(x), r=grams(y);
  return 2 * [...l].filter(g => r.has(g)).length / (l.size+r.size);
}
export async function selectiveMergeStep(partials: Group[][], checkpoint: MergeCheckpoint | null, snapshot: Source[], run: (payload: unknown) => Promise<unknown>): Promise<Group[] | MergeCheckpoint> {
  const ids = snapshot.map(s => s.id);
  let state: MergeCheckpoint;
  if (checkpoint) {
    if (checkpoint.phase !== 'merge_checkpoint' || (checkpoint.version !== undefined && checkpoint.version !== 2) || !Number.isInteger(checkpoint.offset) || checkpoint.offset < 0 || checkpoint.offset > checkpoint.input.length) throw Error('Invalid merge checkpoint; retained batches can recover in a new run');
    // Legacy completed merge chunks are evidence-preserving input, not silently discarded.
    const remaining = [...checkpoint.output, ...checkpoint.input.slice(checkpoint.offset)];
    validateGroups(remaining, ids, snapshot);
    state = checkpoint.version === 2 ? checkpoint : {phase:'merge_checkpoint',version:2,input:remaining,offset:0,output:[]};
  } else state = {phase:'merge_checkpoint',version:2,input:validateGroups(partials.flat(), ids, snapshot),offset:0,output:[]};
  state = {...state, input:validateGroups(state.input,state.input.flatMap(g => g.sourceIds),snapshot), output:state.output.length ? validateGroups(state.output,state.output.flatMap(g => g.sourceIds),snapshot) : []};
  validateGroups([...state.output,...state.input.slice(state.offset)], ids, snapshot);
  if (state.offset === state.input.length) return validateGroups(state.output, ids, snapshot);
  const current = state.input[state.offset];
  const source = (g: Group) => snapshot.find(s => s.id === g.representativeId)!;
  const scope = (g: Group) => ({caseType:g.caseType || 'negative', rules:[...new Set(((source(g).rules || []) as {name:string}[]).map(r => r.name))].sort()});
  const facts = (g: Group) => [...[g.scenario,g.intent,g.essence,g.reason,source(g).userExpression,source(g).actualReply].map(normalizeMerge), JSON.stringify([...new Set(g.sourceIds.map(id => { const s = snapshot.find(s => s.id === id)!; return JSON.stringify([s.userExpression,s.actualReply].map(normalizeMerge)); }))].sort())];
  const sameScope = (g: Group) => JSON.stringify(scope(g)) === JSON.stringify(scope(current));
  const fingerprint = facts(current);
  const exact = state.output.filter(g => sameScope(g) && fingerprint.every((v,i) => !!v && v === facts(g)[i]));
  let output: Group[];
  if (exact.length) {
    const keep = exact[0];
    output = state.output.filter(g => !exact.includes(g) || g === keep).map(g => g === keep ? {...keep,sourceIds:[...exact.flatMap(e => e.sourceIds),...current.sourceIds]} : g);
  } else {
    const suspects = state.output.filter(g => sameScope(g) && Math.max(mergeSimilarity(g.scenario,current.scenario),mergeSimilarity(g.intent,current.intent),mergeSimilarity(String(source(g).userExpression || ''),String(source(current).userExpression || ''))) >= .55 && Math.max(mergeSimilarity(g.essence,current.essence),mergeSimilarity(g.reason,current.reason)) >= .55);
    if (suspects.length > 8) throw Error('Too many suspected duplicates; no truncation');
    if (!suspects.length) output = [...state.output,current];
    else {
      const groups = [...suspects,current];
      const payload = {phase:'suspected_merge', scope:scope(current), groups};
      if (JSON.stringify(payload).length > 80000) throw Error('疑似归并超过安全窗口（80000字符），未截断');
      const merged = validateGroups(await run(payload), groups.flatMap(g => g.sourceIds), snapshot);
      output = [...state.output.filter(g => !suspects.includes(g)),...merged];
    }
  }
  const next = {...state,offset:state.offset+1,output};
  validateGroups([...output,...state.input.slice(next.offset)], ids, snapshot);
  return next.offset === next.input.length ? validateGroups(output,ids,snapshot) : next;
}

export function extractionFailure(e: unknown): string {
  const message = e instanceof Error ? e.message : '';
  const kind = /安全窗口|未截断|Too many/.test(message) ? '候选或字符安全窗口超限（未截断）' : /checkpoint/i.test(message) ? '旧检查点无效，请保留记录并人工恢复原始批次' : /scope|case type|dismissal|rule/i.test(message) ? '正反例或规则作用域校验失败' : /reference|coverage|representative/i.test(message) ? '来源遗漏、重复或伪造引用' : e instanceof SyntaxError ? '模型JSON解析失败' : /summary|groups|fields/i.test(message) ? '模型摘要格式校验失败' : /timeout|abort/i.test(message) ? '模型或网关超时' : /lease/i.test(message) ? '处理租约已失效' : '网关或服务调用失败';
  return `${kind}；已完成批次和归并步骤保留，可重试未完成步骤`;
}
export function mergeStep(partials: Group[][], checkpoint: MergeCheckpoint | null) {
  let state: MergeCheckpoint = checkpoint || { phase: 'merge_checkpoint', input: partials.flat(), offset: 0, output: [] };
  if (state.offset === state.input.length) {
    if (JSON.stringify(state.output).length >= JSON.stringify(state.input).length) throw Error('全局归并无法收敛至安全窗口（80000字符），未截断；请调整窗口后重试');
    state = { phase: 'merge_checkpoint', input: state.output, offset: 0, output: [] };
  }
  const remaining = state.input.slice(state.offset);
  const payload = (groups: Group[]) => ({ phase: 'global_merge', groups });
  if (state.offset === 0 && JSON.stringify(payload(remaining)).length <= 80000) return { state, groups: remaining, final: true };
  const groups: Group[] = [];
  for (const group of remaining) {
    if (JSON.stringify(payload([...groups, group])).length > 80000) break;
    groups.push(group);
  }
  if (!groups.length) throw Error('单个归并摘要超过安全窗口（80000字符），未截断');
  return { state, groups, final: false };
}
export function hydrate(groups: Group[], snapshot: Source[]) {
  const valid = validateGroups(groups, snapshot.map(s => s.id), snapshot);
  return valid.map(g => ({ ...g, count: g.sourceIds.length, representative: snapshot.find(s => s.id === g.representativeId)!, sources: g.sourceIds.map(id => snapshot.find(s => s.id === id)!) }));
}
