# 执行与验收

1. 已建立独立规划，GET项目数据库接口确认main/dev。
2. 已真实认证复现生产6个GET均502，独立SQL确认42P01缺表；审计原有30张应用表的列、索引、约束与数据hash。
3. 已安全事务应用原Prompt migration，提交前全部原有表hash/count保持一致；修复后6个生产GET均200。
4. 已使用真实任务3配对人工/AI证据调用真实模型gpt-6.1-sol，POST200、重开GET200、记录id相同；有真实suggestion而非只走无证据分支。
5. 已增加只读完整依赖schema合同、显式main目标发布检查、生产启动fail-closed检查；production不自动迁移。已验证真实main通过，缺目标检查实际exit1阻断。
6. 已修复接口错误分类及UI未生成状态，manual-only打包Prompt SQL。
7. 最终pnpm tests：122通过、0失败；pnpm exec tsc --noEmit：通过（空日志）；NEXT_BUILD_DIR=.next-prompt-production-repair pnpm build：通过，postbuild成功；git diff --check通过。最终隔离构建自动补充tsconfig对应生成类型路径，保留该构建配置变更，未覆盖其他配置。
8. 8000仍运行，GET首页HTTP200；未停止服务，未git提交，未发布代码。

日志：/tmp/prompt-repair-tests.log、/tmp/prompt-repair-types.log、/tmp/prompt-repair-build.log。已查dev-server.log，包含历史本地任务13的502/200混合记录，不等于当前生产进程日志，不用于虚报生产无异常。

## 限制与异常（不隐藏）
- 迁移事务内历史30表全部hash不变；整个模型验收期最终全库hash不是全相同：knowledge_extractions一行内容hash发生变化，其他29表不变。记录于historical-integrity.json、historical-changes.json。未修改/回滚该表，也无法从只有hash的before确定变化来源；禁止声称长期全库完全不变。
- 没有获取生产进程异常堆栈，缺表根因依据真实认证HTTP+main独立SQL+迁移后HTTP恢复。
- 本次新代码未发布；main恢复已生效。真实验收为生产HTTP生成/保存/再次读取，不是浏览器可视化交互验收。
- 未读写平台__rush_migrations，未修改dev数据；没有应用任何模型建议，没有删除数据或修改评测集/知识。
