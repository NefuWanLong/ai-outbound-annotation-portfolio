export const DIFF_TAGS = ['判定一致', '疑似误报（AI拒绝）', '漏标', '问题分类差异', '严重程度差异', '标注原因差异', '待审核', '纯人工标注'] as const;
export interface DiffLabel {
  id: string; taskItemId: number; sessionId: number; turnIndex: number;
  problemTypes: string[]; severity: string; comment: string | null;
  status?: string; sourceId?: string | null; valid?: boolean; reviewDecision?: string | null;
  reviews?: unknown[]; runId?: string | null;
}
export interface Coverage { taskItemId: number; state: string; runId: string; types?: string[]; turns?: number[] }
export interface DiffRow { id: string; taskItemId: number; sessionId: number; turnIndex: number; problemType: string; aiType: string; humanType: string; ai: DiffLabel | null; human: DiffLabel | null; tags: string[]; evidence: string; }
const types = (l: DiffLabel) => [...new Set(l.problemTypes.map(t => t.trim()).filter(Boolean))].sort();
const key = (l: DiffLabel) => `${l.taskItemId}/${l.sessionId}/${l.turnIndex}`;
export function alignReviewDiff(aiInput: DiffLabel[], humanInput: DiffLabel[], coverage: Coverage[]): DiffRow[] {
  const ai = [...new Map(aiInput.map(l => [l.id, l])).values()].sort((a,b) => a.id.localeCompare(b.id, undefined, {numeric:true}));
  const humans = [...new Map(humanInput.map(l => [l.id, l])).values()];
  const used = new Set<string>();
  const rows: DiffRow[] = [];
  const add = (a: DiffLabel | null, h: DiffLabel | null, at: string, ht: string, evidence: string) => {
    const tags: string[] = [];
    if (a?.status === 'dismissed') tags.push('疑似误报（AI拒绝）');
    if (a && a.status !== 'dismissed' && (!h?.valid || a.status === 'suggested' || a.status === 'protected')) tags.push('待审核');
    if (a && h?.valid && !tags.includes('待审核')) {
      if (at !== ht) tags.push('问题分类差异');
      if (a.severity !== h.severity) tags.push('严重程度差异');
      if ((a.comment ?? '').trim() !== (h.comment ?? '').trim()) tags.push('标注原因差异');
      if (!tags.length) tags.push('判定一致');
    }
    if (!a && h) {
      const covered = coverage.some(c => c.taskItemId === h.taskItemId && c.state === 'succeeded' && c.types?.includes(ht) && c.turns?.includes(h.turnIndex));
      tags.push(h.valid ? (covered ? '漏标' : '纯人工标注') : '待审核');
      evidence = covered ? '成功运行且规则、轮次覆盖已验证' : '未证明该规则及轮次完整运行，不推断漏标';
    }
    const l = a ?? h!;
    rows.push({id: `${a?.id ?? '-'}:${at}/${h?.id ?? '-'}:${ht}`, taskItemId:l.taskItemId, sessionId:l.sessionId, turnIndex:l.turnIndex, problemType:at || ht, aiType:at, humanType:ht, ai:a, human:h, tags:[...new Set(tags)], evidence});
  };
  // Each human type can be consumed once. Explicit provenance wins, then exact type;
  // never guess classification changes from multiple residual types or cross-run products.
  const ordered = [...ai].sort((a,b) => Number(humans.some(h=>h.sourceId===b.id && key(h)===key(b))) - Number(humans.some(h=>h.sourceId===a.id && key(h)===key(a))) || b.id.localeCompare(a.id,undefined,{numeric:true}));
  for (const a of ordered) {
    const candidates = humans.filter(h=>key(h)===key(a));
    const ats = types(a); if (!ats.length) ats.push('（无问题类型）');
    // Resolve exact types first so a shared type cannot be stolen by a classification change.
    const exactFirst = [...ats].sort((x,y) => Number(candidates.some(h=>types(h).includes(y))) - Number(candidates.some(h=>types(h).includes(x))) || x.localeCompare(y));
    for (const at of exactFirst) {
      const available = candidates.flatMap(h=>types(h).map(t=>({h,t}))).filter(x=>!used.has(`${x.h.id}/${x.t}`));
      let match = available.find(x=>x.h.sourceId===a.id && x.t===at) ?? available.find(x=>x.t===at && (!x.h.sourceId || x.h.sourceId===a.id));
      if (!match) {
        const linked = available.filter(x=>x.h.sourceId===a.id);
        const remainingAi = exactFirst.slice(exactFirst.indexOf(at)).filter(t => !available.some(x=>x.t===t));
        if (linked.length===1 && remainingAi.length===1) match=linked[0];
      }
      if (match) used.add(`${match.h.id}/${match.t}`);
      add(a,match?.h ?? null,at,match?.t ?? '', match?.h.sourceId===a.id ? '来源快照明确配对' : match ? '同任务项、会话、轮次、类型精确一对一' : '无唯一人工配对；不将拒绝视为正确案例');
    }
  }
  for (const h of humans) {
    const hts = types(h); if (!hts.length) hts.push('（无问题类型）');
    for (const ht of hts) if (!used.has(`${h.id}/${ht}`)) add(null,h,'',ht,'');
  }
  return sortConfirmedFirst(rows);
}
export function summarizeDiff(rows: DiffRow[]) {
  return Object.fromEntries(DIFF_TAGS.map(t=>[t,rows.filter(r=>r.tags.includes(t) && (t==='待审核'||!r.tags.includes('待审核'))).length]));
}
/** 行关联的规则集合：本行 AI 侧实际类型（aiType）∪ 人工侧实际配对类型（humanType），去重后逐规则计数。
 *  分类差异行（AI=A、人工=B）因此同时关联 A 与 B 两个规则；一致行只关联一个类型；纯人工行只关联人工类型。 */
export function rowRules(row: DiffRow): string[] {
  const rules = new Set<string>();
  for (const t of [row.aiType, row.humanType]) { const v = (t||'').trim(); if (v && v !== '（无问题类型）') rules.add(v); }
  return [...rules];
}
export interface RuleStats {
  rule: string;
  aiSuggestions: number;      // 原始建议数：该规则涉及的唯一 AI 快照/独立建议条数
  humanConfirmed: number;      // 人工确认命中数：与该规则对齐且 valid 的唯一人工条数
  alignedRows: number;         // 拆分对齐行数：该规则关联的对齐行数
  tag: Record<string, number>; // 一致/疑似误报/漏标/分类差异/严重程度差异/原因差异/待审核（按行计）
}
export const RULE_TAG_ORDER = ['判定一致', '疑似误报（AI拒绝）', '漏标', '问题分类差异', '严重程度差异', '标注原因差异', '待审核'] as const;
/** 表格列显示名（判定一致列头显示为「一致」）。 */
export const RULE_TAG_LABEL: Record<string, string> = {'判定一致':'一致','疑似误报（AI拒绝）':'疑似误报','问题分类差异':'分类差异','严重程度差异':'严重程度差异','标注原因差异':'原因差异','漏标':'漏标','待审核':'待审核'};
function emptyTag(): Record<string, number> { return Object.fromEntries(RULE_TAG_ORDER.map(t=>[t,0])); }
/** 按规则统计。每行按 rowRules 关联到全部相关规则（A/B 分类差异双关联）。
 *  待审核单独统计，不进入人工确认命中或判定类指标。 */
export function summarizeDiffByRule(rows: DiffRow[]): RuleStats[] {
  const map = new Map<string, {ai:Set<string>; human:Set<string>; rows:number; tag:Record<string,number>}>();
  for (const row of rows) {
    for (const rule of rowRules(row)) {
      let e = map.get(rule);
      if (!e) { e = {ai:new Set(),human:new Set(),rows:0,tag:emptyTag()}; map.set(rule,e); }
      e.rows += 1;
      if (row.ai) e.ai.add(row.ai.id);
      if (row.human?.valid && !row.tags.includes('待审核')) e.human.add(row.human.id);
      for (const t of RULE_TAG_ORDER) if (row.tags.includes(t) && (t==='待审核'||!row.tags.includes('待审核'))) e.tag[t] += 1;
    }
  }
  return [...map.entries()].sort((a,b)=>b[1].human.size-a[1].human.size || b[1].ai.size-a[1].ai.size || a[0].localeCompare(b[0]))
    .map(([rule,e])=>({rule, aiSuggestions:e.ai.size, humanConfirmed:e.human.size, alignedRows:e.rows, tag:e.tag}));
}
/** 任务全局合计：跨规则去重，避免一条建议/一行差异因多规则关联被重复相加。 */
export function summarizeGlobalByRule(rows: DiffRow[]) {
  const ai = new Set<string>(); const human = new Set<string>();
  for (const r of rows) { if (r.ai) ai.add(r.ai.id); if (r.human) human.add(r.human.id); }
  const tag = emptyTag();
  for (const r of rows) for (const t of RULE_TAG_ORDER) if (r.tags.includes(t) && (t==='待审核'||!r.tags.includes('待审核'))) tag[t] += 1;
  const humanConfirmed = new Set(rows.filter(r=>r.human?.valid && !r.tags.includes('待审核')).map(r=>r.human!.id)).size;
  return { aiSuggestions:ai.size, humanLabels:human.size, humanConfirmed, alignedRows:rows.length, tag, counts:summarizeDiff(rows),
    handling:Object.fromEntries(['accepted','dismissed','suggested','protected'].map(s=>[s,new Set(rows.filter(r=>r.ai?.status===s).map(r=>r.ai!.id)).size])) };
}
export function sortConfirmedFirst(rows: DiffRow[]): DiffRow[] {
  return [...rows].sort((a,b)=>Number(a.tags.includes('待审核'))-Number(b.tags.includes('待审核')) || a.taskItemId-b.taskItemId || a.sessionId-b.sessionId || a.turnIndex-b.turnIndex || a.id.localeCompare(b.id));
}
/** All filters apply to split row types, never the sibling types of its original label. */
export function selectDiffScope(rows: DiffRow[], rule='', type='', tag='') {
  return sortConfirmedFirst(rows.filter(r=>(!rule||rowRules(r).includes(rule))&&(!type||rowRules(r).includes(type))&&(!tag||r.tags.includes(tag))));
}
