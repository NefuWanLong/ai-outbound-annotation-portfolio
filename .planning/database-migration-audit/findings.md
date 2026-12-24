# Findings: Database Migration Audit

## 真实复现（2026-12-14 11:01 UTC，证据 repro-before.json）
- 生产 GET `https://aiwh.rush.zhenguanyu.com/api/task-items/773/ai-labels`（已认证，有效会话）→ **HTTP 500**
  `{"success":false,"error":"relation \"vbe44tzkgsjg_knowledge_annotation_requests\" does not exist"}`
- 页面 `GET /annotate/work/773` → 200（页面壳可用；点击「AI预标注」→ 调 ai-labels 接口才触发 500）
- 数据库级独立复现：对 main 执行同一路由 SQL → PostgreSQL **42P01**。审计表 GET 是 ai-labels GET 的组成部分
  （route L42 `SELECT * FROM ${AUDIT}`），因此整个 GET 500，人工标注草稿/查看也被阻塞。
- item 773 真实存在：task_id=6「【AI预标注】1209～1214」(active)，session_id=1745，status=pending。

## production main catalog 全量差异（vs full-schema.sql + 代码依赖；快照 production-catalog-before.json）
生产共 32 表/290 列/70 索引/90 约束/17 触发器/1 视图。31 张 app 表。逐项核对结果：
1. **缺失：`vbe44tzkgsjg_knowledge_annotation_requests` 整表**（唯一真实缺口）
   - 对应 migration `20261215000100_knowledge_preannotation_requests.sql` 从未应用到 main
   - 连带缺失索引 `vbe44tzkgsjg_knowledge_annotation_item_idx`
   - 影响面：ai-labels GET(500)、annotationWithKnowledge 全链路(INSERT/UPDATE 失败→AI预标注 POST 全挂)
2. 其余 30 张代码依赖表结构全部在位（含 ai_owned/human_protected/revision/history、
   ingestion_* 列、snapshot_id/ai_source_snapshot_id、ai_batches 五表、review_prompt_suggestions、
   prompt_optimizations、knowledge_guard 等全部触发器、ai_labels_unbatched 视图）。
3. 生产多出但代码未引用的旧结构（不补不改，保持现状）：
   `vbe44tzkgsjg_knowledge`、`vbe44tzkgsjg_knowledge_jobs`、`vbe44tzkgsjg_knowledge_logs`、
   `vbe44tzkgsjg_knowledge_state`、`vbe44tzkgsjg_knowledge_snapshots`、`vbe44tzkgsjg_knowledge_checkpoints`
   （带 checkpoint 触发器）、`vbe44tzkgsjg_bak_comment_linkswitch_1203`、`health_check`。
   其中旧 checkpoint/review/source 触发器引用旧表，属历史遗留；reconciliation 不触碰。
4. full-schema.sql 已声明 annotation_requests 表和索引（L552-561）——full-schema 与代码一致，只有 main 没跑。
5. 当前 production-schema-contract.json（13 张 prompt 表）对 main 全部通过——合同范围不含 annotation_requests，
   这正是 preflight 漏掉它的直接原因。

## 迁移遗漏根因链（完整机制）
- 平台对内部项目部署不自动跑 migrations（rush-database-workflow §5.5 明确）。因此任何新表必须靠：
  a) 启动 allowlist 自动迁移，或 b) 人工 migration-first 应用。
- `20261215000100_knowledge_preannotation_requests.sql` 创建于 preannotation 功能时。当时它只被加进
  next.config.js outputFileTracingIncludes（L14，仅打包追踪，不执行 SQL），**未加进 lib/startup-migrations.ts
  STARTUP_MIGRATIONS allowlist**（只有 6 项），也未人工应用到 main。
- instrumentation.ts 生产路径只调 checkPublishDatabase（只读）+ migrateStartupSchema（仅 allowlist）。
- package-user-prompt-migration.ts postbuild 只打包 allowlist + manual-only 的 prompt SQL（且
  prompt SQL 标记 manual-only 从不自动执行）。
- publish.js 有 fail-closed 预检，但检查对象=production-schema-contract.json，合同只覆盖 13 张 prompt 依赖表，
  annotation_requests 不在合同 → 预检通过、缺口放行。
- 前两轮修复各自只补了当时报错的功能面（ai_owned→知识面；prompt 表→prompt 面），没有全量 reconcile，
  annotation_requests 因此第三次漏网。
- 与平台 __rush_migrations 无关（未读写，该表由平台维护）。

## 数据基线（迁移前，main 实测）
counts：ai_batch_cases=100, ai_batch_human_turns=6, ai_batches=1, ai_case_context=19, ai_labels=1024,
ai_suggestion_snapshots=81, custom_tags=31, evalset_items=315, evalsets=1, knowledge_entries=29,
knowledge_extractions=1, knowledge_processing=0, knowledge_revisions=0, knowledge_sources=0,
label_reviews=639, labels=560, members=20, prompt_optimizations=87, review_prompt_suggestions=4,
sessions=3998, settings=6, task_items=603, tasks=6, turns=94621。
全表 count+逐行 md5 hash 已存 production-catalog-before.json（迁移后逐一比对）。

## 回滚方案（已确认）
- 本次迁移**只新增**一个对象（幂等 CREATE TABLE IF NOT EXISTS + CREATE INDEX IF NOT EXISTS），
  无 ALTER 既有表、无数据写入。
- 回滚 = `DROP TABLE IF EXISTS vbe44tzkgsjg_knowledge_annotation_requests; DROP INDEX IF EXISTS ...`
  （新表无业务数据依赖，删除不影响任何既有行）。
- 迁移在单事务内执行（statement 级原子）；执行前后对全部既有 app 表做 count+hash 比对，
  任一不一致即中止并报告。

## 修复设计
1. 新 migration `20261217000000_reconcile_annotation_requests.sql`：仅补 annotation_requests 表+索引
   （与 full-schema/migration 20261215000100 逐字等价）。
2. 同步：full-schema 已含该结构（补 reconciliation 注释）、.schema-sync-record.json、
   production-schema-contract.json 扩展到该表（列/索引/约束合同）、startup allowlist（新增第 7 项+
   validate）、next.config tracing、package-user-prompt-migration EXPECTED。
3. 发布防漏：合同扩展后 checkPublishDatabase（publish 预检+生产启动 fail-closed）即覆盖该表；
   缺表时阻止发布/启动。
4. ai-labels 异常隔离（代码）：GET 中审计表查询失败→降级返回 aiLabels+auditAvailable:false+failure_stage
   说明，不 500；annotationWithKnowledge 内部审计写入失败→降级跳过审计（记日志），核心模型流程继续；
   审计可查询状态（表存在性/最后 failure_stage）不静默丢失。
