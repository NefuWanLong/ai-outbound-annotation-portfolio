# 进度
已阅读历史 knowledge-review 规划与数据库规范，先建立独立阶段规划再实现。
已完成逐标签统一筛选、每日免审任务实际审查兼容、明确拒绝优先与无效整通保护；未改候选池、审查写入、源数据、schema、AI或知识库。
已完成默认目标及前5条、每次更早5条、展开全部、目标高亮；API移除context_range截断，传输目标之前完整历史。窗口行为测试覆盖101条非连续轮号，不按轮号误算。
最终 pnpm tests 63/63通过、0跳过，含真实PostgreSQL BEGIN READ ONLY/ROLLBACK的CTE行为用例（补标实际rejected、后续拒绝、未确认、免审、每日整通拒绝内部通过、无效整通、草稿待审、TTS混合过滤）。原API测试mock仅验证鉴权/查询传参，不冒充真实端到端。
NEXT_BUILD_DIR=.next-review-fix pnpm run build成功，TypeScript通过；postbuild仅打包迁移未执行。构建自动增加tsconfig隔离目录类型引用。
真实数据库只读核验任务2为2条/1通，任务3为32条/2通，逐标签证据详见findings。
.gitignore已覆盖*.log、/.next-*/；dev-server.log 7660起读到正常200；rum-events.log不存在。curl8000首页构建前后均200，匿名复盘401，服务保持运行。git diff --check通过，未add/commit/push。
浏览器两种工具均尝试：Chrome缺可执行文件，Browser MCP未连接；未宣称交互验收通过。真实无效通话样本不存在，仅只读构造验证。
