# 发现

已读数据库工作流和 knowledge-extraction 历史规划。已有真实任务8 completed 提炼（3来源/3组），可用于不重新提炼的历史入库验证。历史规划显示原有68测试通过、浏览器工具不可用，仍需本轮重新检查。

人工隐藏重复按保护优先；来源允许补充但不得更改受保护内容或启用状态。所有旧知识默认人工保护，不从非标注来源认领 AI 所有权。

## 已确认实现位置
- `app/api/knowledge/route.ts`：GET 返回所有知识（含 disabled）；POST 有 create/update/set-enabled/delete。当前仅检查登录，无 admin 校验；delete 为物理删除。新增维护功能前必须统一处理这些人工写入口，不能只修改 UI。
- `lib/knowledge-extraction.ts`：collectSources 提取完整人工标注快照；start 按任务/输入 hash/版本/模型复用记录；advance 对 completed 不再取得租约，不调用提炼模型。已有 snapshot/result 可直接用于历史入库。
- `lib/knowledge-extraction-core.ts`：validateGroups 严格校验全部来源覆盖；hydrate 回填真实代表及全部来源。应复用，不让语义模型生成真实案例内容。
- `app/api/tasks/[id]/knowledge-extraction/route.ts`：已有 admin 校验、Promise params，可复用；当前没有入库 action。
- `app/_components/knowledge-extraction.tsx`：完成后只预览；现文案明确不写正式知识。
- `lib/db.ts`：已有 getClient 事务连接，运行时读取 USER_POSTGRESQL_URL；迁移脚本已有 dotenv 项目级配置优先加载方式。任何新脚本不可输出连接串。

## 最终实现
上述实现位置的描述为编码前基线。现已新增 20261214210000 migration 并执行；知识 POST 加 admin 校验，delete 改为隐藏，所有人工写由触发器保护；提炼路由已有 ingest/start/advance 完成即入库；UI 已更新。实现和验证证据见 progress.md。

## 保护与冲突的明确口径
对全量候选先判关联关系；任何相关人工/人工编辑/隐藏候选优先计 protected，不新建绕保护，允许对命中条目补真实来源；否则有矛盾或多条相关候选计 conflict 且不改知识/不补来源；单条 duplicate 只补来源；单条 similar 更新原因建议规则并留历史；全 unrelated 新建 AI 所有条目。

## 验证精度
真实历史3项入库复用验证使用真实数据库和真实存储结果，但分类器注入确定结果便于覆盖五分支；另单独真实网关不同表述语义探测通过。未把两者混称为生产真实语义入库。并发验证真实第二连接锁超时，未做高并发负载测试。全量标注/审查/评测集/评测条目/规则/AI标注/设置7表hash不变；测试写入全部rollback。

