# Progress: Database Migration Audit (2026-12-14)

## 已执行
1. 建立 .planning/database-migration-audit/{task_plan,findings,progress}.md；读取三个历史规划与 rush-database-workflow AGENTS.md。
2. 只读巡检：production main 全量 catalog 快照（32 表/290 列/70 索引/90 约束/17 触发器/1 视图 + 全部 app 表 count+逐行 md5 hash）→ production-catalog-before.json。
3. 真实复现：认证生产 GET /api/task-items/773/ai-labels = HTTP 500 `relation vbe44tzkgsjg_knowledge_annotation_requests does not exist`；DB 级 42P01 独立确认（repro-before.json）。页面 /annotate/work/773 = 200。
4. 全量差异比对：唯一缺失 = knowledge_annotation_requests 表 + 其索引；其余 30 张代码依赖表结构全部在位；当前 13 表合同对 main 通过（合同范围不含该表 = preflight 漏掉它的直接原因）。
5. 根因链：新表 migration 只进了 next tracing includes，未进 startup allowlist，也从未人工应用到 main；publish/启动 preflight 合同不含它 → 三轮修复各补各面，第三次漏网。
6. 安全迁移：20261217000000_reconcile_annotation_requests.sql（幂等 DDL，与原 migration 逐字等价），单事务+lock/statement timeout 执行；31 张既有表 count+hash 前后不变；幂等重跑验证 true（migration-result.json）。
7. 防漏同步：startup allowlist 第 7 项+sha256 validate；next tracing includes；package EXPECTED needle；production-schema-contract.json 再生成为 25 表（对真实 main 生成，缺表时 refuse）；full-schema 注释+.schema-sync-record；两个测试文件更新（六→七项）。
8. preflight 正反向验证：真实 main 通过（含 annotation_requests）；localhost 目标被阻断（fail-closed 有效）。
9. ai-labels 异常隔离：GET 审计表查询失败降级（auditAvailable:false + failure_stage 占位，不 500）；annotationWithKnowledge 审计写入降级（auditDisabled 标记，核心流程继续）；GET 端对超 300s 的 preparing/sent 标记 stale + failure_stage 可查询。
10. 本地验证：pnpm tests 123/123 通过（修复一处我引入的 POST 作用域变量错误后）；tsc --noEmit 通过；NEXT_BUILD_DIR=.next-migration-audit pnpm build + postbuild 通过，safe-migrations 含 8 个文件、instrumentation trace 含新 migration；localhost:8000 HTTP 200；dev log 有历史 500（JSON 解析瞬断，后连续 200，非当前回归）。
11. 生产逐项验证（production-verification.json / production-preannotation-proof.json / production-preannotation-retry.json / get-staleness-proof.json / final-integrity.json）：
    - GET /api/knowledge 200（29 entries，sources/revisions 结构齐全）
    - GET /annotate/work/773 200
    - GET /api/task-items/773/ai-labels 200（aiLabels 2，knowledgeRequests 增长正常）
    - GET /api/task-items/38/ai-labels 200
    - POST /api/task-items/773/ai-labels（真实预标注）：审计表即时落 24 行 preparing；平台代理 180s 切断返回 504（非路由失败：服务端继续执行）；至少一轮 24 规则全部 completed 落库
    - GET /api/tasks/6/knowledge-extraction 200（提炼记录在）
    - GET /api/tasks/6/knowledge-review 200（types/samples 空为该任务无复盘样本，非错误）
    - GET /api/tasks/3/prompt-review 200（hasRecord true）
    - 终检：28/31 既有表 count+hash 与迁移前完全一致；3 表变化均由本次验证触发的真实业务流产生（ai_case_context run_id、ai_labels 预标注写入、knowledge_extractions updated_at），非 DDL 副作用。

## 限制与异常（不隐藏）
- 平台边缘代理对 POST ~180s 切断（504）：预标注全链路 24 规则常超 180s，客户端收到 504 但服务端继续执行并落库（completed 证据）。此为既有平台特性，本次未改超时机制（改了需要平台层配合）。
- 我新增的降级/staleness 代码已本地验证（tests/tsc/build）但生产部署仍是旧代码：生产恢复完全靠 DB 修复（建表后旧代码即工作）。降级逻辑将在下次发布生效。
- 72 行历史 preparing（3 次被代理切断的验证请求遗留）：GET 端 staleness 视图可标记为 stale（>300s），待新代码发布后生效；未删除/改写任何行。
- 未认证浏览器可视化验收：页面 200 + 接口 200/结构校验完成，未做真实点击流验收。
- 未读写平台 __rush_migrations；未修改历史 migration；未删除/重建/覆盖任何数据；未 git add/commit/push。
- knowledge_review GET types/samples 为 0：该任务当前无符合复盘条件的样本，接口行为正确。
- RUM：未调用（无 RUM 查询凭证/入口在本次环境中不可用），以服务端日志与接口探活替代。

## 证据文件
production-catalog-before.json / migration-before|after.json / migration-result.json / repro-before.json /
production-verification.json / production-preannotation-proof.json / production-preannotation-retry.json /
get-staleness-proof.json / final-integrity.json / contract-before(check via git) / production-verification 脚本均在 scripts/。
