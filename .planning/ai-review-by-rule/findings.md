# 调查发现（ai-review-by-rule）

## 最终更正（优先于下方早期设计记录）
- 实际rowRules仅使用显式aiType/humanType，不展开整个人工problemTypes，避免多类型串规则。
- 早期“待审核不会与判定类标签共存”的判断不成立：suggested/protected配对valid人工时仍可能共存，尚未修复；完整限制见progress.md。
- 人机差异组件实际条件挂载；始终hidden挂载保持的是人工与知识提炼区域，不应宣称差异组件也始终挂载。
- 最后重新执行79/79测试、tsc及隔离build全部成功；这不代表所有需求完成。默认展开、已确认优先及指标同步等缺口已在task_plan/progress标为partial。


## 现有实现结构
- lib/ai-review-diff.ts：alignReviewDiff 纯函数产生 DiffRow（id、ai、human、tags、problemType）；DIFF_TAGS 八分类；summarizeDiff 按行计 tag。
- lib/ai-review-diff-query.ts：单条 SELECT 一致快照（suggestions CTE = 快照表 + snapshot_id IS NULL 的 ai_labels；humans CTE = labels + KNOWLEDGE_REVIEW_CONDITION valid）；coverage = ai_batch_cases。无 LIMIT、无写。
- app/api/tasks/[id]/ai-review-diff/route.ts：admin 鉴权、参数校验、itemId/turnIndex 上下文分支、全量聚合后内存筛选分页。
- app/_components/ai-review-diff.tsx：顶部总量+DIFF_TAGS 网格（点击 tag 筛选）+类型筛选+行列表+分页。人机差异 Tab 由 knowledge-review.tsx 渲染（组件始终挂载 hidden 切页）。

## Schema 事实（本次只读确认，无变更）
- vbe44tzkgsjg_ai_labels.problem_types 是 TEXT[]；labels.problem_types 是 JSONB；ai_suggestion_snapshots.problem_types 是 JSONB。
- ai_suggestion_snapshots UNIQUE(run_id,turn_index)，status ∈ suggested/accepted/dismissed/protected。
- ai_batch_cases 只有 task_item_id/state，历史运行未持久化规则/轮次覆盖（types/turns 需查询侧推导，现有 align 只在标注判定漏标时使用覆盖）。

## 口径设计决策
- 规则归属直接用 DiffRow 行上的 problemType 与 ai/human.problemTypes：行已按类型拆分，天然满足「A/B 分类差异同时关联 A、B 两规则」——对齐行的 problemType 是 AI 类型（at），分类改变行另有 ht；关联规则 = {problemType} ∪ ai?.problemTypes ∪ human 中与该行配对的实际类型。实现上用 row.problemType（AI 侧类型）+ human 实际配对类型（tags 含分类差异时的 ht）。
  - 简化并保真：每行的规则集合 = [row.problemType]（非空时）∪ row.human.problemTypes ∩ 该行配对语义。为不引入猜测，直接定义：规则集合 = row.problemType 非空 ? {row.problemType} ∪ (row.human ? row.human.problemTypes : {}) 去重。这样分类差异行（AI=A，人工=B，行 problemType=A）同时关联 A 与 B，满足 A/B 双关联；一致行只关联一个类型（A=A 去重后单值）。纯人工行 problemType=ht、human 含 ht，去重后单值，不重复。
- 全局合计防重复计数：
  - AI建议数 = 全局唯一 ai.id 数（不随规则行相加）。
  - 人工标注数 = 全局唯一 human.id 数。
  - 一致/疑似误报/漏标/分类差异/严重程度差异/原因差异 = 含该 tag 的唯一行 id 数（行 id 唯一，直接按行）。
  - 待审核 = tag 待审核的唯一行数。
- 已确认 vs 待审：valid=true 的人工命中才进「人工确认命中/一致/三差异」列计数天然成立（align 内部已保证待审核 tag 不与判定类 tag 共存）；待审核单列统计。
- 明细顶部「当前规则 / 任务全局」双栏：当前规则列 = 该规则行集合统计；全局列 = summarizeDiff(allRows)+aiSuggestions/humanCount。

## 保留与不变
- knowledge-review.tsx 三 Tab 结构、人工标注查询、KnowledgeExtraction 始终挂载，全部不动。
- API 权限/参数校验/上下文分支不动，仅在 JSON 里追加 byRules/globalByRules 字段。
- 不新增 AI 调用、不改 Prompt、评测集、schema。
