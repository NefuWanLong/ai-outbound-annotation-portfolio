# 进度与证据

- 已创建独立三文件，保留其他已完成规划。
- 已读 /app/apps/agent/.claude/skills/rush-database-workflow/AGENTS.md；尚未操作数据库。
- 已执行新增 migration 20261214210000_knowledge_auto_maintenance.sql（唯一执行来源为文件），输出 Maintenance migration applied；随后脚本同步 full-schema 和 sync record。仅 USER_POSTGRESQL_URL 项目库，未输出凭证、未执行生产迁移。
- 服务端新增全候选逐块语义分类，严格覆盖校验，超限整事务回滚；表锁序列化人工/AI所有写入，revision 条件更新，唯一 extraction/item 日志，知识/来源/历史/日志原子事务。数据库触发器自动将人工更新/隐藏/恢复保护，旧知识默认保护；delete 改隐藏保留去重屏障。
- 提炼路由 start 命中 completed 与 advance 完成后直接自动入库；单独 ingest 复用历史，不调用提炼模型。UI 完成自动接入并展示五类计数及明细；知识页来源快照/案例计数/保护/更新时间/历史恢复。
- 真实 PostgreSQL 隔离验证通过：REAL_DB_FIVE_OUTCOMES_AND_CONCURRENT_LOCK_OK；两条连接证明人工写和并行维护锁阻塞；真实 restore API 恢复后保护；五结果跨批处理与批次重放不再分类。
- 真实历史 completed 提炼3项复用，未调用提炼模型；全部入库测试写入外层 ROLLBACK，未污染现有知识。标注/审查/评测集/评测条目/规则/AI标注/设置共7表全量 hash 前后一致（ORIGINAL_TABLE_HASHES_UNCHANGED 7）。同批3项注入相同语义判定验证1新增2重复，跨批五分支与重放验证通过。
- 真实网关不同表述语义探测输出 REAL_GATEWAY_PARAPHRASE_OK duplicate；这是合成语义探测，不是生产知识真实入库。
- 全量 tests 初次92项，调整旧需求断言后92/92；新增真实integration纳入测试后93项全通过。tsc 通过。隔离 .next-maintenance-build 构建成功，含 postbuild；构建生成tsconfig变更已移除。最后再次验收97/97 tests通过、tsc通过、隔离build含postbuild通过、diff-check通过；构建自动添加的独立输出类型路径保留于tsconfig，不影响8000开发目录。
- 浏览器：Chrome DevTools缺Chrome stable，Browser MCP无连接，不能完成交互验收。
- 8000持续curl：首页200、知识页匿名307、提炼匿名401、再次首页200。dev-server.log已读，rum-events.log不存在。
- 限制：全量匹配在事务表锁内进行，耗时期间人工写需等待；15秒锁等待后保守失败重试。每12候选分块，单块70000字符超限不截断；模型150秒超时，路由240秒预算下大库可能无法整批完成，失败不提交知识。来源补充不改知识内容或启用状态。多条相关候选保守冲突，不自动拆并多个已有记录。
