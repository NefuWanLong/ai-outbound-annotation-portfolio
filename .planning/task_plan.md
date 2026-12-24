# 本轮续接核验（以磁盘为准）
- [completed] 初始git干净，核心生命周期与20261219000000迁移已存在，未重复插入或覆盖迁移。
- [completed] 补修保存期限使用clock_timestamp（now固定于事务开始）、COMMIT前再检查取消、评分与审计返回后检查取消。
- [completed] 新增失败drain、真实限流取消、完成UPDATE后取消回滚离线用例；54/54安全定向回归与tsc通过。
- [completed] 隔离.next-761-verify构建通过；tsconfig无变；8000=200、diff-check通过；已读dev6350–6410，workspace无RUM日志。
- [limitations] schema源码hash与同步元数据吻合；这不是数据库已应用证明。现有迁移未执行，仍不在启动白名单；不连接业务库、不真实AI、不部署/提交/推送/改env。生产761根因及历史建议归属未证，持久worker不在本轮实现。

# 当前唯一任务：预标注知识核心生命周期修复
- [completed] 源码审计候选/评分/网关/批处理/save；生产匿名307/401，无761根因实证。
- [completed] 先记录方案再实现阶段、评分并发2、270秒硬期限/取消、严格审计及事务完成语义；新增迁移未执行，历史不回填。
- [completed] 离线15/15、tsc、隔离build、撤回tsconfig自动include、diff-check及8000=200；dev最新6160–6204持续200，workspace无RUM日志。
- [remaining] 未执行迁移/生产发布/真实PG与模型端到端；未实现独立持久worker/断点评分恢复及单次建议request_id归属。过期是可信deadline的GET投影，非后台持久回收；旧记录无deadline仅stale。新迁移需有权限按migration文件先应用，不在启动allowlist中，不能仅发布代码。
- 边界：不连接业务库/旧集成测试，不生产写入、不发布、不git提交、不改env；需DDL时migration-first。

# 最新唯一任务：最近一次知识调用展示收尾
- [completed] 核对磁盘覆盖语义与刷新，无需重复业务实现；定位旧maintenance历史fixture断言与指纹去重冲突，隔离测试入口。
- [completed] 定向8/8、安全全量177通过/1跳过/0失败（另排除1只读PG）；tsc、日志最新5800–5861及8000=200。
- [completed] 最后隔离NEXT_BUILD_DIR=.next-761-verify build通过，tsconfig无变化；postbuild仅打包迁移未执行。
- [limitations] 两浏览器MCP不可用，无rum-events.log；真实隔离PG集成测试未执行，旧fixture需重写，不宣称全量179全部通过。
- 边界：不扩大生产preparing任务，不连接业务库，不发布、不git提交、不迁移admin路由。

# 当前任务：生产761 preparing与请求归属调查
- [completed] 先生产只读HTTP/browser再源码：生产307/API401，两浏览器不可用；未获生产鉴权证据。
- [partial] 修复stale判读与request分组UI；确认知识模块实际拼接路径。未改写历史统计/人工，未伪造完成。
- [completed] 定向7/7、tsc、隔离build、最新dev日志与8000=200。不手动提交推送。
- [blocked] 生产根因、3建议request归属、历史统计修复与持久任务机制未完成；需合法生产只读证据，不能将源码与mock当生产验收。

# 当前任务：真实调用组装预览（2026-12-15）
- [completed] 读取三规划、实际调用/会话schema；当前未注册planning技能，workspace无SKILL.md。
- [completed] 共享排名pair与精确分批，真实已保存规则/自定义模拟或真实会话ID，显式pending_scoring、分离ranking与blocked annotation、来源版本、0调用与片段徽标。
- [completed] 定向9/9、TypeScript及隔离build通过；撤回构建自动tsconfig改动。
- [limitations] 全套173项172通过，maintenance真实PG rollback测试失败（0 != 1）。误将pnpm tests当纯离线执行，实际包含真实PG rollback测试，已停止；不宣称零数据库交互。未部署、提交或真实模型调用。未做浏览器登录验收。
- [remaining] 不实现评分执行/历史审计引用复用；最终知识模块明确待评分。已有会话通过会话池查询ID，未内嵌搜索选择器；其他流程仅片段示例。

# 当前任务：规则与Prompt配置（批准计划 dapper-weaving-meerkat）
- [in_progress] 读取技能及数据库规范；逐调用审计最新实现。
- [pending] migration-first配置、不可变版本、可信管理员与并发服务。
- [pending] 默认字节一致注册表、请求快照及真实业务调用接入。
- [pending] 原规则页三Tab流程与右面板，完整保留规则管理。
- [pending] 离线测试、fixture浏览器、开发迁移权限核实、日志及隔离构建。
- 边界：不真实AI、不生产业务写入、不部署、不git add/commit/push、不读取打印secret。

# 当前任务：知识页面纯展示整理（2026-12-15）
- [completed] 审计 console rewrite、完整无分页 entries，保留 API/业务/prompt/RUM。
- [completed] 七点展示调整，专属CSS及知识页布局路径门控，其他路由行为不变。
- [completed] 五宽度真实组件SSR fixture浏览器几何通过；健康200、隔离build通过、撤回tsconfig include、diff-check通过。
- [limitations] 匿名知识页307，未登录真实业务交互未验收；workspace无rum-events.log；dev日志有编辑期间CSS尚未创建的编译错误，最终隔离构建与首页200。不提交部署/真实AI/写库。

# 当前任务：任务列表 UI grid（2026-12-15）
- [completed] 审计任务页及容器；尝试两MCP及安装本机Chromium读取生产。
- [completed] 仅调整列表布局、列宽、换行和16px箭头，保留业务。
- [completed] 五宽度真实header JSX合成压力样例浏览器几何验收；日志/8000/隔离build/撤回tsconfig/diff-check。
- [blocked] 生产页面登录跳转、API401，六条真实任务及1123～1127/1116～1120真实长度未获取；不得宣称生产验收完成。
- 不提交、部署、触发AI或编辑生产数据；证据保存在临时目录。

# 当前任务：知识提炼横向交互流程（2026-12-15）
- [completed] 阅读批准计划、三规划和当前组件；仅展示层，保留 act/ingest/effects 业务行为与全部规则、来源及结果。
- [completed] 六处默认收起规则、真实共享归并状态及明确新轮/断点重试；新增纯映射与真实组件 SSR 离线测试。
- [completed] 定向62/62离线测试，8000=200，隔离 build通过，读回并撤回 tsconfig 自动追加；diff-check通过。
- [limitations] Chrome缺失、Browser MCP无连接，窄屏/键盘浏览器实测未完成；workspace无rum-events.log。dev日志包含编辑过程中临时JSX未闭合报错，完成后服务200且最终编译通过。
- 边界：不改 lib/API，不真实 AI/业务库，不提交或部署。

# 当前任务：最终归并规则指纹优先
- [completed] 审计 extraction/core/maintenance/UI/tests，设计有界疑似候选与版本检查点。
- [completed] 实现确定性归并、仅疑似AI、逐步保存及安全分类错误，补函数级离线测试和UI。
- [completed] 57/57定向离线测试，读取dev日志61770–61804、8000=200、workspace无rum-events.log；隔离pnpm run build通过并读回撤回tsconfig自动修改；更新三规划。
- [production-unverified] 未部署/真实AI/业务DB/浏览器端到端；发布排空旧请求，避免旧代码消费v2检查点。文本筛选启发式可能漏改写，本地扫描/整体JSONB写入及逐摘要HTTP次数未生产性能验证。
- 边界：不真实AI/业务数据库/迁移/部署/git提交；生产未验证。

# 当前任务：人工有效标注与拒绝规则正例（2026-12-15）
- [completed] 审计 annotations/AI反馈/review/submitted、候选有效性及 schema，明确证据与状态。
- [completed] 扩展提取/core/maintenance/API/UI，类型与规则隔离、来源追溯、历史兼容及保护。
- [completed] 最终63/63定向离线mock通过；日志已读、curl8000=200、workspace无rum-events.log；隔离pnpm run build通过并撤回自动tsconfig修改。
- [production-unverified] 无真实AI/PG/浏览器或生产验收；无DDL。发布前排空旧提取请求，旧代码不支持positive类型；历史跨规则集合结果严格拒绝，需新轮，不静默改变旧证据。
- 边界：禁止真实AI、业务数据库连接/写入、历史migration修改、git add/commit/push；生产语义无证据明确记录。

# 当前任务：原始批次并发2与反例仅记录事实
- [completed] 审计提炼/core/maintenance/API/UI/schema及离线mock；按批号独立持久化，保留租约及顺序归并/入库。
- [completed] 取消新反例suggestion生成/校验/落库依赖，兼容历史且保护人工字段、完整来源。
- [completed] 43/43离线回归，读取dev日志/8000=200，隔离build通过并撤回tsconfig自动变化；workspace无rum-events.log。
- [production-unverified] 未真实AI/PG/浏览器及生产验收；需发布，无DDL。发布需旧请求排空，避免旧版本按数组长度处理新null槽位。进程中断后已落盘成功项保留，未落盘项按未完成重试。
- 边界：不真实AI、不连接/写业务库、不改历史migration、不git add/commit/push；42000/80000及仅疑似AI不变。

# 当前任务：规则指纹优先、仅疑似项 AI 去重（2026-12-15）
- [completed] 审计 maintenance/core/UI/离线测试；设计保守指纹与有限候选筛选。
- [completed] 实现零AI确定重复/明显新项、候选AI与保护/提交重验，更新UI及函数级mock测试。
- [completed] 40/40定向离线测试、dev日志/8000=200、最终隔离pnpm run build通过，已撤回tsconfig自动修改；workspace无rum-events.log。
- [production-unverified] 需发布代码，无新增迁移；未真实AI/业务DB/浏览器链路验收。相似度可能漏掉完全改写，超过8疑似项失败需人工复核；本地全库扫描及历史summary查询规模性能未生产验证。
- 边界：不真实AI、不写业务DB、不改历史migration、不git add/commit/push；保留短事务及同项重试。

# 当前任务：每次 AI 提炼独立新轮（2026-12-15）
- [completed] 阅读 core/UI/测试/schema，确认 hash 类型与新轮隔离方案。
- [completed] start 每次插入新记录、保留历史；UI 明确新轮与当前轮恢复语义，更新离线回归。
- [completed] 15/15定向离线测试通过，dev日志60000附近200、8000=200；workspace无rum-events.log。最终隔离 pnpm run build 通过，自动 tsconfig 变化已撤回。
- [production-unverified] 未部署、未真实 AI/数据库或登录浏览器验收；发布后需授权验证两次点击为不同记录且0完成批次、同轮恢复与入库保护。
- 边界：不真实 AI、不写业务数据库、不改历史 migration、不 git add/commit/push；生产发布后授权验收。

# 本轮任务：知识提炼断点恢复与最终归并（2026-12-15）
- [completed] 审计 core/service/maintenance/API/UI 与测试，确认重试和字符边界现状。
- [completed] 最小修复成功批次/归并检查点复用、仅失败步骤重试及页面恢复；分层归并不丢来源，复用现有JSONB无需迁移。
- [completed] 28/28定向mock回归（大批次、失败恢复、结果复用、字符边界、入库已提交项跳过）、日志、健康200、隔离构建通过并撤回自动 tsconfig 改动。
- [production-unverified] 未真实AI/数据库/浏览器端到端验收；发布需旧请求退出，授权核验失败记录恢复及保护行为。不宣称线上已恢复。
- 边界：不运行真实 AI、不写业务数据、不修改人工标注或保护机制、不改历史迁移、不 git add/commit/push；生产验收另行授权。

# 当前任务：提取后24条入库55P03与耗时（2026-12-15）
- [completed] 入库SQL及锁代码审计；生产响应401，未取得生产锁现场（限制明确记录）。
- [completed] 模型等待移出事务、单项短事务及候选重验，新增回归；不增加超时重试、不重跑AI、不写生产数据。
- [completed] 日志、localhost:8000=200、完整测试123/123及新增定向5/5，最终隔离pnpm run build通过。
- [blocked-production] 无已鉴权生产响应及锁现场；需重新发布后授权只读核验，不宣称24条已恢复入库。
- 保留历史规划；不修改已部署migration，不执行破坏性SQL，不git提交。

# 知识弹窗
Phase 1 草稿隔离 complete
Phase 2 延迟校验 complete
Phase 3 回归构建 complete

# 多轮知识
Phase 1 迁移与接口 complete
Phase 2 表单与列表 complete
Phase 3 测试构建 complete

# 正例扩展
Phase 1 兼容接口 complete
Phase 2 编辑、展示与筛选 complete
Phase 3 回归与构建 complete

# 知识库正反例
Phase 1 数据兼容与接口 complete
Phase 2 表单与列表 complete
Phase 3 AI 隔离与回归构建 complete（55/55，build 通过）

# 历史：标注与评测集 user prompt 展示及全字段导出

## 2026-12-11 当前任务：简化版知识库（已完成）
- [completed] 迁移/白名单/API/页面/导航/AI prompt 注入/测试/构建/API 实测全部完成；53/53 tests、tsc 干净、隔离构建过、真实 API 七场景验证。详见 progress.md。

## 2026-12-11 当前计划（覆盖以下历史待办）
- [completed] 核对真实 labels endpoint、workbench、evalset 与导出实现。
- [completed] 安全可选列读取、折叠 prompt 展示与过期 item 防护；保持轮次及筛选。
- [completed] Copy YAML 保留统一导出路由并补失败保护，完整 YAML/CSV prompt；独立导出回归测试。
- [completed] pnpm tests 34/34、types、隔离 build、8000=200/日志检查。
- [limitations] 无真实浏览器/登录态/数据库验收；workspace 未发现独立 RUM 日志。
- 边界：不连接数据库、不写库/迁移/部署，不改上传基础设施/RUM，不 git add/commit/push。历史任务不执行。

# 历史：安全启动单迁移及独立 prompt 补空上传

## 2026-12-11 续接复核（本节为最新结论）
- [completed] 重读三规划并逐项核验 startup、独立上传 service/route、四表头测试；未发现需修改的明显实现问题。
- [completed] 本轮 pnpm tests 28/28、tsc --noEmit --incremental false、git diff --check 通过；均非真实库验收。
- [completed] 当前项目 dev-server.log 已定位，读取最新运行段；首页 GET 200、匿名 /admin/data 307、/api/import/csv 401。
- [blocked] 无当前数据库注入到 preview/test 的权威映射。template.json 测试模板名不代表运行库；saber.yml 测试构建文案也无数据库绑定；lib/db.ts 仅消费 USER_POSTGRESQL_URL，无环境身份校验。
- [not_executed] 未连接任何数据库、未运行迁移、未真实上传附件；四类统计/前后会话数/值核验/第二次 updated=0 均仍无真实库证据。
- [partial] /workspace 与 /tmp 未发现独立 RUM 日志；不宣称浏览器或 RUM 验收通过。未读取秘密或绕过 env 限制、未调用 database metadata API、未部署或 git 提交。

- [completed] 审查启动、打包与上传；当前无权威 test/dev 注入标记。
- [completed] 固定 user_prompt 单文件启动迁移，严格 SQL 校验、安全失败日志、产物源SQL trace。
- [completed] 独立仅补 prompt 模式、分钟字符串匹配、500行事务与锁、分类和完整未匹配列表。
- [blocked] test/dev 身份无法明确确认，实际附件两次验收未写入、未清空，不冒充已完成。
- [completed] targeted4/4、full28/28、tsc、隔离 build、diff-check、8000=200。
- [partial] Read已定位日志但其为历史agent日志；当前应用dev/RUM最新日志未定位，无法完整验收。
- 禁止平台 database API、工作区连接生产、恢复认证、其它DDL/迁移/init/repair、部署、git add/commit/push；CSV精确ignore。

# 历史：生产 CSV user_prompt 仅补空（2026-12-11）
- [completed] 读取 planning skill、数据库 AGENTS 与三规划。Skill 调用未注册，已直接读取正规技能文件。
- [completed] 完整解析 3998 条、12 列、非空 prompt 3998；用户ID+接通时间 3998 唯一键，重复/冲突均0；附件已单文件忽略，未跟踪。
- [completed] 正规平台 GET HTTP200，明确 production/main 与 test/dev 分离；仅使用返回的生产连接作内存中正规连接尝试，未回显/落盘凭据。
- [blocked] 生产 pg.connect 失败，DatabaseError SQLSTATE XX000；连接未建立，未执行列查询/业务SQL，无法验证列存在、线上匹配及非空冲突。
- [not_executed] 完整生产 dryrun、事务内数量/hash不变量、条件 UPDATE rowCount及复验均未执行；严格停止生产写入，不以dev替代。
- 统计说明：接通时间全部为 %Y/%m/%d %H:%M，非ISO格式不等于非法时间。初次ISO检测3998不兼容，已用真实格式逐条复验3998通过。
- 正规API代码要求有效LDAP会话；没有获取或伪造会话，也不调用会新增数据的通用导入接口。
- 边界：禁止 INSERT/DELETE/DDL、迁移/init/repair、修改 turns/labels/tasks/evalsets、部署及 git add/commit/push；dev 绝不替代生产。

# 历史归档：统计取消批次维度，只展示总采纳/未采纳/修改/漏标（2026-12-10，覆盖上方删除知识库任务，后者已完成）

- [completed] 读取 planning skill 与现有统计实现（lib/ai-stats.ts、lib/ai-batch-stats.ts、/api/ai-stats、ai-review 页 AiStatsPanel、lib/prompt-optimizer.ts 五类反馈口径）。
- [completed] 后端：/api/ai-stats 去掉 batchId 维度，统一走全局统计（ai_labels 全量，移除 legacy/unbatched 分支）；overview 增加 modified（采纳且同轮人工内容有差异，SQL 与 prompt-optimizer 口径一致）；删除 lib/ai-batch-stats.ts。
- [completed] 前端：ai-review 页移除批次选择器/批次进度行/取消批次按钮/URL batchId 同步；统计面板改为「采纳/未采纳/修改/漏标」四指标+审查达标率+覆盖面；tasks 页「持久统计」链接改「查看统计」。
- [completed] 测试：ai-batches.test.ts 移除按批次统计用例，新增全局统计（含 modified、无批次过滤断言）与路由/模块移除断言。
- [completed] 验证：tsc 通过；pnpm tests 24/24；隔离 build 成功；真实库实测 API 200（采纳33/未采纳9/修改0/漏标0）；修复两个真实 SQL 类型 bug；dev 日志无新增错误；curl 8000=200。批次运行/取消等其余功能不动。
- 边界：不删数据库表/迁移（批次表保留，仅统计 UI/API 不再使用）；不动任务管理里的批次运行入口（用户只说统计）；不 git 提交。

# 上一任务归档：彻底删除知识库（已完成）

- [completed] 阅读 planning skill、三规划及数据库工作规范；用户已确认直接实施，无需再审批。
- [completed] 全面审查 knowledge 引用，区分专属文件与共享模块；app/lib 无知识引用，保留共享优化器及其表/配置。
- [completed] 删除知识库页面/API/lib/repair/侧栏及专属修复脚本/旧测试；共享流程仅去知识依赖；重启旧dev进程后停止内存 worker。
- [completed] 新增唯一20261211120000删除迁移，无CASCADE、历史迁移未改；full-schema/sync同步。正规db:init仅执行新增文件，test COMMIT并只读验证。
- [completed] 日志忽略补*.log.*；25/25测试、tsc、隔离build、diff-check通过；8000首页200。已读重启前后dev日志，RUM在workspace/tmp不存在。
- [blocked-production] 平台正规生产连接XX000，未执行生产迁移。先发布无知识依赖代码，再定向执行新增contract文件；不能回滚到依赖旧表版本。
- 错误记录：首次rm命中交互别名未删除，改command rm -f明确列表；首次build因dev残留3份已删路由生成类型失败，仅删除对应生成文件后复验通过；一次Edit先读校验失败后补Read；生产探针Node内联!被shell转义，改显式undefined判断后取得XX000。
- 边界：不修改其他模块核心行为；保留共享 prompt optimizer；不触碰图片/用户文件；不 git add/commit/push；不输出凭据，不重放历史迁移。

# 历史归档：离线评测集标注工具（非待办）

## 当前唯一任务：知识库无损补列（覆盖全部历史删除/重建待办）
- [completed] 读取 skill、三规划、截图；数据库状态GET、test只读14列验证、生产401/合法直连XX000；无生产元数据验证。
- [completed] migration-first新增仅缺列迁移，保留现有主键/数据；安全入口精确单文件白名单，旧迁移不改/不重放。
- [completed] 5/5回归，隔离pnpm build、diff-check、最新日志及curl8000=200；保留旧worker缺表证据。
- [blocked-production] 未执行数据库写入；生产连接不可用、无已鉴权会话。需合法生产诊断与定向执行后再验收，不能宣称已修好。
- 禁止 git add/commit/push、输出凭据、绕鉴权、修改其它模块。

## 当前唯一任务：sessions.user_prompt 生产缺列兼容（覆盖以下历史待办）
- [completed] 审计读取/导入/迁移打包发布链；已有新增列迁移原样保留，未执行数据库写入、旧知识库迁移或 repair。
- [completed] 缺列读取兼容、导入明确拒绝、原子补空与实际 rowCount、数据管理加载错误及重试。
- [completed] 7项新增回归、tsc、隔离 build、产物单迁移 manifest、8000=200；全套63项61通过2项既有知识库失败（不越界修复），生产匿名401无法认证验证；dev知识库缺表，RUM日志未找到。
- [pending-production] 由有权限操作者通过生产数据库正规面板仅执行 20261211030000_add_sessions_user_prompt.sql；发布兼容代码后认证只读验收。不宣称生产已恢复。
- 禁止读取凭证、绕鉴权、生产/业务测试写入、修改已部署迁移、git add/commit/push。预览不是生产恢复证据。

## 当前唯一任务：预览四错误取证（2026-12-10，本节覆盖历史任务）
- [completed] 检查最新 dev/RUM 日志、Next 配置、启动脚本、进程/内存及构建隔离。
- [completed] curl 8000 HTML及7资源全200；旧HMR两个404、旧CSS200；执行3000 page-health：首页通过、受保护标注页307无法判定。
- [completed] pnpm exec tsc --noEmit --incremental false通过；8000最终200；只更新规划，不伪造代码修复、不build。
- [limitations] Promise登录态未复现；知识库缺表503另存，禁止本轮数据库操作。不能声称四错误全解决或完整浏览器水合通过。
- [errors] 混合Bash日志尾命令被hook阻止，改Grep计数定位+Read；一次curl管道HTML提取为空，改subprocess curl成功；cgroup v2 memory.events不存在，改v1 memory.failcnt=0。
- 禁止数据库操作、凭证访问、绕鉴权、git 提交、删除监控、吞 Promise 或全局网络 patch；不在 dev 目录 build。

## 当前任务：知识库整体重建（纯人工案例库，2026-12-11，覆盖下文所有知识库历史决策）
- 需求（用户原话）：「把现在的这个知识库给删除了，清理好所有残余内容，然后重新设计一个相同的，去除掉sop，而且暂时也不重新跑历史case」；案例语义锚点（用户纠正）：**goodcase 与 badcase 都针对被评测的 AI 外呼模型**。
- 已确认 7 项决策：①旧数据直接删除不备份 ②knowledge-migrate 修复通道一并删除 ③保留极简查库布尔开关（settings，默认开）④保留存疑状态 active/disputed/disabled + 存疑 tab ⑤SOP 全部移除（触发器/worker/提案/自动改写 prompt/三模型配置/处理任务/处理日志/历史导入/prompt_optimizations/死代码）⑥结构化字段：共用「用户话语+外呼AI回复+判定说明」，badcase 额外问题标签多选+严重程度+可选正确回复参考；去掉 unclassified；旧数据不迁移 ⑦规则可选（单选下拉）+问题标签多选；页面按规则/标签筛选；查库标签命中加权。
- [completed] 读取全部现有代码（lib/API/页面/脚本/表结构）与规划文档。
- [in_progress] 更新 .planning 三文档。
- [pending] 新增迁移 20261211100000_rebuild_knowledge_library.sql：DROP 业务表上 3 个触发器 + DROP 8 张旧表 + DROP 4 个旧函数 + DELETE 旧设置键 + CREATE 新 knowledge 表/索引 + 播种 knowledge_lookup_enabled=true；同步 full-schema.sql 与 .schema-sync-record.json。
- [pending] 重写 lib/knowledge.ts（纯 CRUD + 检索 + 开关），删除 knowledge-management/qa/case-type/snapshots/prompt-optimizer。
- [pending] 重写 /api/knowledge（GET 列表/筛选 + POST create/update/delete/set-status/set-lookup-enabled/clear-all），删除 knowledge-migrate、prompt-optimize、prompt-optimizer-config、task-items/[id]/prompt-optimize 路由与 knowledge-repair 组件。
- [pending] 重写 /console/knowledge 页面（案例库/存疑库/设置 + 新建/编辑弹窗），删除 knowledge-detail/manual-faq。
- [pending] 清理集成点：instrumentation worker、package.json prebuild、lib/db TABLES.promptOptimizations、custom-tags UPDATE prompt_optimizations、ai-queue knowledgeStatus、ai-review KnowledgeModelSettings、tasks/rules 旧优化器死代码；ai-labels 查库调用适配新 API（保留行为）。
- [pending] 脚本与测试：删除 gen-migrations-bundle/migrate-reconcile/replay-migrations-check 与 bundle.json；重写 db-schema-check；删旧测试、新增 knowledge.test.ts。
- [pending] 预览库执行迁移 + pnpm tests + 隔离 build + 日志检查 + curl 验证；如实记录生产未执行。
- 边界：不改旧迁移文件；不动 __rush_migrations；不 git add/commit/push；不写 .env.local；生产库迁移未执行（对内项目发布可能不自动迁移，需用户在发布后确认）。

## 上一任务：导入升级「存在即补 user_prompt 字段」（方案三，2026-12-11）
- 需求：数据管理已上传数据需增加 userprompt 字段，但不允许删除重传（已标注数据不能动）。方案三 = 导入 API 升级：session_key 已存在时，仅当 CSV 带非空 userprompt 且库中该列为空时补写，绝不覆盖、绝不碰 turns/标注；新增 updated 计数。
- [completed] 迁移：20261211030000_add_sessions_user_prompt.sql（幂等 ADD COLUMN IF NOT EXISTS user_prompt TEXT）经正规 db:init --migration 在 dev 库 COMMIT；full-schema.sql sessions 定义同步。
- [completed] 导入链路：lib/parse.ts（CsvCallRecord.userPrompt + HEADER_MAP 兼容 userprompt/userpromt 表头）；import/csv route（exists 分支改为「补空则 UPDATE user_prompt、已填或 CSV 无值则跳过」，updated 计数入 progress/done 事件，INSERT 13→14 列含 user_prompt）；app/admin/data/page.tsx 进度条/toast/importResult 展示「补充 N 条」。
- [completed] 导出链路：sessions/export route 表头第 11 列插入 userprompt（12 列），SELECT s.user_prompt，行映射对应，导出文件可直接回导且已填值不会被覆盖。
- [completed] 自检：npx tsc --noEmit 通过；curl 实测 5 场景全过——①存在且库空+CSV 有值 → updated=1 值写入、turns=17/labels 不动；②再传不同值 → skippedExists=1 updated=0 值保持旧值（不覆盖）；③导出文件回导（12 列含已填 userprompt）→ skippedExists=1 updated=0；④新行带 userprompt → imported=1 两轮次写入；⑤测试后全部清理还原（1037 条 filled=0）。dev 日志：6 个测试请求全部 200；唯一一条 JSON SyntaxError 为改动前 HMR 期间 /admin/rules 一次性错误（日志行 48763 早于本次请求 48961+），与本链路无关，其后该页恢复 200。
- [limitations] 未浏览器视觉验收（历史惯例）；生产库未执行迁移（需随发布）；表头兼容 userpromt 拼写系为用户原始写法兜底。

## 历史任务：数据管理「下载数据」（2026-12-10）
- [completed] 需求：数据管理页增加下载功能，点击下载数据，下载字段与导入 CSV 口径完全一致（用户ID,机器人ID,leads来源Id,leads来源,接通时间,通话时长,加微状态,转化状态,转化时间,录音文件地址,通话记录）。
- [completed] 实现：新增 GET /api/sessions/export（ids=勾选行 优先、上限 500；否则 keyword 全量筛选，复用列表 ILIKE 口径；LEFT JOIN LATERAL 聚合 turns 重建「编号轮次」通话记录文本，wait 还原 <WAIT{n}>；BOM+esc 转义+附件头 sessions_时间戳.csv）；数据管理页会话池工具栏新增「下载数据」按钮（勾选→ids / 搜索→keyword / 否则全量；Blob 下载+toast）。
- [completed] 验证：npx tsc --noEmit 通过（修复一处 flags 类型后复验通过）；curl 实测全量/ids/keyword/空结果守卫均正确（表头 11 列与导入口径逐字一致、<WAIT> 还原、空结果 404 JSON）；round-trip 回导实测：导出 1037 条经真实导入 API 解析 0 错误、全部「已存在跳过」imported=0，证明导出文件可直接回导且未产生真实写入；dev 日志导出请求 200 无错误。
- [limitations] 未浏览器视觉验收（历史惯例：Chrome 缺失/Browser MCP 无连接）；回导验证走的去重跳过路径（未验证「删除后重导」全量写回，避免真实业务写入）；导出未含自上传音频字段（导入口径本身无此列）。

## 本次唯一任务：线上知识库故障（生产迁移落地路径，2026-12-10）
- [completed] 取证：14:43 生产发布成功（晚于14:05最后迁移提交d0a9b37）；发布阶段含「远端账本⊆产物文件集」迁移校验，30个迁移文件全部在产物中。14:47/14:55 两次提交仅截图（用户报障对话），线上代码已含知识库逻辑。
- [completed] 迁移链审计：30个文件全部幂等安全（CREATE IF NOT EXISTS全覆盖、DROP带IF EXISTS、180000条件化重建、220000仅UPDATE修复、010000仅DISABLE TRIGGER）；代码全部 ON CONFLICT 依赖的唯一约束均由迁移建立（jobs.task_item_id UNIQUE、knowledge UNIQUE(task_item_id,turn_index)、manual_faq_key/manual_faq_job、批次表UNIQUE），无需新增保障迁移。
- [completed] 测试库收敛证据：db-schema-check --ai-batches 全PASS（5张批次表+2触发器+视图探针）；生产库无旧表残留问题（旧表是测试库直接SQL执行产生，生产从未被直接执行）。
- [completed] 验证：pnpm tests 48/48、隔离build、8000存活、dev日志无错误。
- [pending-user] 生产落地唯一可行路径 = 平台重新发布（我无生产库凭证，database-migrate workflow 不存在，历史三次尝试失败）。发布成功后验证：登录→知识库页加载正常→批量AI预标注跑一批→统计批次出现。
- [critical-evidence] 用户14:47截图报障「线上知识库有问题」但14:43发布已成功——存在两种可能：①截图早于14:43发布生效；②发布迁移阶段未实际应用SQL。下次发布后必须立刻登录验证知识库页，若仍报错需从浏览器 Network 处获取 /api/knowledge 真实响应原文带回。

## 历史任务：停用周版本专用数据库 checkpoint
- [completed] 代码/SQL及test库核查：两checkpoint触发器仅写周版本表，无现行消费者；旧snapshot函数独立，未动。
- [completed] 新增20261211010000 migration，仅DISABLE两触发器；同步full-schema/sync。正规db:init COMMIT，诊断确认两者D，历史195 checkpoints/1 snapshot前后不变。
- [completed] pnpm tests 48/48、隔离build、diff-check通过；8000首页200/知识页307/API401。读取dev40700附近均正常200；/workspace无rum-events.log，无法读取。生产未执行，发布需确认目标库应用迁移。不 git add/commit/push、不改旧手动优化器。
- 指定 planning skill 文件不存在，沿用已有 .planning；已读数据库 AGENTS。本轮允许上述定向 DDL，覆盖下文旧禁DDL约束。

## 历史：AI 预标注统计独立批次（2026-12-10）
- [completed] 核查真实统计、保存、反馈/审查和两个批量入口；设计独立运行快照与精确建议反馈关联，不改知识闭环。
- [completed] migration-first 新增批次/运行快照/关联，权限/范围/幂等及失败/中断状态；同步full-schema/sync，正规db:init当前test库COMMIT并只读核查。
- [completed] 两入口创建持久批次、并发4及防重复；统计默认最新、批次选择及历史未分批，兼容无batch查询和单次运行。
- [completed] 新增12项自动测试，最终47/47通过；隔离build完整通过；curl8000与dev最新日志检查完成，rum日志未发现及未浏览器验收如实记录。生产库未执行。
- 边界：不真实AI/业务重跑、不写env、不绕拦截、不提交；生产与浏览器验证如实记录。以下旧需求仅为历史。


## 最新唯一需求：取消周版本和整个回滚需求（覆盖下文所有旧决策）
- [completed] 移除知识页周卡、scope/snapshots获取和状态，改历史导入tab并清理回滚文案；API rollback返回410且不查询snapshot，后台停止weeklySnapshots及应用层checkpoint写入，历史模块无功能导出。
- [completed] 保留generation并发隔离、管理员审计、自动优化、隐藏隔离、FAQ、进度、来源、历史导入；移除旧恢复要求，增加410/GET无snapshot/无周任务测试。
- [completed] pnpm tests 35/35、NEXT_BUILD_DIR=.next-verify pnpm run build、diff-check通过；curl8000首页200、知识页307、匿名API401；读取近期dev日志，RUM日志缺失。
- [limitation] 历史数据库checkpoint触发器保留，不执行DDL，已安装触发器仍可能写入；本轮仅取消应用层主动checkpoint。未真实AI/导入/PG并发或浏览器交互验收。
- 禁止修改/删除已有supabase/migrations与fullschema历史结构，不执行DDL、真实AI/导入、env写入或git提交。旧任务仅为历史，不重复执行。

## 本次截图：来源证据阅读与分页
- [completed] 仅修改 knowledge-detail UI；使用现有 sources[].has_more，保留所有来源、追溯和编辑草稿；中文状态、北京时间、紧凑操作区。请求页与已展示页分离，失败保持旧页并回退请求偏移；服务端上限100000保护。
- [completed] 最终 pnpm tests 36/36、NEXT_BUILD_DIR=.next-verify pnpm run build、diff-check通过；curl8000首页200/知识页307/匿名API401。dev日志最新片段35473起为200响应；/workspace下无rum-events.log，正常记录缺失，不推断RUM健康。
- [limitations] 未浏览器视觉/键盘交互验收；未业务写入、未运行AI、未提交。外部同时出现 app/api/ai-queue/route.ts 与 image.png 差异，本轮未修改或撤销。


## 本次恢复核查收尾（2026-12-10，以磁盘为准）
- [completed] 先读指定 planning skill 与三 planning；初始 git status/diff 均干净。实际详情已为紧凑 Q/A 阅读/编辑分离、固定头尾内部滚动、来源 tab、历史补全文只读去重，无需重复实现。
- [completed] 核查统一 QA helper/worker/历史详情、enabled 消费及回滚保护、人工确认真实外呼问题 badcase/FAQ goodcase；全部保留。未发现需修复的类型或测试错误，未改业务代码。
- [completed] 本轮 pnpm tests 36/36、NEXT_BUILD_DIR=.next-verify pnpm run build、pnpm exec tsc --noEmit、git diff --check 全通过。8000 首页200、匿名知识页307/API401，现有服务未停止或重启。
- [completed] 最新 dev 日志34953–34986持续首页200/知识API200；/workspace 搜索未发现 RUM 日志，无法读取或据此确认 RUM 正常。
- [limitations] 未执行数据库/迁移、真实 AI/导入/业务写入、环境变量写入或 git 提交。未进行浏览器交互、真实PG/AI链路及生产验证。下文旧阶段是历史记录，不是本轮待办；AI一致性判定口径已废弃。

## 历史：手动添加 FAQ 弹窗（2026-12-10）
- [completed] 定位并 Read manual-faq.tsx，仅优化宽度、响应式双栏、核心/辅助分区、标签本地搜索和数量、固定头尾及紫色风格。
- [completed] pnpm exec tsc --noEmit、NEXT_BUILD_DIR=.next-verify pnpm run build、36项测试及 diff-check通过；curl8000首页200、匿名知识API401；检查dev日志，rum-events.log未找到。
- [blocked verification] Chrome可执行文件缺失，Browser MCP未连接，视觉/响应式/键盘交互及真实保存未验收；未绕过鉴权。
- 收尾复验（2026-12-10）：未重复实现，visibleTags 已在 tags state 后；tsc、NEXT_BUILD_DIR=.next-verify pnpm run build、pnpm tests 36/36通过。curl8000首页200、匿名知识页307/API401；diff-check通过。当前代码验证完成，浏览器验收仍阻塞。
- 错误记录：首次tsc发现派生标签列表声明顺序错误，已修正并复验通过；本次无需代码修复。
- 边界：保存入库/重新评估逻辑、RUM、迁移不变；不读凭证，不提交，不绕过鉴权。

## 当前：知识详情纯 UI 优化
- [completed] 重读磁盘详情与 QA helper，紧凑阅读/编辑分离、历史补全去重与证据层次；不改 API/schema/业务。
- [completed] pnpm tests 36/36、最终隔离 build 通过、curl8000首页200/API401、diff-check通过；最新 dev 日志读取，RUM不存在。
- [completed] 更新三 planning 与限制；未提交、未写环境变量、未真实业务写入。
- [blocked verification] Chrome可执行文件缺失，Browser MCP无连接，未完成视觉/交互验收。

## 本轮统一 Q/A（2026-12-10）
- [completed] 实际 full-schema content/conclusion 为 text，可直接映射 Q/A；无 schema 变更，无迁移。
- [completed] 真实 turns 邻接配对、人工详情答案、手动原样保存、Q/A 标签及分类提示；历史详情安全只读补充，保留原值/手改/enabled。
- [completed] pnpm tests 36/36，最终隔离 build 成功，8000 首页200/API401，日志检查及diff-check；不真实 AI/导入/编辑 case、不写 env、不提交。
- [limitations] 未做真实 AI/数据库写入/浏览器交互验收；历史仅详情按原文完全匹配补充，不批量回填，列表历史原值保留。

## 当前唯一需求：知识开启/隐藏（2026-12-10）
- [completed] 核实知识消费、worker、快照与 API/UI；独立 enabled，保持其它状态语义。
- [completed] 新增230000迁移并同步 full-schema/sync，正规 db:init 执行当前库并 COMMIT，未改旧迁移。
- [completed] 管理员事务开关/审计/generation fencing，全队列重排及通用规则复核；消费排除隐藏及其来源标签重放，回滚保留当前隐藏。
- [completed] UI 列表详情开关及筛选，隐藏/归档管理可见；回归与隔离构建通过，8000首页200/API401，读dev日志/RUM未发现。
- [blocked verification] Chrome缺可执行文件且 Browser MCP无连接，浏览器未验收；真实PG并发/真实AI复核/生产未验证。
- 安全边界：不真实AI批处理/导入，不改真实case/GT，不写env、不提交；不承诺撤销历史prompt全部影响。

## 当前纠正（2026-12-10）
- [completed] 属性改以最终人审确认的真实外呼问题为 badcase；AI 一致性、严重度、原因文本不参与分类。无法评估/空标签不自动算问题，已审零标注整 case 为 goodcase。
- [completed] UI、FAQ、详情、模型检索提示与分类回归更新；新增 20261210220000 增量修复迁移并同步 full-schema，正规 db:init 已连接当前库并 COMMIT，跳过 manual_edit 保护人工属性。
- [completed] pnpm tests 24/24，NEXT_BUILD_DIR=.next-verify pnpm run build 成功；8000 HTTP 200，diff-check通过，已读 dev 日志（含历史 fs 编译错误）。
- [limitations] 当前技能目录未提供 planning skill，项目内未找到数据库 AGENTS；未运行真实AI、导入、修改GT或提交。仅文本替代结论不推断问题属性，保持未分类；合并多来源未逐一回填，人工维护旧属性保守保留；生产未验证。

## 历史需求记录：独立知识属性 goodcase / badcase（下列旧AI一致性口径已废弃）
- [completed] 阅读规范、规划及实际 schema/代码；同轮唯一 AI 与最终 approved/missed 人工判断比较，无证据或歧义保留未分类。
- [completed] 新增210000迁移，case_type约束及comparison_evidence、positive单源投影；可靠manual FAQ历史回填；创建/编辑/检索/跨属性去重保护/快照/UI完成，full-schema与hash同步。
- [completed] 正规 pnpm db:init --migration=20261209210000_knowledge_case_type.sql 当前库提交；pnpm tests 24/24、隔离build及diff-check通过，8000首页200/匿名API401，读取dev日志/RUM文件未发现。
- [blocked verification] Chrome缺失，未浏览器验收；生产未迁移/未验证，真实PG并发及真实AI链路未运行。未导入、不改GT、不写env、不提交。

## 当前需求：紧凑详情与手动 FAQ
- [completed] 核实详情、API、worker、snapshot 与 schema，独立 manual 正例来源及知识级队列。
- [completed] 增量迁移、事务创建/去重/审计、管理员入口与阅读编辑分区；编辑/resolve/worker/快照兼容。
- [completed] 正规 db:init提交当前库，最终19/19项测试与隔离构建通过；8000/日志及diff-check通过。
- [blocked verification] 浏览器缺Chrome且MCP未连接；真实PG并发/真实AI/生产未验收，未主动运行AI/导入。首条db:init参数格式错误执行了full-schema，后正确指定迁移执行，均提交；详见progress。

## 当前执行：知识库真实进度、来源详情与管理员完整编辑
- [completed] 读取实际 schema/API/instrumentation worker；190000 migration-first 新增阶段/人工编辑/审计，正规 db:init 当前库执行并提交，full-schema/hash同步。
- [completed] 全量聚合、关系来源详情、事务编辑审计与既有队列重评估；原生可访问 dialog/ESC/分页上下文/管理员权限、manual_edit防覆盖。
- [completed] pnpm 15/15测试、隔离 build、diff-check通过；8000首页200/API匿名401；读取dev日志，rum日志不存在。未主动运行真实AI/导入/业务编辑，不提交。
- [blocked verification] Chrome缺失且Browser MCP无连接；迁移后额外只读SQL核查被平台hook阻止（误判env写入），未绕过；真实业务编辑/AI/生产环境未验收。
- 历史提交触发时机保持等待澄清，不在本轮处理。

## 当前需求：明确点击闭合后首次入队（2026-12-09）
- [blocked: clarification] 已核实两个按钮页面/API/身份/状态；普通提交是待验收，不是已审。需用户确认「提交」指免审提交还是改变普通提交语义，未继续修改业务/触发器。
- [pending] 小范围实现明确点击闭合、服务端未审校验、原子状态与队列；保留已审修改/存疑确认/历史导入，兼容零标注。
- [pending] 如需DDL新增增量迁移并同步full-schema，通过正规db:init执行当前库；不操作真实case/AI/历史导入。
- [pending] 增加测试，pnpm测试及隔离build，检查8000及dev/RUM日志；不提交。

## 本次 UI 调整（2026-12-09）
- [completed] 知识库移除模型状态/请求，将配置 tab 改为导入与回滚；优化两卡片，保留确认与周边界。
- [completed] 三个独立网关模型配置迁至既有 AI 预标注页，按需加载、回填/重试/独立保存反馈。
- [completed] 隔离 build、11项安全回归、8000 curl、日志忽略检查通过；未触发业务写操作、不提交、不改 schema。
- [blocked] 浏览器缺 Chrome 且 Browser MCP 无连接，未完成视觉/真实保存验收。dev 日志有既往 week_end 缺列与 knowledge 503，未在本轮改动数据库。

## 目标
「任务派发 → 多人标注 → 验收 → 评测集构建」闭环的 Web 标注工具。
- 数据：火山云 Supabase Postgres（多端共享，跨用户）
- 技术栈：Next.js 15 App Router + TS + Tailwind（nextjs-fullstack 模板）

## 定稿需求（v2 方案）
1. 导入 CSV（多行会话）→ 会话池
2. 任务制度：创建任务（标题/截止时间/选会话/指派成员），批量派发（每人每日 N 条），防冲突
3. 任务状态机：待标注 → 进行中 → 待验收 → 已通过 / 已驳回（返工）
4. 标注工作台：轮次时间线 + 点轮次打标（问题类型多选/严重度/备注/期望行为/上下文范围默认全量可切最近N轮）
5. 验收台：通过 → 自动汇入评测集；驳回附原因 → 返工
6. 评测集管理：筛选 + 导出 JSONL（OpenAI messages 对齐）/ CSV
7. 轻量身份切换（管理员/标注员），不做复杂账号体系

## 关键技术决策
- 数据库表统一前缀 `vbe44tzkgsjg_`；Migration-First（supabase/migrations）
- CSV 解析：自写解析器（处理引号多行 + 通话记录轮次正则）
- 标注以 AI 轮次为主、支持任意轮次切分；每条样本记录 turn_index/context/context_range
- RUM 注入代码保留；Next.js 15 异步 params 约定

## Phases
- Phase 1 脚手架与数据库 [completed] — scaffold + pnpm install + database-create + migration 执行 + 全量导入原始 CSV
- Phase 2 数据层与导入 [completed] — lib/db.ts、lib/parse.ts、import API、sessions/tasks/members/labels API
- Phase 3 管理端页面 [completed] — 身份切换、数据管理（上传/会话池）、任务管理（创建/派发/进度）
- Phase 4 标注工作台 [completed] — 我的任务 + 轮次时间线打标 + 提交
- Phase 5 验收台与评测集 [completed] — 验收通过/驳回 + 评测集筛选 + JSONL/CSV 导出
- Phase 6 build 验证与交付 [completed] — pnpm build 通过，dev server 8000 正常
- Phase 7 标注规则配置 + 链路打通 [completed] — /admin/rules 规则页 + custom-tags API + 管理员进标注台 + 脏数据清理
- Phase 8 音频标注 [completed] — 会话音频上传（Storage audio bucket）+ 工作台播放器 + 校准模式（turns.start_sec 锚点）+ 点击轮次跳转音频 + 管理员可标注所有任务（adminEdit 通道）
- Phase 9 评测集 case ID 搜索框 [completed] — /admin/evalset 样本筛选区新增 case ID 输入框（客户端筛选，支持完整/部分 ID，不区分大小写）；导出 API 同步支持 caseId 参数保持口径一致（顺带补上 export 路由缺失的 taskId 过滤）；API curl 实测 5 组用例通过；pnpm build 通过
- Phase 10 评测集加入时间展示与筛选 [completed] — 样本列表/详情展示加入评测集时间（evalset_items.added_at，字段已存在无需 DDL）；工具栏新增加入时间范围筛选（addedFrom/addedTo 日期区间）；导出 API 同步支持参数 + CSV/YAML 输出 added_at 保持口径一致
- Phase 11 任务管理批量 AI 预标注 [in_progress] — 任务卡片新增「批量 AI 预标注」入口 + 确认弹窗（统计可跑/跳过项、可选 regenerate 纳入已有人工标注项）；前端并发 2 复用单条 /ai-labels API（服务端 maxDuration=300 不适合长批量、网关限流已在服务端排队）；运行进度/取消/逐条结果展示；结束后刷新明细

## 自动知识闭环续接（2026-12-09）
- [partial] 已核实磁盘缺失 lib/knowledge.ts、instrumentation、knowledge API/UI 与三个 knowledge migration；数据库只读核查被平台 hook 阻止，未绕过，未执行迁移。
- [completed] 修复现有预标注批量落库原子性、jsonb、已审结果覆盖与已验收状态竞态；新增 3 项自动测试全部通过。
- [partial] 隔离 build 成功，8000 首页 200/session 401；已读 dev 日志，RUM 日志不存在；浏览器因缺 Chrome/无连接不可用。
- [pending] 自动知识闭环主体仍缺失，详见 findings/progress；本次仅部分完成，不应按历史口述认定已实现。

## 本轮实际开发（2026-12-09）
- [completed: code] 新建两份增量 migration、核心队列/检索/三模型处理与审查触发；审查写入整体事务+case行锁。
- [completed: code] console/knowledge 管理、手动选集历史入口、周快照/三范围回滚与 generation fencing；旧手动优化/应用/配置 API 返回410，旧按钮改知识库入口。
- [completed] 11项自动测试通过（含fake-client暂停/锁/回滚隔离），最终隔离构建通过，8000首页200/知识页307/API401；RUM日志有初始化成功记录。
- [blocked] 数据库只读配置核查被平台hook拦截，未绕过，两个新迁移待执行，真实数据库/模型链路未验收。
- [blocked] Chrome不存在，Browser MCP无连接，交互浏览器验收未完成。
- [pending] 真实PG并发、周边界最终快照、来源替换/多来源冲突关联、存疑回滚保留语义、规则关联复核需集成验收；不要将代码已实现等同全功能已交付。
- 不运行真实 AI 批处理或历史导入；不改已部署迁移、不写 env、不提交。

## 本轮数据库实际修复（2026-12-09 11:08 UTC）
- [completed] 读取 planning skill、数据库 AGENTS、现有脚本与两份 migration。生产/预览匿名知识 API 均401。
- [completed] 正规 db-schema-check 实际连到 test 库，定位旧表结构冲突：snapshot 缺 id/week_end，jobs 缺 processed_revision，logs 缺 message；旧 generation/event/payload 非空列阻碍新版写入。
- [completed] 现有 db:init 增加指定 migration 文件参数与事务，实际顺序执行160000、161000、170000并提交；不改历史 migration，不碰平台账本。
- [completed] 新增170000兼容迁移，保留旧数据/列；full-schema同步。正规本地登录后知识API200，三项SQL探针通过，日志/快照写探针事务回滚通过，未启动AI或历史批处理。
- [completed] 最终隔离.next-verify构建通过，回归11/11，8000首页200，近期日志知识API持续200。
- [blocked: production] 当前凭证仅test。生产匿名401；4000拒绝连接，3000工作流列表/定义401，尝试database-migrate返回Workflow not found。生产迁移未执行、未验证，仍需正式生产迁移及发布，不能宣称生产已修复。
- [pending] 库内发现旧版触发器与新版共存；本轮保留以免影响旧版生产兼容，真实审查触发/AI集成未验收。

## Errors Encountered
| Error | Attempt | Resolution |
|-------|---------|------------|
| (无) | - | - |

## 会话恢复要点（下次继续从这里读）
- 项目：/workspace/vbe44tzkgsjg（Next.js fullstack），dev 端口 8000
- migration: supabase/migrations/20261105120000_init_eval_annotation.sql（已上库）
- 代码入口：app/page.tsx（身份选择）→ /admin/* 与 /annotate/*；共享组件 app/_components/*
- 数据 API：app/api/{session,task,label,labels,member}/route.ts + app/api/session/[id]/transcript
- 标注提交 API：app/api/task/[id]/submit；验收 API：app/api/task/[id]/review
- 评测集导出：app/api/evalset/export（JSONL/CSV）
- 导入：app/api/import/csv（multipart，formData()）
- 原始 CSV 已全量导入（2 个会话、17 轮次）

# 当前任务：规则与Prompt配置 UI 重构（2026-12-15）
- [in_progress] 九点UI重构：紫色主题、左30%垂直流程节点/右70%编辑器、连接线、节点-Prompt绑定、二级Tab、默认首个可配置节点、「标注规则管理」、业务化文案、技术细节默认收起。
- [pending] 修复 knowledge-review-db.test.ts 残留断言（提炼→提取同批文案）。
- [pending] 更新 prompt-workbench-browser.ts fixture 选择器并跑通。
- [pending] 定向离线回归 + 隔离build + 撤回tsconfig + 日志/8000/diff-check。
- 边界：仅UI/交互；不改Prompt内容、DB、业务逻辑；不删功能；不git提交/部署/真实AI。
