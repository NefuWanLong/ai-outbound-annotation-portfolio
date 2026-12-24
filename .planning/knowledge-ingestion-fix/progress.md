# 完成进度与验证

- 必读旧规划与数据库工作流完成；编码前建立本目录三文件。
- 浏览器两工具实际尝试：Chrome缺失、扩展未连接；明确没有浏览器点击/JS运行验收。
- 本机真实认证HTTP复现500；真实maintain捕获 Invalid semantic response，修复prompt的bigint ID协议后真实网关与SQL持久化成功HTTP200。
- 真实历史3项已保留，#49新增、#4人工保护、#50新增；没有rollback真实入库。
- 新增独立ingestion状态migration已从文件执行，同步schema/record，不动旧migration。
- 独立入库状态/错误/逐条结果及六类UI、console锚点完成。错误日志白名单脱敏。
- 重复ingest和retry实际HTTP200，结果deepEqual，知识数4->4；提炼id/input_hash/result组合hash不变；2人工全行hash不变；标注/评测/规则hash不变。knowledge_guard触发器实际存在；console认证HTTP200。
- 原rollback integration原先假设历史记录未入库，真实提交后该假设失效；修正为克隆历史payload作为rollback fixture，禁止把已提交真实知识当作可变测试fixture。
- 回归101/101通过（含新增4项：模型ID协议、completed失败入库重试不调提炼模型、独立失败状态、六计数和console链接）。回归注入用于确定失败分支，不冒充真实网关测试。
- pnpm exec tsc --noEmit通过；NEXT_BUILD_DIR=.next-ingestion-build pnpm run build含postbuild通过，最终UI修改后再次build及全量tests通过。
- dev-server.log确认原500（10513/10518）及修后真实200（10532，45秒）、重放200（亚秒）。原路由没有记录异常，故原始错误通过同真实业务函数调用捕获。最后curl8000=200，未停止预览。
- git diff --check通过；未执行git add/commit/push。生产未发布/未迁移，不能称生产已完成。
