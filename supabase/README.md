# 标注平台数据库发布手册

只操作项目表和项目自己的迁移记录，不读写 Rush 平台的迁移记录。
运行环境使用 USER_POSTGRESQL_URL，生产发布只接受显式 PUBLISH_DATABASE_URL（校验主机）。
两者不能互相回退。密钥由部署环境注入，不提交到 Git。

## 已有数据库第一次接入

- 先备份。运行 `pnpm db:check`（本地/预览）或 `pnpm db:check-production`（生产）只读检查。
- 基线截止 20261219000000，包含 execution_deadline 和 8 个合法执行状态。
  旧库缺字段时，先由 DBA 核对并执行对应修复脚本；已经执行过就不要再跑。
  最新基线还要求 Prompt 优化、Prompt 版本表及审计触发器。
- 运行 `pnpm db:migrate`（本地/预览）或在授权发布环境运行 `pnpm db:migrate:production`。
  历史 SQL 含清理和重建，绝不全量回放。通过结构检查后，事务内登记 verified-baseline；
  这不表示逐条执行过历史文件。基线已符合且尚无增量的库，未登记也允许只读启动。
- 空白开发库：须先有 anon、authenticated 两个角色，再运行 `pnpm db:init`。
  默认拒绝已有项目表和生产主机。初始化使用完整快照和新增列，不跑历史清理 SQL。
  用 `pnpm db:check` 验证。不要把 db:init 当升级用。

## 新增变更

1. 在 migrations 新增严格递增且唯一的 14 位版本号文件，例：
   `20261220000000_add_extra_info.sql`。不要修改已登记的文件。
2. 仅以下形式可自动执行（单条、无注释、可空、无默认值）：
   `ALTER TABLE public.vbe44tzkgsjg_sessions ADD COLUMN IF NOT EXISTS extra_info text;`
   类型仅 text、integer、bigint、boolean、timestamptz、jsonb、uuid。脚本不会直接执行原始 SQL。
3. 其他变更一律人工审核。结构变化同时更新 full-schema.sql（新库最终结构），
   涉及数据的变化要单独提供验证及回退方案。历史自动新增列不得直接删除或改型；
   需要淘汰时先规划新基线和向后兼容过渡。
4. `pnpm db:register` 从隔离内存数据库生成 migration-lock.json 和 lib/production-schema-contract.json。
   检查 diff 并与迁移一起提交。用 `pnpm db:verify-files` 验证，不连接真实数据库。
5. 在预览库先演练。人工步骤由 DBA 在目标库按序单独执行并验证，之后在相应迁移命令后加
   `--record-reviewed=文件名:完整SHA256`，按需重复。参数只登记已完成的人工操作，不执行该 SQL。
   不要在执行之前登记。若需要前置自动加列，分版本发布或由 DBA 先执行前置变更。
   数据回填效果必须另行核实，结构检查不能证明数据已回填。

## 发布

- 使用 `pnpm run publish`，不是 npm 仓库发布命令。先锁文件安装、离线检查和构建，再执行
  db:migrate:production → db:check-production，均通过才能切流。应用启动只读复检。
- Rush 若只调用 build/start，**必须在平台发布前配置上述两个数据库命令**，不能把生产密钥
  交给测试构建。build 和 start 不自动修改数据库；库未升级时，新实例拒绝启动。
- 每库记录表 public.vbe44tzkgsjg_schema_migrations 保存版本、摘要、模式、执行人和时间。
  同一数据库的迁移由事务锁串行；失败回滚该批自动操作和登记，停止发布，保留旧服务。
  已由 DBA 执行的操作不在此事务中。回退应用前核对版本兼容性，不自动删字段或删除记录。
- `.next/safe-migrations/manifest.json` 仅供审查，绝不是可直接执行的 SQL 列表。
- 本地测试：MIGRATION_TEST_URL 只接受 127.0.0.1 的本地 PostgreSQL，账号需具备建库权限。
  运行 `pnpm exec tsx --test scripts/migration-integration.test.ts`，仅创建并清理随机测试库。
