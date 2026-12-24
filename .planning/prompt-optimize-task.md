# 任务计划：按单条标注任务的 Prompt 自动优化

## 需求（用户原话拆解）
1. 以**单条标注任务（task_item）**为优化单元
2. 针对这条任务中的**多个 AI 标注**，增加**人工反馈**（确认/修正界面）
3. 根据**人工反馈**（已采纳/未采纳/人工修改的内容）**自动进行 prompt 优化**
4. 优化也**用预标注调用模型**（复用 buildAgent + streamText 链路，走网关）

## 现状（探查结论）
- `ai_labels`：AI 预标注，状态机 suggested → accepted/dismissed，UNIQUE(task_item_id, turn_index)
- `labels`：人工最终标注（采纳后写入 / 人工手标 / 管理员修改），UNIQUE(task_item_id, turn_index)
- 反馈四类可自动推导（AI 建议 vs 人工最终逐轮配对）：
  1. **采纳** ai_labels.status='accepted'
  2. **未采纳** status='dismissed'
  3. **采纳后人工修改**：accepted 且同轮 labels 内容与 AI 建议有差异（problemTypes/severity/comment）
  4. **漏标**：labels 有该轮但 ai_labels 无（人工发现 AI 漏标）
- 规则 Prompt 存于 `custom_tags.prompt`（ai_enabled 开关），已有 PUT 更新接口
- 模型调用模式参考 `app/api/task-items/[id]/ai-labels/route.ts`：buildAgent + streamText + DB 网关配置

## 方案
### DB（migration-first）
- 新表 `vbe44tzkgsjg_prompt_optimizations`：
  id, task_item_id, rule_name, old_prompt, new_prompt, rationale, feedback_digest (jsonb 反馈摘要), model_id,
  status ('proposed'|'applied'|'discarded'), applied_by, applied_at, created_at
- TABLES 注册 + full-schema.sql 同步

### API
- `GET /api/task-items/[id]/prompt-optimize`：返回该任务项反馈配对结果（ai_labels + labels diff + 规则当前 prompt）
- `POST /api/task-items/[id]/prompt-optimize`：body { feedbacks: [{aiLabelId, note}] }（人工逐条反馈备注，可选）
  → 构造元 prompt（规则当前 prompt + 分组反馈案例 + 人工备注）→ streamText 调模型 →
  解析 JSON 提案数组 → 落库 proposed → 返回提案
- `PUT /api/prompt-optimize/[id]`：{ action: 'apply' } → 更新 custom_tags.prompt + 置 applied
- `DELETE /api/prompt-optimize/[id]`：置 discarded

### UI（/admin/tasks 任务管理页，用户截图所在页）
- 任务项展开详情区头部加「⚙ AI 优化 Prompt」按钮
- 点击打开三步弹窗：
  1. **反馈确认**：逐条列出 AI 标注（状态徽标：已采纳/已忽略/待审/采纳后已修改 diff）+ 可选人工反馈备注输入 + 漏标列表
  2. **生成提案**：调模型，展示逐规则 old → new prompt + 优化理由
  3. **应用**：逐条应用 / 全部应用（应用到 custom_tags.prompt）

## 阶段
- [x] Phase 1 探查（数据表/API/UI/模型调用链路）
- [x] Phase 2 migration + TABLES + full-schema 同步（20261203120000_prompt_optimizations.sql 已应用到 dev）
- [x] Phase 3 lib/prompt-optimizer.ts（反馈配对 diff + 元 prompt 构造 + 输出解析）
- [x] Phase 4 API 路由（GET/POST 生成 + PUT/DELETE 应用/弃用）
- [x] Phase 5 任务页 UI（按钮 + 三步弹窗）
- [x] Phase 6 端到端验证（真实网关 gpt-6.1-sol）

## 验证记录（2026-12-03）
- 修复 bug：labels 查询缺 `AS "problemTypes"` 别名（pg 蛇形列名 vs collectFeedback 驼峰字段）→ GET/POST 均已修复
- GET：4 类反馈配对正确（accepted=1 dismissed=1 modified=2 missed=1），byRule 计数正确，humanDiff 正确
- POST（真实网关）：产出 4 条提案，人工备注（"连续3次以上""漏掉沉默场景"）被吸收进新 prompt
- PUT apply：custom_tags.prompt 真实更新 + applied_by 记录正确；DELETE：discarded 正确
- 测试数据已清理（ai_labels/labels 种子、prompt_optimizations 测试行、05 规则 prompt 已恢复原文）
- pnpm build 成功，路由全部注册，dev 日志无新错误

## 注意事项
- dev server 在 **8000 端口**（3000 是宿主机旧 pm2 实例，勿混用）
- AUTH_SECRET 未在 .env.local 配置，dev 用默认值 'dev-only-insecure-secret' 铸造测试 token
- labels.problem_types 是 jsonb（pg 返回对象）；ai_labels.problem_types 是 TEXT[]
