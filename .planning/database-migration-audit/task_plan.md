# Task Plan: Database Migration Audit (全面排查正式环境数据库迁移机制)

## Goal
- 真实复现生产 https://aiwh.rush.zhenguanyu.com/annotate/work/773 的 AI 预标注错误
- 审计代码实际依赖的全部 vbe44tzkgsjg_ 表/列/索引/约束/触发器/视图
- 与 production main catalog 全量差异比对（不只三个报错）
- 安全新增一个 reconciliation migration（只补缺失结构，幂等 DDL，事务执行）
- 修复 ai-labels route 辅助表缺失时的异常隔离（降级记录、不阻塞核心流程、failure_stage 可查询）
- 同步 full-schema、schema contract、startup/deploy preflight fail-closed
- 生产逐项真实验证

## Constraints (安全红线)
- 凭证仅内存，不回显、不写 env 文件
- 不访问/读写 __rush_migrations
- 不修改已部署 migration、不盲跑历史迁移、不删/重建/覆盖业务数据
- 迁移只新增幂等 DDL，事务执行，前后数据 hash 比对
- 不 git add/commit/push
- 优先稳定性，暂停其他开发

## Phases
1. [in_progress] Phase 1: 建立审计基础设施（规划文档+只读巡检脚本），读取生产 catalog 全量快照
2. [pending] Phase 2: 真实复现 annotate/work/773 生产错误（服务端接口级验证）
3. [pending] Phase 3: 代码依赖 schema 审计（全表/列/索引/约束清单）与 catalog 差异比对
4. [pending] Phase 4: 编写 reconciliation migration + 同步 full-schema/合同/preflight + ai-labels 降级修复
5. [pending] Phase 5: 本地验证（tests/tsc/build/curl 8000）
6. [pending] Phase 6: 生产增量迁移执行 + 数据安全证据 + 生产逐项验证
7. [pending] Phase 7: 最终报告

## Errors Encountered
| Error | Attempt | Resolution |
|-------|---------|------------|
