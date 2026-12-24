# 实现与证据

## 检索与隔离
生产共用入口为 app/api/task-items/[id]/ai-labels/route.ts；任务页、工作台批量4 workers、标注台均调用它。它原来是全规则单次模型请求。原规则拼接表达式和 agents 配置未修改。独立知识模块追加在原system之后。

全量enabled正反例加载；按rule_names隔离。旧无归属正例允许进入每规则语义评估，但不直接引用。模型依据带角色完整对话、规则定义、知识问答/历史/错误原因进行语义打分，不做标题词预筛。独立(rule,entry)对使用唯一复合ID，合批最多12项/70000字符，避免每规则一次网关开销。完整覆盖校验拒绝遗漏/重复/伪造/非法分数。>=0.8才参考，每规则最多3条/10000字符，全请求参考预算16000字符；无相关结果保留空模块和空引用原因。

来源递归检查entries旧字段和所有sources.snapshot，包括conclusion.session_id/task_item_id；解析label和taskItem回溯session；查询当前session全部taskItem用于跨任务排除。任一来源命中，整个多源条目排除。旧无ID历史通过归一化真实文本匹配回退排除。

## 数据库
已读取数据库workflow。新迁移20261215000100_knowledge_preannotation_requests.sql已由verify-knowledge-preannotation.ts从文件执行，to_regclass验证存在；full-schema同步。旧migration未改。执行范围为本项目.env.local配置的运行库，不声称公网生产站已迁移/发布；启动白名单未扩展，新部署须先执行新增迁移。

真实验证：49来源session1018；50有session1018和session7两个来源。loadCandidates(1018)实际排除4/49/50；loadCandidates(7)实际排除50（整条多源排除）。数据库当前另有69等条目，未改既有知识。

## 审计及展示
每次请求UUID、batch runId/单通、session、taskItem、rule、model、模块快照、排序/分数/理由、条目快照、空原因、最终system+prompt+model SHA256均记录。preparing/prepared/sent/completed与failed/failure_stage区分准备失败、runner失败及模型完成。sent是runner调用边界，不是网关确认接收；UI明确说明。prepared未发送快照不冒充实际引用。AI工作台详情与标注台均展示所有运行（包括零标注/空引用/失败），不回填历史虚构数据。

## 验证
pnpm tests 106/106通过（新增5项行为tests）；tsc及diff-check通过。已有第一次隔离build成功，最终改动后待复验。Chrome DevTools缺/opt/google/chrome/chrome；Browser MCP无连接，不宣称点击验收。dev-server.log已读最新运行段；workspace/tmp无rum-events.log，不能声称RUM通过。

真实route+网关验收正在独立安全测试任务执行，最终task/item/hash/引用结果待progress补齐。不会改原人工标注或原规则，不输出完整真实敏感对话。
