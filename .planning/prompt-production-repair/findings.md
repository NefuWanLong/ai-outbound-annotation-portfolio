# 根因、修复与证据

## 目标与真实复现
- 已 GET localhost:3000/api/projects/vbe44tzkgsjg/database：production=main/br-zesty-sora-67943eb3；test=dev/br-sweet-tui-0d7a09d1，均 Ready。
- 使用已有应用认证逻辑和数据库中真实 admin 生成短期会话，凭证仅内存；真实域名 GET 任务1–6均502。before-http.json 为原始响应。
- main 直接执行同一路由 SELECT 得 PostgreSQL 42P01：relation vbe44tzkgsjg_review_prompt_suggestions does not exist。不是模型异常，也不是证据不足。before-sql-error.json 为独立数据库证据；无法获取生产进程全量日志，不能声称已经读取生产进程异常栈。

## 为什么 ai_owned 修复后再次漏迁移
- Prompt migration 20261215000200 在 next.config.js 路由 tracing includes，但不在 lib/startup-migrations.ts 六项精确 allowlist。
- instrumentation.ts 仅调用这个 allowlist；postbuild 从同一 allowlist 打包，tracing 包含文件不等于执行 SQL。
- scripts/publish.js 原来仅安装和构建，无目标库 schema 预检；原路由把所有异常统一写成需迁移的502，掩盖具体错误。
- 先前 ai_owned 知识修复针对单一知识依赖，既无完整 Prompt 兼容合同，也无发布阻断。不能根据代码在仓库/trace 中推断 main 已迁移。
- 未查平台 __rush_migrations。审计全部30张应用前缀表，未发现该前缀下应用自有 migration ledger；不推断其他未读命名空间的账本状态。

## main 修复与完整性
- 仅事务执行原有 Prompt 建表 migration，5秒锁超时、30秒语句超时；建新独立历史表、索引、外键、RLS及权限，不运行旧知识修复，不修改业务/评测集/知识。
- 提交前对原有30张表逐一 count+全行排序MD5比较，全部与本次事务前一致。after.json 保存事务内独立结果。未修改旧 before。
- 修复后真实GET任务1–6均200 record:null，说明读取恢复且未生成，而非证据不足。
- 生成结束后再次全表核验：29/30原表保持初始hash；knowledge_extractions一表count不变而hash不同。historical-changes.json 如实记录，不能声称整个验收期间全库完全不变。Prompt代码没有该表写入路径；未读取旧行快照，不能确认并发变化来源，未回滚/覆盖该表。

## 有证据真实模型验收
- readReviewDiff 对全部6个生产任务成功；evidence-counts.json 为逐规则有效配对数量。
- 选真实任务3（非构造数据），真实 POST generate=200，再次 GET=200，记录UUID一致：7c1bf898-0020-4e99-b1bf-0aef44620649；模型 gpt-6.1-sol。
- live-generation.json 保存响应与重开结果：存在 status=suggestion、非空caseIds和完整建议Prompt；也存在经过真实模型分析后判为insufficient的非空证据结果。不是只跑无证据分支。
- 只新增建议历史，未应用/发布建议或修改任何规则。

## 代码边界与防复发
- 增加13张Prompt依赖表的已审计完整列/类型/空值/default、索引、约束合同（lib/production-schema-contract.json），只读catalog检查；实际main检查通过。
- publish 必须显式 PUBLISH_DATABASE_URL 指向已验证main host；缺失、dev目标、连接失败、schema不兼容均阻断，不自动迁移。生产启动还检查实际 USER_POSTGRESQL_URL，阻止绕过publish脚本的不兼容进程启动。
- production启动禁止旧启动迁移器执行DDL；preview开发行为不变，build不连接DB。
- Prompt SQL单独标记manual-only打包，不加入生产自动迁移allowlist。
- 路由区分not_generated、DATABASE_ERROR(503)、MODEL_FAILED(502)、EVIDENCE_WINDOW_EXCEEDED(422)，保留现有逐规则insufficient语义；数据库日志只输出安全错误码，不输出连接串。
- UI明确尚未生成与证据不足不同，切换任务清除旧结果。
- 数据库恢复已经在生产生效；本次路由/UI/发布保护代码尚未发布。真实生产验收使用的是既有部署加修复后的main，不能把本地新错误分类说成已在生产验证。
