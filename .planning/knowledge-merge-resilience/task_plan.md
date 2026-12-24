# Task Plan: Knowledge Merge Resilience (分层递归归并 + 断点续传)

## Goal
修复生产任务「51个案例标注」AI 复盘/知识提炼的最终全局归并失败：
- 查清真实失败原因（拿证据）
- 实现分层递归归并 + 检查点续传 + 有限自动重试
- 用已保存 33 批 partials 完成生产归并 + 自动去重入库 + 验证

## Constraints (安全红线)
- 不重跑 33 批全量提炼
- 不改人工标注 / 评测集 / 人工知识保护机制（knowledge_guard 触发器、ai_owned=false 行）
- 连接串仅内存使用，不打印/写盘/提交
- 不读写 __rush_migrations；不用旧 inspect-production-repair.cjs --apply
- 迁移走 migration-first；更新 full-schema.sql、.schema-sync-record.json、startup allowlist、合同
- 新增迁移后重新生成 production-schema-contract.json 并验证 checkPublishDatabase
- 只用 pnpm；NEXT_BUILD_DIR 隔离构建；不 git commit

## Phases
1. [in_progress] Phase 1: 真实排查 — 新脚本 inspect-knowledge-merge-production.cjs 读 main 任务记录、error 原文、partials 组数、旧归并输入字符数；只读确认 knowledge_processing/entries/sources/guard 触发器 + 人工知识行 hash 基线
2. [pending] Phase 2: 实现 — 迁移 20261217000000_knowledge_merge_steps.sql（merge_steps 表）；lib/knowledge-merge.ts 分层递归归并（轻量投影、单请求预算 30000、按规则分桶、严格校验、≤3 重试退避、检查点持久化）；路由/UI mergeState；测试
3. [pending] Phase 3: 本地验证 — pnpm tests / tsc --noEmit / NEXT_BUILD_DIR 隔离 build / git diff --check / curl 8000；真实网关小规模探测（回滚）
4. [pending] Phase 4: 生产修复 — dev→main 应用迁移；重新生成合同并验证；本地新代码加载 33 partials 分层归并写 main；触发自动入库；幂等验证；fingerprint 对比

## Errors Encountered
| Error | Attempt | Resolution |
|-------|---------|------------|
