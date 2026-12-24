# 进度日志

## 本轮续接实际增量
- 读取指定两规范及三规划，初始git干净；未重复实现已有生命周期、未改现有迁移。
- 修改knowledge-preannotation取消检查、save-ai-labels墙钟期限与提交前取消保护；新增3项离线回归（drain/真实限流取消/提交前回滚）。
- 安全指定7个测试文件54/54通过，tsc通过；未运行旧PG测试。隔离NEXT_BUILD_DIR=.next-761-verify构建成功，postbuild只打包未执行迁移，tsconfig无差异。
- 已读dev日志6350–6410均近期200；workspace未找到RUM日志；curl8000=200、git diff --check通过。schema hash吻合现有同步记录，未把尚未执行迁移标记为已应用。
- 未连接业务库、真实AI、迁移、发布、提交推送或修改环境变量；生产根因及历史建议归属未证。


## 当前核心生命周期修复
- 已读技能/数据库规范/三规划，先记录源码证据及具体实施方案；生产只读307/401，无授权数据，不求凭证、不绕权。
- 实施真实scoring/validating/saving、并发2评分（失败停止派新批且等待在途）、严格审计失败阻断/独立写回、全链路270秒及请求abort/限流取消。save事务内completed与建议原子提交，期限失效整体回滚。
- 新增20261219000000迁移并同步schema/hash，未执行数据库操作。新deadline只针对新请求，GET过期明确标记投影证据并保留persisted_state；历史年龄不判失败。
- 最终15/15离线mock（包含真实POST装配/调用/保存顺序、解析失败、审计失败、评分并发、期限回滚及人工保护），tsc/diff-check通过。隔离.next-lifecycle-verify build通过，postbuild仅打包旧allowlist迁移未执行；撤回tsconfig新增include。dev6160–6204持续200，curl8000=200；workspace无rum日志。
- 未运行旧数据库集成测试/真实模型/业务库/迁移/发布/git add或提交推送。尚未完成持久worker/恢复与request_id建议关联；生产761历史请求原因仍未证，已有3建议未归属、不回填。需正式按新增文件应用迁移后再发布，不能承诺启动自动迁移。

## 最新续接：最近请求覆盖展示
- 已读取指定planning技能、数据库AGENTS及现有三文件，核对磁盘已有完整覆盖/刷新实现，不重复修改业务。
- 修改maintenance测试及验证脚本：显式隔离URL门控与默认跳过，不回退业务库；未连接真实库/模型，未发布或git提交。
- 定向8/8，安全全量178项177通过1跳过0失败（排除只读PG另1项）；TypeScript及diff-check通过。首页curl8000=200。最新dev日志5800–5861无新增错误；workspace无rum-events.log。Chrome缺执行文件、Browser MCP无连接，真实浏览器交互未完成。
- 最后代码验证NEXT_BUILD_DIR=.next-761-verify NEXT_PHASE=phase-production-build pnpm run build通过；仅打包迁移未执行。构建后git diff确认tsconfig无变化，无需恢复；未再改业务代码。

## 生产761调查（本轮）
- 完成生产只读HTTP/browser尝试及源码调查；权限阻塞如findings记录。仅实施可证实的stale判读与request分组UI，不增加超时、不跳知识、不改人工。
- 离线定向7/7（新增最新活动/ prepared /不伪造失败回归）；tsc通过；隔离NEXT_BUILD_DIR=.next-761-verify pnpm run build通过，postbuild仅打包迁移未执行。localhost8000=200，读取dev-server.log 5390–5446含最终GET /200。
- 未做生产鉴权验收、浏览器UI实测、生产日志关联、历史统计数据修复或持久任务状态机制重建。既有3建议归属未知，不冒充修复完成。无手动git提交推送。
- 已先读现有三规划并更新，保留历史。开始生产只读取证；不手动提交推送，不输出凭证。

## 真实调用预览
- 完成共享rankingPayloads/annotationCandidatePairs、真实规则/对话读装配、调用分离与pending_scoring、provenance及片段徽标；无真实模型调用、部署、提交。
- 定向prompt tests 9/9，tsc通过，隔离.next-preview-assembly-verify build成功（只打包迁移未执行），自动tsconfig改动已撤回。
- 全套pnpm tests两次均172/173，失败knowledge-maintenance-db真实PG rollback（0!=1）；额外knowledge-review-db只读测试1/1。此前误认为全套离线，实际上触发了DB测试，必须披露，未进一步操作库或尝试修复其状态。
- 未验证登录浏览器和真实预览API；不实现评分执行；已有会话使用会话池查询ID，无内嵌搜索器。

## 当前：规则与Prompt配置
- 已读取计划、planning技能、数据库AGENTS及三规划，保留历史并更新三文件；尚未修改业务代码、执行迁移或测试。
- 初步核实410入口、8候选上限、selectiveMergeStep和知识参考预算依赖；review-prompt-optimization.ts仅写suggestions表，不应用规则。
- curl localhost:8000 返回200；git diff --check通过。仅检索dev-server.log部分历史行，不能作为最新日志验收；尚未检查rum-events.log。
- 继续实施：已创建migration/full-schema配置头与不可变历史、事务锁/CAS服务、可信会话管理员API、9项注册片段及预标注/动态注入/提取/语义/优化真实接入；原规则页新增三Tab工作台并保留原管理。
- 初始6项默认/变量/动态JSON离线测试通过；旧review-prompt回归7/8通过，1项既有UI断言仍引用“知识提炼”，实际HEAD已为“知识提取”，未改业务以迎合旧测试。
- 尚需：规则原API历史、更多边界测试、请求快照完善、迁移权限检查、fixture浏览器和最终构建；不可宣称完整交付。

## 本轮知识展示
- 已读指定技能及现有三规划，追加计划后开始审计；纯展示，不连接/写业务库、不触发AI、不提交部署。
- console rewrite指向admin/knowledge；知识专属宽1600及移动壳，其他页面不变。全量Tab数量、独立筛选行、权限details、紧凑统计、合并元信息及折叠版本；前端提炼改提取，API/lib/prompt不变。
- /tmp/knowledge-ui-geometry.cjs 使用真实页面组件SSR与明确离线fixture，不请求API；Playwright Chromium五宽度1440/1280/1024/768/390全部无横向溢出，控件高度40、与条目内边距对齐、details默认折叠。此非登录业务交互验收。
- NEXT_BUILD_DIR=.next-knowledge-ui-verify NEXT_PHASE=phase-production-build pnpm run build通过；自动tsconfig两include已撤回。curl8000首页200、匿名知识页307；git diff --check通过。已读dev-server.log64815起，存在编辑期间import先于CSS创建的临时错误；最终构建成功。workspace未发现rum-events.log，保留RUM不宣称其验收通过。


## 当前：任务列表 grid（2026-12-15）
- 读取指定技能与原三规划，保留历史。仅任务header grid/CSS及admin中任务页专属容器样式；业务事件/API/路由未改。
- 桌面minmax(0,1fr)/180px/300px，1199px以下内容独占首行，799px以下统计与操作自然分行，按钮不压缩且可换行；箭头width/min/max=16px。任务页max1600，窄屏专属壳纵排避免208px侧栏挤压；其他页不变。
- 两MCP浏览器分别无连接/缺Chrome。安装Playwright Chromium，初次缺nspr，install-deps因无apt失败；用yum补依赖后真实浏览器启动成功。生产页面跳转 /?next=%2Fadmin%2Ftasks；API匿名及现有临时cookie均401，未获取生产6条任务和指定日期标题，不伪造真实长度。
- /tmp/task-ui-production.png、/tmp/task-ui-production-browser.json保留真实生产跳转证据。合成压力样例明确非生产数据；抽取修改后的真实header JSX，使用构建CSS进行1440/1280/1024/768/390浏览器几何测量：6卡片buttons within全部true、箭头全部16、无卡片横向溢出，同行统计/actions x一致。/tmp/task-ui-measurements.json和/tmp/task-ui-{width}.png；脚本/tmp/task-ui-geometry.cjs。该验收不等同生产六真实任务验收，后者被登录阻塞。
- 隔离NEXT_BUILD_DIR=.next-task-list-ui-verify pnpm run build通过（/tmp/task-ui-build.log）；读回撤回tsconfig自动include。curl8000首页200，任务页匿名307。已读dev-server.log64305起（任务/API 200）；workspace无rum-events.log。git diff --check通过；未git add/commit/push、未部署、未触发AI/编辑。


## 当前：横向交互流程
- 已读批准计划、指定技能及三规划，保留历史并追加本轮；仅修改 knowledge-extraction 展示、增加 extraction-display 纯映射及离线测试，不修改 lib/API。
- 完成绿正例/红反例并列来源→分批提炼→分类归并→智能去重→自动入库；六处原生details默认收起，完整规则保留。四节点状态完成绿勾/处理中indigo/失败红/待开始灰；共享归并阶段仅显示一处真实步数，不猜百分比或来源分类数。
- 新轮继续act(start)、失败继续当前轮retry/advance、入库继续ingest，自动effects业务不变。仅新增ingesting展示标记，避免新轮busy误报入库进行。原结果六类统计、完整来源/历史均保留。
- 最终五文件离线62/62（含新增5项纯映射/SSR测试），既有静态测试未因文案迁移失败，无需修改旧测试。NEXT_BUILD_DIR=.next-extraction-ui-verify NEXT_PHASE=phase-production-build pnpm run build通过；postbuild只打包SQL未执行。Read读回后仅撤回tsconfig新增两include。
- curl localhost:8000=200；读取dev-server.log63130–63202：编辑过程临时未闭合JSX导致HMR报错，完成后tasks/data及HEAD200，最终生产编译/TypeScript通过。workspace无rum-events.log，无法读取。
- Chrome缺可执行文件，Browser MCP未连接，无法实测折叠/键盘/窄屏；真实组件SSR已验证六处默认折叠及规则内容，但不等价视觉验收。无真实AI/业务库连接写入、无提交部署。

## 当前：最终归并规则指纹优先
- 先读指定planning技能、数据库AGENTS和现有三规划并更新计划，审计extraction/core/maintenance/UI及现有函数级mock；未运行真实AI/业务DB、不动schema及历史migration。
- 实现selectiveMergeStep：snapshot完整规则集合+caseType隔离，摘要与全成员真实QA指纹确定性归并，明显不同直接保留；仅长文本双信号>=0.55的疑似输入AI且显式scope。最多8疑似候选+当前项，第9项明确失败，JSON包装<=80000，原始42000不变；不全量AI收尾。
- 每个成功步骤独立保存version2 JSONB检查点；旧input/output/offset完整来源校验后迁移。原始成功批次不重跑、并发2及顺序入库不变；全部来源恰好一次，QA由snapshot真实回填、不生成建议。固定错误分类脱敏，UI显示处理步数。
- 新增10项真实函数级离线测试，调整3项旧测试中全量AI/单步完成的旧预期。初跑31/34通过，3项旧预期失败，改为有据疑似失败/逐步推进后通过；最终四文件定向57/57通过，涵盖候选上限、正反例/规则隔离、零AI重复/新项、疑似scope、旧结果/检查点、错误引用、续跑与并发2。
- NEXT_BUILD_DIR=.next-selective-merge-verify NEXT_PHASE=phase-production-build pnpm run build完整通过；postbuild仅打包SQL未执行。Read读回tsconfig后撤回自动两include，git diff tsconfig为空、diff-check通过。
- 已读dev-server.log61770–61804持续200；workspace下无rum-events.log，记录缺失而非声称RUM通过；curl localhost:8000=200。
- 限制：未部署、真实AI/业务DB/浏览器/生产未验证；启发式可能漏完全改写，逐摘要HTTP/本地比较与JSONB整体保存开销待生产验收。发布排空旧请求防止旧代码消费v2检查点。未git add/commit/push。

## 本轮：人工有效标注与拒绝规则正例
- 已读取指定planning技能、数据库规范及现有三规划，先更新计划；完成labels/AI review/save/submit、evalset宽松候选与严格知识口径、core/maintenance/API/UI/schema审计。禁止真实AI/业务库/提交。
- 实现有据dismissed正例、最终有效手工/AI采纳修改反例，同快照采纳证据和拒绝动作/审核人/时间追溯；正反例及规则集合服务端校验。正例原因固定为特定规则不应命中的事实，不让AI臆造理由；不生成建议/标准答案。新来源必须真实Q/A，历史缺文本不以生成摘要冒充对话。
- 最终63/63定向离线回归通过（实际collectSources/advance/hydrate/maintain/screenCandidates mock，不仅静态检查），涵盖手工/AI采纳/修改最终内容、明确拒绝QA、未审核凭据排除、草稿/待审/驳回排除、同对话异规则正反例并存、来源引用与类型/规则校验、旧结果恢复、入库类型及人工/隐藏/编辑保护；TTS过滤有SQL约束回归，未执行真实PG。保留并发2、短事务、同轮恢复、每start新轮。
- 最后 NEXT_BUILD_DIR=.next-human-feedback-verify NEXT_PHASE=phase-production-build pnpm run build完整通过；postbuild只打包未执行SQL，自动tsconfig两项include已撤回。复用既有positive/negative字段及JSONB，无新增schema或迁移。
- 限制：未部署/真实AI/业务DB/浏览器验收，状态结论来自当前代码而非生产实测；发布前排空旧请求，旧版本不认识positive类型。历史不带类型默认为negative，历史跨规则集合结果会严格拒绝，需新轮，不静默重写旧来源；缺完整Q/A的新来源跳过，旧来源缺文本保持空而不臆造。
- 已读dev-server.log61395–61439持续200；workspace无rum-events.log，无法读取或认证RUM。curl localhost:8000=200。未真实AI/PG/业务写入，未git add/commit/push。

## 当前：并发2与反例事实
- 已读指定planning技能、数据库AGENTS及三规划，先更新本轮计划；审计提炼/core/maintenance/UI/API/schema。未连接业务库、未真实AI或git提交。
- 固定槽位+租约约束原子JSONB更新，各成功批次单独落盘；allSettled上限2，不依赖数组长度，失败不覆盖成功。全部完成后下一advance才顺序归并；入库仍逐项短事务。
- prompt取消suggestion/处理方案，validator兼容但剥离历史建议，历史归并输入亦剥离；新反例correct_answer=''符合NOT NULL schema，更新保留旧字段；去重指纹取消建议依赖，疑似AI输入剔除correct_answer。人工功能未改。
- 43/43定向离线mock通过（含最大并发2、乱序槽位、失败成功独立保存、只补空槽、全部完成才归并、旧前缀/租约失效、无suggestion校验/入库、来源与保护）。未跑真实PG测试。
- dev-server.log60960–60994读取：历史内存阈值自动重启后Ready，近期HEAD200，现有pg SSL警告；curl8000=200。workspace未找到rum-events.log，无法读取，不宣称RUM通过。
- NEXT_BUILD_DIR=.next-counterexample-parallel-verify NEXT_PHASE=phase-production-build pnpm run build完整通过，postbuild只打包未执行SQL；自动tsconfig新增两include已撤回。首次测试语法括号与旧建议依赖测试失败已修复；撤回tsconfig首次Edit需重读后成功。
- 需发布代码但无需DDL；发布前排空旧请求，旧代码不兼容新null槽位，不应混跑。真实AI/PG JSONB并发、浏览器/生产未验证；离线mock不替代这些验收。42000/80000阈值、仅疑似AI、人工字段/保护与来源保留。

## 当前：规则优先去重（2026-12-15）
- 已先读指定技能/三规划/数据库规范并保留更新计划。审计core无rule字段、maintenance/UI/测试/schema；不做schema变更。
- 实现规则集隔离、标准化全文指纹、可解释双长字段相似度门槛、最多8候选单次AI、maxRetries=0；保留保护/来源/短事务/全候选重验。新知识摘要复用processing.detail。
- 首轮30/30离线通过；扩展提炼回归39/40：旧测试预期明显新项也调用AI，与新需求冲突，已改为断言仅未完成项一次INSERT且零AI，待复验。
- 已读dev-server.log60300附近为200；workspace下rum-events.log不存在。未跑真实AI或业务DB测试。
- 最终40/40定向离线通过，curl localhost:8000=200。NEXT_BUILD_DIR=.next-rule-dedup-verify NEXT_PHASE=phase-production-build pnpm run build完整通过，postbuild只打包SQL未执行；自动tsconfig目录项已撤回。
- 新测试覆盖零AI补来源/新项、仅相似候选AI、不同规则/不相关排除、人工/编辑/隐藏保护、网关失败无业务误写并明确重试、并发提交重验、短通用字段与候选上限；原成功项跳过回归保留。
- 未部署、不git add/commit/push、不修改历史migration。需发布后授权验证实际网关/PG并发及性能；文本阈值仅启发式、无完美语义承诺。生产未验证，不能宣称线上已恢复。

## 当前：每次点击新轮（2026-12-15）
- 已先读指定技能和现有三规划，更新本轮计划；完成 core/UI/测试/schema 审计。
- start 使用 SHA256(inputHash(snapshot)+randomUUID())，移除 ON CONFLICT 更新；每次新建 pending 记录，保留历史。未改 schema/migration、advance、ingest 或保护机制。UI 明确新轮全批次与当前轮恢复。
- 定向离线15/15通过，覆盖两次start不同ID/hash、0已完成批次、不复用completed、当前轮恢复/租约/入库检查点。未跑包含真实PG的全套测试。
- dev-server.log59985–60019为200；workspace未发现rum-events.log，无法读取/认证RUM。curl8000=200。最终 NEXT_BUILD_DIR=.next-extraction-new-run-verify NEXT_PHASE=phase-production-build pnpm run build通过，postbuild仅打包未执行SQL；已撤回自动tsconfig变化。
- 未真实AI、未写业务库、未部署或git add/commit/push；生产需要发布新代码，无新增迁移要求。授权验收两次点击新记录、历史保留、同轮重试与人工/隐藏保护；不宣称生产验证完成。

## 本轮：最终归并恢复（2026-12-15）
- 先读指定技能、三规划、数据库 AGENTS；完成审计后改动。result JSONB 在 pending/failed 下保存归并检查点，无 migration、无数据库操作。
- 实现每请求一个有界分组、分层收敛、最终跨组全局归并与来源完整校验；失败不覆盖检查点，旧成功批次及 completed 结果复用。修复页面通用重试及结果恢复。
- 首轮21项定向mock回归通过，curl8000=200；首次隔离build遇到新增测试TS控制流窄化错误，已改为显式String比较，待重验。初次规划Edit匹配不唯一，补足上下文后成功。
- 已读dev-server.log59470起最新段：HTTP200，含已有custom model警告；workspace未找到rum-events.log，不声称RUM已验证。
- 最终28/28定向离线测试通过（含入库跳过已提交项、completed提炼不调用模型）；最终 NEXT_BUILD_DIR=.next-extraction-resume-verify NEXT_PHASE=phase-production-build pnpm run build 完整通过，自动tsconfig变更已撤回，git diff --check通过，最终curl8000=200。未运行含真实PG写入的全套测试。
- 未跑真实AI、未写生产或业务数据、不git提交。生产与浏览器端到端未验证；发布需避免新旧worker交叠处理检查点，授权验收重试/刷新/完整来源与人工保护。若模型归并不能收敛或单摘要超限，会明确失败保留检查点，而非强行截断。

## 2026-12-15 提取入库修复
- 已先读现有三规划与数据库AGENTS并保留更新；无生产业务写入、无迁移/AI提炼重跑。
- 修复knowledge-maintenance事务边界并新增真实函数级mock回归；首次全套123/123通过（包含既有实际PG测试，非生产恢复证据）；新定向5/5通过。
- 已读dev-server.log 58800附近为200；workspace未发现rum-events.log。curl localhost:8000=200，生产匿名API401。Chrome不可用。环境直接DB探针无URL，未连生产。
- 注意既有完整测试包含数据库测试；本轮未通过其结果推断生产身份或生产恢复。最终 NEXT_BUILD_DIR=.next-ingestion-verify NEXT_PHASE=phase-production-build pnpm run build通过（SQL仅打包未执行）；构建自动tsconfig目录项已撤回。未git add/commit/push。

弹窗优化：56 项回归测试及构建通过，未做登录后浏览器验收。
多轮知识：预览迁移后缺列错误消失，GET 200；事务内正反例读写、保留和清空通过，已回滚。56/56，构建含迁移。
正例扩展：55/55 测试和构建通过。预览库只读统计 1 条正例，生产数量未核实。
2026-12-14 知识库：预览库增量迁移成功，事务内通过反例创建、编辑、隐藏、删除和正例查询隔离验证，已回滚测试数据。

## 当前 prompt 展示与导出完成
- 已先读 skill 与三规划，更新当前任务覆盖历史待办。
- workbench 轮次前默认折叠 user prompt，按 item ID 防过期响应与显示；eval 列表摘要、详情完整多行可展开。
- 安全可选 SQL 贯通 labels/list/evalset/export，YAML/CSV 增加完整 user_prompt；Copy YAML 复用原导出 URL 并增加失败保护，case-ID 下载不改。
- 新增 scripts/evalset-prompt-export.test.ts；未覆盖 user-prompt.test.ts。pnpm tests 34/34；pnpm exec tsc --noEmit --incremental false 通过。
- NEXT_BUILD_DIR=.next-prompt-export-verify NEXT_PHASE=phase-production-build pnpm build 通过；postbuild 仅打包（not executed）。还原构建自动追加 tsconfig include。
- curl localhost:8000/ HTTP200；已读 dev-server.log 6710–6783，最新所读段为正常200，无新增异常；workspace 未发现 RUM log。真实浏览器/登录态/生产数据未验收，mock 不代替数据库验证。
- 无数据库连接、写入、迁移、部署、git add/commit/push；上传基础设施和RUM未改。

## 2026-12-11 本次续接真实结果
- 完整核验固定 20261211030000 SQL 白名单、随后 NOTIFY、catch 安全日志且不阻断 startup；未执行迁移或重启服务。
- service 四种 header（大小写归一）、userId + session_key 分钟字符串匹配、唯一候选补空、500 输入行事务和条件 UPDATE/no INSERT 均符合本任务口径。
- 未修改业务代码。pnpm tests 28/28，tsc --noEmit --incremental false、diff-check 通过。测试中的 intentional test write failure 是 mock 回滚用例预期日志。
- 非秘密依据检查：template.json 仅描述测试模板且称不注入数据库变量；saber.yml 仅测试构建文案，产物 tag 还含 online；lib/db.ts 无 test/dev 绑定证明。没有可用的当前运行时数据库环境权威映射，故不读取 env 值、不尝试库连接、不上传 CSV。
- 真实验收尚未执行：updated/existing/unmatched/ambiguous、emptyPrompt、前后会话数、写入值及第二次 updated=0 均未知；mock 幂等不替代真实附件验收。
- 已读 /workspace/vbe44tzkgsjg/dev-server.log 5185–5229 与 5720 起最新段。最新启动 Ready；存在 pg SSL 未来兼容警告、rush-loc next16 定位注入提示，所读最新请求段无新增应用异常；此前 selectedBatch/SQL 错误是旧条目。预览 GET / 200、匿名数据页307、上传API401，未绕鉴权或完成浏览器视觉验收。
- /workspace 与 /tmp Glob 未找到独立 RUM 日志；无法判断完整 RUM 状态。没有部署、提交、数据库 metadata API、数据库连接/业务 SQL 或其它迁移执行。


## 本轮结果
- 实现 instrumentation + lib/user-prompt-migration.ts；打包脚本修复 instrumentation nft 精确源文件依赖。独立上传 service、路由和数据管理模式/UI已实现。
- targeted 4/4、全套28/28、tsc成功；隔离 NEXT_BUILD_DIR=.next-prompt-verify NEXT_PHASE=phase-production-build pnpm build 两次成功，不执行数据库SQL；diff-check通过，附件精确ignore命中；8000 HTTP200。
- 错误：新增测试初次缺闭合括号，已修复并复验；next.config.ts不存在，实际配置为js；一次Edit匹配两个上传函数，补上下文后正确编辑。构建自动增加的tsconfig隔离目录项已撤回。
- 未完成：没有明确当前注入数据库对应test/dev的权威标记，停止实际附件两次上传，不伪造登录，不连接生产，无本轮真实库统计和关联hash，无UI验收；也未清空任何回填。
- 日志：Read /app/apps/agent/dev-server.log 为历史mac路径4000占用，不属本项目新增错误；/tmp/auto-start-devserver.log是启动控制日志，workspace未定位当前应用dev/RUM日志，不能宣称已完整检查最新RUM。
- 未调用database API、未运行其它DDL或迁移/repair/init、未部署、未git暂存/提交/推送。

## 本轮安全启动与独立上传
- 已先读取两份指定规范并更新三规划；不执行历史待办，不访问平台 database API，不部署、不暂存提交。

## 当前：生产 CSV user_prompt 仅补空（2026-12-11）
- 继续任务单次复验：正规平台GET仍HTTP200，production/main存在且提供连接；pg.connect仍失败。安全白名单提取的具体诊断为 Authentication failed，SQLSTATE XX000，severity ERROR，无detail/hint；不是已证明的缺列或会话未匹配。
- 核对平台数据库规范支持PostgreSQL直连与运行时Supabase SDK；目前正规生产直连认证失败，未取得可验证的另一套生产SDK授权或应用会话，不猜测/替换连接参数，不读取env凭据，不绕过认证。
- 已停止进一步连接重试。生产业务SQL执行0、UPDATE执行0、实际修改行数0（非UPDATE rowCount）；列、3998条线上匹配分类和关联计数仍未验证。仅更新本规划记录，无UI/代码/部署/迁移/Git提交。
- 已读取正规 planning skill 与数据库 AGENTS、更新三规划；不承接历史迁移/知识库待办。
- planning Skill 未注册，直接读取安装文件；没有绕过任何工具拒绝。
- 完整CSV解析完成：3998条、12列、非空prompt3998、列宽异常0、缺键0、唯一键3998、重复/不同prompt冲突均0；真实时间格式3998条校验通过。
- 正规平台数据库GET成功200，明确production/main与test/dev。仅用正规返回的生产连接尝试pg.connect，返回XX000 DatabaseError，连接未建立，无任何业务SQL执行。
- 停止生产写入：列/线上匹配/非空冲突无法验证，完整dryrun、事务不变量、rowCount复验未执行，不假报成功。
- 未读取.env/秘密/cookie，无伪造登录、鉴权绕过或工具拒绝绕过；无dev替代、无部署/DDL/迁移/init/repair、无INSERT/DELETE或关联表变更。
- .gitignore加入仅附件规则，check-ignore命中、ls-files无跟踪；只修改三规划与.gitignore，未git add/commit/push。

## 当前：统计取消批次维度（2026-12-10）
- 已读统计链路全部实现；方案：API 去 batchId 参数改全局统计 + overview 加 modified；前端删批次选择器，统计面板改「采纳/未采纳/修改/漏标」四指标。
- 改动：lib/ai-stats.ts 去 legacyOnly/unbatched 分支并新增 modified SQL（accepted 且同轮 labels 内容差异：类型集合+severity+trim comment）；/api/ai-stats 仅剩全局 GET；删除 lib/ai-batch-stats.ts；ai-review 页删批次下拉/进度行/取消按钮/URL batchId 逻辑（批次运行入口保留）；tasks 页「持久统计」链接改「查看统计」。
- 真实库实测抓到两个类型 bug 并修复：①text[] 不能 ::jsonb（改数组 <@ 双向包含）②labels.problem_types 实际为 jsonb 与 ai_labels text[] 不可直接比较（用 jsonb_array_elements_text + array_agg ORDER BY 归一为排序 text[]）。
- 临时只读实测脚本（真实管理员会话调 /api/ai-stats）验证通过后已删除：HTTP 200，overview 采纳33/未采纳9/修改0/漏标0/审查通过3/建议197/覆盖21÷27，byRule 9 行 byModel 1 行。
- 验证：tsc 通过；pnpm tests 24/24；NEXT_BUILD_DIR=.next-verify 隔离 build 成功；git diff --check 通过；dev 日志最后一处 /api/ai-stats=200（用户浏览器真实请求），修复后无新增 SQL/运行时错误；curl 首页 200。修复前的 selectedBatch HMR 瞬态报错与 3 次 cast 错误均为历史条目。
- 限制：批次表与 /api/ai-batches 列表/取消 API 保留（任务管理批量运行仍用）；未浏览器视觉验收统计面板新布局；生产未发布验证。

## 上一任务归档：彻底删除知识库
- 已读取指定 planning skill、现有三规划和数据库 AGENTS，完成当前删除任务规划；旧任务仅归档，不继续执行。
- 已删除专属页面/布局/详情/FAQ、API/repair、5个lib、迁移bundle及生成/repair/replay脚本、6份废弃知识测试。保留所有历史SQL（含11110000）与图片等用户文件。
- 管理侧栏、任务详情知识按钮、AI页知识模型配置和状态已移除；ai-labels只断开检索和附加案例提示，ai-queue仅删知识状态查询。共享prompt-optimizer、rules、custom-tags核心实现未改；旧410优化器API只移除失效知识链接。
- 新增20261211120000_remove_knowledge.sql（短锁超时、无CASCADE、仅专属表/函数/触发器与knowledge_设置）。正规pnpm db:init --migration=该文件在test库COMMIT；只读核验tables/functions/triggers/settings全空，核心12表、批次视图及2个反馈trigger保留。未重放历史、未写平台账本。
- full-schema最终不再创建或删除知识对象；sync记录新增迁移和SHA256。prebuild专属bundle生成已取消，user_prompt单迁移postbuild仍保留。gitignore追加轮转日志*.log.*。
- 新增library-removal.test.ts 3项，最终全套25/25通过；tsc --noEmit --incremental false及git diff --check通过；NEXT_BUILD_DIR=.next-verify pnpm build成功，路由表无知识页面/API。首次build被dev旧生成类型阻塞，精确移除3个失效生成文件后通过。
- 旧dev内存worker仍报42P01，TERM旧next子进程后平台自动重启（13:05:56，PID8379/8408）；新日志持续首页200，无知识worker错误，未更改RUM监控。curl8000首页200；匿名旧API401/页面307来自既有鉴权层，不将其冒称404验证。workspace与tmp均未找到rum-events.log，无法读取。
- 生产：正规平台数据库状态GET200，生产直连XX000（只输出错误码、未输出凭据），未执行任何生产写入。待先部署本次无知识依赖代码，再仅执行新增contract迁移；发布不保证自动迁移，生产删除未完成。
- 无真实AI/批次重跑/业务写入测试、无浏览器交互验收；不git add/commit/push。

## 当前知识库无损补列调查
- 已验证初始 git status、Read 上传截图、平台 planning skill/数据库规范及三规划；已停止历史删除任务。
- 完成数据库状态GET、测试库只读元数据、生产匿名401及平台直连XX000取证；生产真实字段差异未能验证，未执行任何迁移或数据库写入。
- 完成新增无损补列迁移、安全单文件修复入口、元数据诊断及UI确认；旧迁移未修改。prebuild更新受跟踪bundle到34文件，只打包不执行。
- 回归 scripts/knowledge-migrate.test.ts 5/5通过，覆盖鉴权、仅单迁移、不写业务/设置、保留整数id、失败回滚；NEXT_BUILD_DIR=.next-verify pnpm build 完整成功（含类型检查和postbuild）。git diff --check通过，curl localhost:8000=200。
- 日志检查：dev-server.log最新33572仍为旧worker读取knowledge_state不存在42P01；未掩盖/停监控或越界重建。Glob /workspace未找到RUM日志。未执行真实修复/业务写入/浏览器交互，不能宣称生产恢复。
- 后续需有权限操作者取得生产GET诊断，确认结构与备份后，仅执行新补列文件（或部署后使用管理员入口）；切勿运行全历史/init/rebuild。补列与旧版应用的兼容迁移是不同问题，不能盲目转换UUID/int或虚构历史内容。未git add/commit/push。

## 当前 sessions.user_prompt 修复
- 已 Read 指定两份规范和三规划，更新当前唯一任务；历史知识库重建待办不执行。
- 完成代码/产物审计，不读取凭证，不进行数据库写入。已有迁移文件未修改；未调用 knowledge-migrate、init/full-schema/repair。
- 新增 scripts/user-prompt.test.ts 7/7通过，pnpm exec tsc --noEmit --incremental false通过；NEXT_BUILD_DIR=.next-verify pnpm run build完整通过（含pre/postbuild）。读取safe-migrations/manifest.json确认仅新增列文件。
- 最终 pnpm tests：63项，61通过、2项既有知识库失败；首轮62项59通过3失败，复跑最终知识库2失败，未改无关代码。测试日志user-prompt-tests.log被*.log忽略；.next-verify也已忽略。lib/migrations-bundle.json为现有受跟踪生成文件，本轮prebuild同步33项，不代表执行。
- curl8000首页200；生产 https://aiwh.rush.zhenguanyu.com/api/sessions 匿名401，未绕鉴权，不能断言恢复。读取dev-server.log最新片段11470+为knowledge_state缺表42P01，不越界处理。/workspace与/tmp均未找到RUM日志，因此无RUM健康结论。
- 下一步：正规生产数据库面板核对目标环境后，只执行产物safe-migrations/20261211030000_add_sessions_user_prompt.sql（原始文件同supabase/migrations）；维护窗口设置短锁等待、超时则停止重试排查锁；不要运行init、全量bundle或knowledge-migrate。生产有权限用户只读确认列为nullable text，并认证检查历史列表/任务详情/评测集/导出；导入写入验收需另行授权。不自动回删列。
- 未 git add/commit/push；无生产或真实业务测试写入。

## 当前预览四错误取证（2026-12-10）
- 已读 skill、运行 session catchup、查阅三规划并更新；仅执行本次预览排障，不执行历史数据库任务。
- 完成最新日志取证、配置和进程内存核查、curl当前HTML及全部7引用资源、两个旧HMR与旧CSS验证；结果见findings。
- 客户端page-health实际执行：首页ok=true、HMR open；标注页307/ok=false，未绕鉴权，水合/登录态Promise尚无法验收。
- pnpm --dir /workspace/vbe44tzkgsjg exec tsc --noEmit --incremental false通过（退出0）；最终8000首页200、知识页匿名307。
- 无应用代码改动，无build/重启/缓存删除/数据库操作/凭证访问/git提交；只更新三规划。建议刷新预览重新建立HMR；Promise若持续需带登录态浏览器Network取证。

## 知识库整体重建（2026-12-11，进行中）
- 已读 planning skill（/app/apps/agent/.claude/skills/planning-with-files/SKILL.md，项目内不存在）、数据库 AGENTS、三 planning，以及全部知识库相关代码/表结构/脚本。
- 7 项设计决策已与用户逐项确认（旧数据删除不备份；删修复通道；保留极简查库开关；保留存疑态；SOP 全移除含旧手动优化器；结构化字段+被评测外呼模型锚点；规则可选+标签多选）。
- 实施顺序：迁移 → lib → API → 页面 → 集成点清理 → 脚本/测试 → 预览库迁移+验证。

## 本轮周版本checkpoint停用（2026-12-10）
- planning skill指定文件缺失，已读三planning及数据库AGENTS并先更新计划。内联只读诊断遭平台误判env写入拦截，未写env/绕过；后使用项目正规诊断脚本成功。
- 新增20261211010000_disable_weekly_checkpoints.sql，仅DISABLE指定两trigger，full-schema/sync同步；诊断脚本新增只读--weekly-checkpoints，测试新增迁移范围及schema一致性断言。
- 正规pnpm db:init --migration=20261211010000_disable_weekly_checkpoints.sql执行test库COMMIT；前后诊断O→D，195 checkpoints/1 snapshot保留；旧snapshot函数、其它触发器/手动优化器及历史migration未改。
- pnpm tests 48/48，NEXT_BUILD_DIR=.next-verify pnpm run build完整通过，diff-check通过；curl8000首页200/匿名知识页307/API401。读取dev-server.log40670–40712均正常响应；/workspace查无rum-events.log，无法读取或推断RUM健康。
- 未真实AI/导入/业务写入，未浏览器交互验收，不git add/commit/push，无凭证明文输出。生产未执行，需发布并确认生产应用此迁移（未知类型不承诺自动执行）。PG依赖提示既有SSL模式未来语义警告，未作无关修改。

## 当前 AI 预标注统计批次（2026-12-10）
- 已先读指定skill/数据库AGENTS及三planning，更新计划再开发；独立批次/逐case/建议快照/人工覆盖快照及精确建议反馈关联，不改知识闭环。
- 两入口一次创建同一batchId再4路调用，前端ref及服务端锁/幂等/活跃case校验；零建议成功独立落库，finally失败、取消及过期中断（读取时持久化对账）。单case成功清空批次上下文。
- 正规 pnpm db:init --migration=20261211000000_ai_statistics_batches.sql 当前test库COMMIT；full-schema/sync同步，db-schema-check --ai-batches只读确认5表/新增列/view/双触发器。未改旧迁移。
- 修正核查发现旧save将TEXT[] stringify的问题；当前库元信息确认ai_labels.problem_types为ARRAY，传原生数组；快照problem_types单独JSONB。
- 最终pnpm tests 47/47通过（新增12项：含创建范围/重叠/幂等、权限、采纳事务mock回滚等），NEXT_BUILD_DIR=.next-verify pnpm run build完整通过，git diff --check通过。首轮build因新增测试正则s标志与TS target不兼容失败，已改[\\s\\S]并复验。
- curl8000首页200、AI页匿名307、ai-batches及latest统计匿名401，未绕认证做已登录业务执行。读取dev-server.log最新37800–37840段为HEAD/GET200；较早35813发现浏览器SyntaxError、35821/35842/35846知识snapshots未定义503，其后知识200，35910内存阈值自动重启警告。本次未改知识模块、不将旧日志问题归因于批次。/workspace查无rum日志，无法判断RUM健康；未浏览器交互验证。
- 未真实AI/业务case重跑、env写入或git提交；image.png既有修改未触碰。生产库未迁移/验收。超时对账为列表/统计读取触发，非后台常驻定时器；前端刷新可见真实中断。单批上限10000，批次选择最近100条，已知ID仍可查询更早统计。
- 工具记录：一次无变化Edit被拒绝，一次Read offset超出后读取实际末段；未产生业务影响。


## 本轮：取消周版本和回滚
- 已先读取指定planning skill及三planning；最新取消要求覆盖历史决策，先更新规划再改代码。
- 已完成UI/API/instrumentation/checkpoint清理及测试调整；保留generation与管理员编辑审计及其它知识业务，无supabase文件差异，不改历史迁移/结构/数据，不运行真实AI或导入，不写env、不提交。既有image.png修改未触碰。
- pnpm tests 35/35通过；NEXT_BUILD_DIR=.next-verify pnpm run build完成编译/类型/页面生成；git diff --check通过。新增mock管理员rollback各scope均410且仅身份查询、GET无snapshot查询/字段、无周调度与能力导出测试。
- curl8000首页200、知识页307、匿名API401。读取dev-server.log近期33905–33969段：首页200、知识API200，无该片段新增异常；/workspace未发现rum-events.log，缺失正常但无法推断RUM健康。
- 限制：历史迁移/full-schema数据库checkpoint触发器按禁DDL要求原样保留，仍可能在数据库变更时写入历史checkpoint；应用层调用与周任务已停止。未真实数据库并发、AI/导入或浏览器交互验收，不重启既有服务。

## 本次恢复核查收尾（2026-12-10）
- 先读指定skill与三planning，再核查Git（初始干净）、详情/QA/management/case-type/worker/snapshot及测试结果。当前新UI和语义未被覆盖，无须代码修复，未重做旧任务。
- 本轮 pnpm tests 36/36、NEXT_BUILD_DIR=.next-verify pnpm run build、pnpm exec tsc --noEmit、git diff --check通过。紧凑Q/A阅读编辑分离、固定头尾/内部滚动/来源tab、只读历史补全不重复、人工badcase/FAQ goodcase、隐藏不可消费均保留。
- curl8000首页200、匿名知识页307/API401；现有服务保持运行，未停止/重启。读取dev日志最新34953–34986为持续首页200与知识API200；/workspace Glob **/*rum*.log未找到文件，无法读取RUM事件。
- 本轮只更新三planning，明确旧AI一致性方案已废弃；没有数据库操作/迁移/真实AI/导入/业务写入/env写入/git提交。未做浏览器、真实PG并发、真实AI链路或生产验证。

## 手动 FAQ 弹窗优化
- 已完成1040px响应式双栏、核心/辅助区、标签本地搜索/已选数/内部滚动、固定头尾、紫色风格；提交处理保持原样。
- 首次 tsc 发现 visibleTags 在 tags 声明前，已调整到 state 声明后，重新验证。
- 已读 skill 和三规划，准确定位 manual-faq.tsx；只改该组件和三规划，无业务/迁移/RUM改动，无 git add/commit/push。
- 最终 pnpm exec tsc --noEmit、隔离 .next-verify build、pnpm tests 36/36、git diff --check通过；curl8000首页200、匿名知识API401。
- 检查 dev-server.log：读取段持续200，存在内存阈值重启后 Ready、已有SSL模式与开发注入版本警告；/workspace 下未找到rum-events.log，未删除或更改RUM。
- Chrome缺可执行文件，Browser MCP无连接，实际视觉/小屏/键盘与真实保存链路未验收；未绕过鉴权、未实际业务写入。
- 收尾复验（2026-12-10）：读取三规划、next.config.js/package.json，确认 visibleTags 在 tags state 后，不重复实现；pnpm exec tsc --noEmit、NEXT_BUILD_DIR=.next-verify pnpm run build、pnpm tests 全部成功（36/36），无代码修复。
- 本次 curl localhost:8000：首页200、匿名知识页307、匿名知识API401。读取 dev-server.log 最新34325–34363段：首页HEAD及知识API均200；较早32324起有 knowledge-detail.tsx 语法错误记录，当前构建不复现，未修改历史日志或无故修代码。/workspace 下 Glob 未找到 rum-events.log，无法读取/验证RUM事件。
- 本次再次尝试 Chrome list_pages：缺 /opt/google/chrome/chrome；Browser MCP tab list：No browser is connected。浏览器视觉/响应式/键盘/保存验收仍阻塞，不宣称全验收通过。本次仅原位更新既有三规划章节，未改业务/迁移/凭证、未 git暂存/提交。

## 本轮详情 UI 优化
- 已先读取指定 skill 与三 planning，重读详情和 knowledge-qa helper；仅修改详情 TSX 与 planning，用户 image.png 保留。
- 紧凑固定头部、中文属性/开启 pill、可访问图标关闭；Q/A 阅读主区域、标准格式 badcase 角色分区；历史补全作为只读阅读 Q，原 Q 收入来源折叠证据，编辑仍是原始 draft。
- 空条件/备注不显示，标签阅读 pill、属性/状态仅编辑控件，编辑响应式排列；长隐藏/属性帮助折叠。全部来源追溯信息和50条分页保留，审计 JSON 默认折叠。
- 保持90dvh/内部滚动/固定 footer、原生 dialog ESC/焦点恢复、权限、保存重评估、开关确认、错误/loading和分页不重置草稿的原实现；未改 API/schema/helper/其它 tab/model。
- pnpm tests 36/36通过；最终 NEXT_BUILD_DIR=.next-verify pnpm run build成功，git diff --check通过。curl8000首页200，匿名知识API401。
- dev-server.log 最新末段33020–33030为首页200/知识GET200/详情GET200；较早存在 enabled 缺列503、Node模块打包错误和模型ID警告，不属本轮 UI 修改且未动数据库。/workspace 未找到rum-events.log。
- 浏览器尝试：Chrome缺可执行文件；Browser MCP无连接，视觉、ESC/焦点、响应式和脏草稿交互未实际验收；未进行真实业务写入/AI/开关/保存，不写env，不提交。
- 编辑工具一次大块精确替换因缩进不匹配失败，改用小段替换完成；日志一次offset超界后按返回行数读取末段。

## 本轮 Q/A
- 实现 lib/knowledge-qa.ts、worker 对话配对/人工答案、检索Q+A、手动FAQ原样存储、三个UI Q/A标签及提示、历史只读来源补充；不修改 schema 或已有迁移。
- 新增三项测试覆盖真实轮次/缺上下文/歧义/人工确认/好坏提示/表单空值；现有手改/enabled/去重/审计测试仍通过。最终 pnpm tests 36/36，NEXT_BUILD_DIR=.next-verify pnpm run build成功。
- curl8000首页200、匿名知识API401。已读dev-server.log（存在历史fs编译错误及后续200记录）；/workspace搜索无rum-events.log，无法读取。不真实AI/导入/编辑case、不写env、不提交。未浏览器或真实PG写入验收。
- 工具错误：初次UI搜索路径不存在，改查console/knowledge；一次无变化Edit被拒绝，未影响文件。
- 已读取技能/数据库规范/三 planning，session-catchup 提示上一轮属性纠正上下文，已纳入本轮计划；开始按磁盘调查。

## 当前知识开启/隐藏
- 已读 skill、数据库规范和现有三 planning，按实际代码检查，完成独立 enabled boolean NOT NULL DEFAULT true；新增20261210230000迁移，full-schema及28条迁移/hash同步。正规 pnpm db:init --migration=20261210230000_knowledge_enabled.sql 连接当前配置库并 COMMIT；旧迁移未修改，生产未执行/未验证。
- 列表/详情显示开启隐藏、管理员按钮、非管理员只读及状态筛选；隐藏与归档仍可管理编辑。API 服务端成员权限/严格布尔和ID校验；事务锁state/entry、generation++、全队列重排、来源入队、before/after审计和操作日志/checkpoint，同值不重复触发。
- lookup排除隐藏（预标注/去重/冲突共用）；worker manual/resolution/suspended/优化输入排除隐藏；隐藏主轮次及sources label重放跳过，写回upsert/合并/冲突保护隐藏。隐藏FAQ不传全文但继续全通用规则复核；edit/resolve不修改enabled，FAQ重复提交不恢复隐藏，编辑保留原manual_key。
- checkpoint存全知识及enabled，恢复用当前enabled AND 快照enabled，旧快照缺字段默认true；保留当前显式隐藏；prompt回滚有隐藏时重排复核。历史prompt没有完整归因，无法保证全部影响撤销，已在UI/日志/规划说明；全队列重排保守且可能增加成本。
- 最终 pnpm tests 33/33（fake PG/模型及SQL结构保护，不是真实PG并发），NEXT_BUILD_DIR=.next-verify pnpm run build成功，git diff --check通过。curl8000首页200，匿名知识API401。
- 已读dev-server.log：存在历史node:* UnhandledSchemeError，最新末段HEAD/GET首页持续200；rum-events.log全项目搜索未发现，无法读取。Chrome缺可执行文件，Browser MCP无连接，浏览器交互未验证。
- 未运行真实AI批处理/导入，未修改真实case/GT或测试真实开关；未写env/泄露凭证、未git提交。真实AI撤依据效果/PG并发/生产发布仍待独立验收。

## 历史独立知识属性（以下AI一致性判定已废弃，当前以人工真实外呼问题为准）
- 已阅读指定规划skill、数据库AGENTS及现有规划后读取实际schema/代码。新增case_type goodcase/badcase/unclassified及comparison_evidence；不使用业务异常标签/positive=false推断AI错误。
- 自动分类只比较同轮唯一AI与最终approved/missed人工判断的问题类型、严重度与原因；一致goodcase、不一致badcase；无AI/多个候选/未决或驳回人工结论未分类，不臆造替代GT。对照证据随来源保存；不同属性不合并。
- FAQ默认且创建仅允许goodcase，管理员后续可独立编辑属性，positive由数据库trigger投影防双源。列表badge/筛选、API筛选校验、详情编辑与对照展示；检索返回属性/证据，模型提示明确错误AI不能当正确答案。
- 新增20261209210000迁移且正规pnpm db:init --migration=20261209210000_knowledge_case_type.sql成功提交当前配置库；只回填可靠manual/faq/positive=true，其他历史未分类。不改旧迁移，同步full-schema及hash记录；生产未执行。
- 快照显式恢复属性和证据，旧快照无属性按未分类。测试24/24通过（判定/校验/FAQ创建/编辑/检索/回填SQL及恢复结构保护，fake PG无真实AI），隔离NEXT_BUILD_DIR=.next-verify pnpm run build和diff-check通过。
- curl8000首页200/匿名知识API401。dev日志历史存在Node模块打包错误，末段knowledge/console持续200；未发现rum日志文件。Chrome工具因缺Chrome失败，未完成浏览器交互验收，真实PG并发/真实AI端到端未验收。
- 未运行真实AI/导入、未改原GT、未写env/凭证、未git提交。

## 本轮紧凑详情与手动 FAQ
- 读取指定规划SKILL、数据库AGENTS、三planning及实际详情/API/management/worker/snapshot/schema后实现。
- 详情限制90dvh，固定头尾内部滚动、知识/来源导航、默认阅读与显式编辑切换；保留原生dialog、ESC焦点恢复、原来源证据及50条分页。
- 管理员手动FAQ表单使用现有custom-tags多选；服务端管理员校验/长度类型必填校验。事务写入正式知识、正例/manual/faq身份、actor时间、审计、独立知识级队列。内容指纹唯一索引及前端同步锁防重复提交。
- worker手动分支不读取labels/taskitems，不造GT，复用现有优化/generation/revision/重试/checkpoint；编辑及resolve按来源分流。快照保留整行身份，回滚补恢复条件/备注/resolution。
- 200000新迁移已由正规db:init执行提交；full-schema及hash同步，旧迁移未改。注意首条命令误用空格参数，脚本忽略参数执行了当前full-schema（成功提交），随后正确 --migration=文件名 再执行新迁移成功。未绕hook、未写env或凭证。
- 最终19/19项测试（含无case详情）与隔离build通过，diff-check通过。测试为fake PG/模型，不调用真实AI、不写真实案例、不历史导入。
- curl8000首页200、匿名知识API401。dev日志有历史Node打包错误及后段大量knowledge200；RUM日志不存在。浏览器缺Chrome，Browser MCP未连接，视觉/真实PG并发/真实AI端到端未验收；当前库提交不代表生产迁移。
- 没有新增admin路由，模型配置位置与侧栏不变，保留用户image.png修改，未提交git。
- 小错误：任务统计文案替换目标因前次全局替换变化未匹配，已改用实际文本完成替换。


## 本轮知识库进度、详情与编辑实现
- 已读指定SKILL、数据库AGENTS和三planning，更新实际规划后实现。未处理等待澄清的历史提交触发时机。
- 新增190000增量迁移（阶段/阶段时间、独立人工内容保护、条件/来源补充备注、before/after审计），通过既有pnpm run db:init --migration执行并提交；同步full-schema及同步记录，不改旧迁移。
- API增加无LIMIT全库最新Case队列聚合、真实running Case/阶段；明细保留200限制并清楚标注范围，10秒刷新、更新时间/错误/重试等待时间/空闲状态。
- 新增原生dialog详情：键盘/ESC/关闭/焦点恢复、加载错误状态，完整知识字段，任务/数据集/Case/Session/轮次、人工标签/人审记录/时间、50条分页对话、现有工作台链接；删除/替换的原标注明确不可追溯，不伪造GT。
- 正式与存疑均支持管理员编辑全部知识字段；服务端校验、事务审计/日志、generation fence并重排现有队列。即时检索读取更新值和适用条件；worker以manual_edit保护人工内容，优化输入包含人工正式知识。原始labels证据不改。
- 15/15 pnpm测试通过（新增全量聚合/验证/来源解析/事务成功回滚测试），NEXT_BUILD_DIR=.next-verify pnpm run build最终通过，git diff --check通过。首次build nullable data错误已修复。
- curl8000首页200/API匿名401。读取dev-server.log含历史Node打包错误及模型警告、既有API200记录；rum-events.log不存在。没有主动执行真实AI/历史导入/回滚/编辑真实案例，不写env、不提交。
- 两种浏览器均不可用（Chrome缺失、Browser MCP无连接）。额外只读SQL核查被平台hook按env写入拦截，未绕过；当前库迁移提交有db:init结果，但真实业务链路/生产环境/浏览器交互未验收。测试事务使用fake client，非真实PG并发集成。


## 当前首次入队需求：等待澄清
- 已读指定 planning skill、数据库 AGENTS、现有 planning，并更新规划与 findings。
- 普通提交 action=submit 仅 pending_review；免审提交 approved，但均未写 audited。「完成审查」finish=true 才设置 audited，服务端要求 admin。
- 按用户要求先澄清提交的业务意图，未改业务代码/触发器、未执行迁移、未操作真实 case/AI/导入、未提交。暂停调查阶段，未跑本轮测试/build/8000/日志验证。

## 本次 UI 调整
- 已读取指定 skill、三份规划、两个目标页面与 gitignore。直接实施已获授权；保持 API、权限和配置 key 不变。
- 完成知识页两卡片布局/图标/步骤/label/空状态与按钮不换行，删除模型相关请求与重复配置GET；其他 tabs 逻辑未动。
- AI 页新增默认折叠、展开按需加载的三模型配置卡，复用 ai-models/knowledge API，当前值回填、缺失模型提示、加载重试、独立保存与成功/失败反馈。
- NEXT_BUILD_DIR=.next-verify pnpm run build 通过，11/11 fake-query/纯函数回归通过，git diff --check 通过。
- 8000 curl 首页200，知识页/AI页匿名307，知识API匿名401。未使用身份凭证，不执行导入/回滚/AI/真实配置保存。
- 已读 dev-server.log，含历史 fs 打包错误及较后段 week_end 缺列/knowledge503；本轮按约定不迁移库。rum-events.log 不存在，属正常缺失；git check-ignore 确认两个日志及隔离构建均忽略。
- Chrome 不存在，Browser MCP 未连接：视觉与实际交互未验证。原 image.png 改动保留未触碰；没有 git 提交。

## 2026-12-09 本轮主体开发（代码落盘，数据库迁移及完整验收待完成）
- 已按要求读取两份规范与三份 planning，不因历史文件缺失停止；新增 lib/knowledge.ts、lib/knowledge-snapshots.ts、instrumentation.ts、/api/knowledge、/console/knowledge，以及两份新 migration；未改已部署迁移。
- 自动路径：审查事务提交时触发持久队列；case完成审查/已审来源修改后revision重排；GT通过/补标/明确修正入正式库，无结论存疑；零标注正case也入库；语义去重保留来源，明确冲突暂停；优化生成直接应用，无审核回归门禁。
- 三模型独立settings配置，复用buildAgent/现有网关及限流；初次+最多3次自动重试，退避日志、失效lease恢复、管理员重触发。
- 预标注先结构标签/普通全文/中文二元片段召回，仅明确相关才用，失败继续并记日志；AI预标注页显示case自动优化状态并链接知识库。
- 管理：所有登录成员可读，管理员写；手动选择历史评测集导入（未实际调用）；北京时间已结束周最终checkpoint快照；prompt/knowledge/both回滚，generation fencing与等待任务重排；不会自动导入历史。
- 旧手动优化、提案应用、旧优化配置API均410，旧按钮转向知识库；保留旧未触发弹窗代码（后续可清理死代码）。RUM保留；完善gitignore；full-schema及schema-sync hash同步。
- 测试：pnpm exec tsx --test scripts/knowledge.test.ts scripts/save-ai-labels.test.ts 最终11/11通过，均纯函数或fake query，不调用真实AI、不写业务库。测试覆盖GT、退避、暂停不claim、互斥锁、prompt独立回滚fencing、不合法快照回滚及原预标注事务。
- 构建：NEXT_BUILD_DIR=.next-verify pnpm run build 最终成功（编译、TypeScript、27静态页、全部路由）；中途TS job possibly undefined已修正并重新通过。
- 服务8000持续运行；curl首页200、匿名知识页307、匿名知识API401。最终复查曾发现首页500，读取最新dev日志定位instrumentation提前return不能阻止客户端编译Node依赖；改为显式 `if (process.env.NEXT_RUNTIME === 'nodejs')` 正向分支内动态import后复查首页恢复200。RUM初始化成功记录保留，无真实知识库运行验收数据。
- 浏览器尝试：Chrome工具缺少/opt/google/chrome/chrome；Browser MCP无浏览器连接，未关闭sandbox绕过。
- 数据库：只读dotenv配置核查命令被安全hook拦截，未重写命令绕过；两份migration均未执行。数据库schema实际状态未核实，故不声称自动闭环已在线工作。
- 未运行真实AI批处理/历史导入；未写env；未提交git。
- 剩余：执行并验证两个迁移、确认Node服务重新加载instrumentation、真实PG并发/周边界/多来源更改和冲突条件确认/回滚存疑语义集成测试、浏览器交互验收；关联规则目前由优化模型根据存疑与冲突复核，尚无精确规则-知识依赖图，不能宣称完全满足所有边界。


## 2026-12-09 本次知识闭环续接（部分完成，非完整交付）
- 已读取要求的两份规范及三份 planning 文件；磁盘缺失历史所述知识核心代码和三个迁移，未凭空补记已完成。
- 实改：lib/save-ai-labels.ts 原子事务保存、case 行锁、拒绝写入处理中已通过 case、保留 accepted/dismissed、jsonb 序列化；ai-labels POST 使用独立连接并 finally release。
- 自动测试：pnpm exec tsx --test scripts/save-ai-labels.test.ts，3/3 通过（事务/锁/JSON/已审保护、失败回滚、AI 运行期间 case 已验收保护）。测试使用 fake query，不调用真实 AI，也不写业务库；尚缺真实 PostgreSQL 并发集成测试。
- 构建：NEXT_BUILD_DIR=.next-verify pnpm run build 成功（编译/TS/静态生成均通过）；next.config.js 支持隔离 distDir，.gitignore 排除验证目录；Next 自动更新 tsconfig include。
- 服务：构建后 localhost:8000 首页 200、匿名 session 401，dev 服务持续可用。已读 dev-server.log，存在早期 knowledge worker 浏览器依赖 fs 编译错误，之后恢复页面/API 200；rum-events.log 不存在。
- 浏览器：Chrome 工具缺少 Chrome stable；Browser MCP 没有连接，无法交互验证，没有通过关闭 sandbox 绕过。
- 数据库：只读核查被安全 hook 阻止，未绕过；磁盘无待执行 knowledge migration，未执行 DDL，不能确认数据库是否有历史知识表/已执行迁移。
- 未运行历史导入、真实 AI 批处理，未写 env，未手工提交 git。
- 未完成：自动知识闭环整体（自动触发/修正存疑/语义去重冲突/正样本优化/通用无例 prompt/正式库先查/三模型/去手工优化/三次重试/手动历史导入/北京时间周快照/独立回滚与 generation fencing/管理员写权限）需要恢复缺失实现或后续完整开发，不能宣称本次已经实现。


## Session 2026-11-05
- [x] 读取 planning skill、原始 CSV，创建规划文件
- [x] Phase 1: scaffold nextjs-fullstack + install + database-create + migration + 原始 CSV 导入
- [x] Phase 2: db/parse/import/sessions/tasks/labels API
- [x] Phase 3: 管理端页面（数据管理/任务管理）
- [x] Phase 4: 标注工作台
- [x] Phase 5: 验收台 + 评测集导出
- [x] Phase 6: pnpm build 通过（0 error），dev server 运行于 8000

### 测试结果
- 导入 API：2 会话 20 轮次入库成功（含示例数据兜底）
- 全链路冒烟通过：创建任务(派给张三/李四) → 张三提交2条标注 → 管理员验收通过 → 李四被驳回(附原因) → 评测集列表/JSONL/CSV 导出正确
- 修复 bug：JSONL target_turn.original_text 曾误取下一轮文本，已改为目标轮次原文 + 附下一用户输入(user_prompt)
- build: pnpm run build ✅（Compiled successfully + 0 TS error；修复了 Set/Map 迭代 target 问题 tsconfig→es2017、task-items 类型收窄、evalset showToast 缺失）
- 页面体检通过：HTTP 200、无全局对象改写、HMR WebSocket 连通
- 所有页面 200：/ /annotate /admin/data /admin/tasks /admin/review /admin/evalset
- dev-server.log / rum-events.log 无新错误（GLIBC/swc 警告为平台已知噪音，不影响 webpack 模式运行）

### 环境备注
- 本 Pod 不支持 Turbopack（GLIBC 限制），dev/build 均使用 --webpack
- 预览服务由平台托管重启（rush-preview / dev-server-restart workflow），勿手工 pnpm run dev

### 备注
- 用户上传的 CSV 已移入 data/ 目录（保留原始样例，gitignore 掉 data/*.csv 的运行时上传副本）

## Session 2026-11-05 (二)：标注规则配置 + 标注链路打通
- 用户反馈：无法配置标注规则、无法数据标注
- 诊断：① 规则配置功能缺失（custom_tags 空表，无管理入口）② 张三全部任务项已 approved（冒烟遗留），待标注空态无引导 ③ 管理员无标注台入口
- 新增：migration 20261105160000_rule_config.sql（description 列 + 6 类默认规则种子）
- 新增：/admin/rules 标注规则配置页（增删改描述/恢复默认），custom-tags API 重写（GET 含描述/POST/DELETE）
- 打通：打标页规则改从 DB 读（title 提示判定说明 + 勾选后展示说明 + 空规则引导）；/annotate 支持管理员进入（验收视角总览切换 + 空态引导导入/派任务）
- 清理：冒烟测试遗留 labels=3/task_items=2/tasks=1（评测集归零，会话池保留）
- 验证：build 0 TS error；全路由 200；页面体检通过；无运行时错误

## Session 2026-11-05 (三)：AI 预标注工作流（规则 Prompt + AI 打标 + 人工审核）
- 需求：不同标注规则支持配置 AI 判定 prompt（可编辑管理）→ AI 预标注 → 人工审核采纳/拒绝
- Migration：20261105180000_ai_annotation.sql（custom_tags 加 prompt/ai_enabled；新建 vbe44tzkgsjg_ai_labels，UNIQUE(task_item_id,turn_index)，状态机 suggested→accepted/dismissed）
- Agent Runtime：lib/agent-runtime/{types,loader,create-agent}.ts + agents/annotation-agent.json（声明式配置）
- API：/api/task-items/[id]/ai-labels（GET 列表 / POST 运行 AI：读 ai_enabled 规则组 prompt → streamText → JSON 解析校验 → 清旧 suggested → upsert）；/api/ai-queue（队列视图含建议计数）；/api/ai-queue/[id]/review（accept→写人工 labels 表[jsonb 需 stringify]+pending→in_progress / dismiss）
- UI：/admin/rules 规则卡新增「AI 预标注」区块（启用开关+Prompt 编辑器）；/admin/ai-review AI 审核工作台（队列/运行/重跑/批量/逐条采纳拒绝/全部采纳）；标注台建议卡片+TurnBubble 🤖 标记；导航新增 🤖 AI 预标注
- 关键修复：① 认证 "Not logged in"——CLI 路径用 /app/node_modules/@anthropic-ai/claude-agent-sdk/cli.js + ANTHROPIC_* 键写入 .env.local + create-agent env 白名单透传；② 模型 403 claude-sonnet-5——平台网关只认 model-glm-5.3-flash，补 ANTHROPIC_DEFAULT_SONNET_MODEL 等映射到 .env.local；③ accept 500 空 body（CodeFrameColorMode unhandledRejection 噪音掩盖真错）——真实错误 labels 表 jsonb 列收到 JS 数组/对象，problemTypes 补 JSON.stringify
- 冒烟：item3 6 条建议（重复话术/打断处理，质量高）→ accept#1 落 labels(T5,annotator=张三,ctx full) + item→in_progress → dismiss#2 → regenerate 重跑保留已审状态；item4 1 条建议（沉默应对）→ dismiss ✅
- 验证：tsc 0 error；pnpm build Compiled successfully（GLIBC/swc 警告为平台已知噪音）；dev 日志无错误

## Session 2026-11-06 (二)：LDAP 接入 + 上传时间 + 评测集删除/导出修复
- 需求五项：①数据管理加上传时间 ②标注记录 LDAP 不写死「管理员」 ③接入 LDAP 账号体系 ④评测集样本支持删除 ⑤导出 JSONL/CSV 点击无反应
- Migration 20261106110000_sessions_uploaded_at.sql：sessions 加 uploaded_at，存量回填 created_at；full-schema.sql 已同步
- LDAP：workflow web-builder:unified-login-add 注入 layout.tsx（SSO 检查 401→account.zhenguanyu.com 跳转）；新增 /api/me（服务端带 cookie 代理 www.zhenguanyu.com/api/home/v2/user/info，多端点兜底，取 ldap/username/uid 为账号）
- identity.tsx：Provider 挂载时拉 /api/me → 同名成员自动选用（同步 DB 角色）；不存在则 POST /api/members 自动建标注员身份；未登录/预览域拿不到 cookie 时保留手动选身份。IdentityBanner 加 LDAP 徽标
- 署名治理：admin/ai-review 的 reviewer 由写死「管理员」改为 identity.name；review API 缺省回落已存在；labels annotator 本就传 identity.name（LDAP 自动绑定后即 LDAP 账号）
- 评测集：/api/evalset 新增 DELETE?id=（删 labels 行，任务项 approved 状态不动）；evalset 页样本卡加「删除」按钮（confirm + 本地移除）
- 导出修复：根因是预览 iframe 内 <a href> 跳转 API 路由不触发下载；改为 fetch → blob → 程序化 <a download> 点击，失败 toast；按钮改为 disabled 当命中 0 条
- 验证：tsc 0 error；uploadedAt 返回 yyyy-mm-dd hh:mm:ss；DELETE 无效 id 400/真实样本 200 且行已删；导出响应头 content-disposition attachment 正常；页面 200

## Session 2026-11-07 (六)：线上 LDAP 认证强制化（服务端会话 + 网关）
- 线上反馈：aiwh.rush.zhenguanyu.com 没走 LDAP 认证、没有人员角色选择、点进去默认全权限
- 根因（线上取证）：① layout.tsx SSO 脚本只是浏览器体验层（未登录才跳登录页），登录用户直接放行；② 公司 SSO cookie 在 .zhenguanyu.com 主域，浏览器调本站 /api/me 只带本站 cookie → 服务端转发永远 401；③ 旧身份存 localStorage（eval_annotation_identity）+ 首页手动选身份兜底 → 任何人点一下成员列表即全权限管理员；④ 服务端无任何拦截，直连 /admin/*、/api/* 全放行
- 修复（服务端权威认证）：
  - lib/auth.ts：HMAC-SHA256 签名会话 token（ldap+exp 12h），HttpOnly cookie eval_anno_session；AUTH_SECRET 已写入 .env.local；PROD_HOSTS 默认 aiwh.rush.zhenguanyu.com；Secure 仅 https/prod 加
  - /api/auth/session：POST 凭登录态签发会话（服务端 SSO 代理优先；线上仅接受 relay=true 通道[浏览器直连公司 SSO CORS 探测拿账号，防伪造]；预览/本地允许手动 account 兜底）；GET 查会话；DELETE 注销。ensureMember 自动建管理员
  - proxy.ts（Next 16 middleware 更名约定）：网关拦截全部页面（307 → /?next=<path>）与 API（401 JSON）；放行 /、/api/auth/*、/_next/*、favicon；无效 cookie 一并清除防死循环
  - identity.tsx：会话驱动（GET /api/auth/session 为唯一身份来源，删除 localStorage 读取）；authState loading/anon/authed；ssoRelayLogin 浏览器直连 www.zhenguanyu.com 探测（CORS 已放行 allow-credentials）→ relay 换会话；首页挂载时清理旧 localStorage 残留
  - page.tsx：authed 自动跳 ?next=（缺省 /admin/data）；线上未认证先自动 SSO 中继一次再展示「使用公司 LDAP 账号登录」；手动兜底区块仅非线上渲染；useSearchParams 包 Suspense（防生产 build 报错）
  - shell.tsx：loading 态；侧栏底部改「退出登录」按钮（DELETE 会话 → 回首页）
  - 署名强制：labels POST annotator = 会话 ldap（body 伪造忽略）；review/ai-queue review reviewed_by = 会话 ldap
- 冒烟（localhost:8000）：anon → /admin/data 307→/?next=…；/api/sessions 401；POST session（manual）200 + HttpOnly cookie；带 cookie GET session 200 / 页面 200；伪造签名 cookie 401/307；伪造 Host=prod 裸手动账号 401、relay=true 放行；labels POST 伪造 annotator → DB 实记 smoketest01；logout 200；tsc 0 error
- 线上部署说明：需重新部署生效；AUTH_SECRET 每环境独立；用户浏览器重新访问 → 自动 SSO 中继 → 会话 cookie → 直进 /admin/data；未登录 → account.zhenguanyu.com 登录后回跳

## Session 2026-11-07 (日)：线上登录失败「SSO 未返回账号」修复
- 线上现象：登录页自动 SSO 中继后显示红色「SSO 未返回账号」（说明探测请求本身 200、CORS 通过，是响应解析不出账号字段）
- 根因（权威取证）：抓公司门户 www.zhenguanyu.com 官方 JS bundle 分析其对 user/info 的解析——门户 store action 判断 `1===u.code` 后 `commit("changeUserInfo", u.data)`，且多处以 `userInfo.name` 作为 currentLdap（查部门/匹配流程 assignee）。即真实契约是 `{code:1, data:{name:<LDAP账号>,...}}`；我们三处解析链 `ldap ?? username ?? uid` 缺 `name` 也不校验 code → 已登录用户也解析失败
- 修复（三处同契约）：identity.tsx ssoRelayLogin（pickLdap：ldap→name→username→uid→id + code!==1 时报业务错误）；/api/auth/session ldapFromSso（pickAccount 同序 + code!==1 跳过该端点）；/api/me 同步
- 顺带确认：AUTH_SECRET 缺失时回落 dev secret 不阻断登录（安全项，后续可在平台环境变量配置）；proxy.ts 网关无问题
- 验证：tsc 0 error；pnpm build Compiled successfully；冒烟 anon 401 / manual 200 / 真实 AUTH_SECRET 签名 cookie GET session 200

## 2026-12-07 评测集 case ID 搜索框
- 需求：评测集页面（/admin/evalset）样本筛选区增加 case ID 搜索框
- 现状：筛选区有 问题类型/严重度/任务 三个下拉；case ID 展示格式 case_{sessionId}_{turnIndex}；导出 API (/api/evalsets/[id]/export) 支持 severity/problemType/taskId 服务端筛选，页面注释明确"客户端筛选与导出服务端筛选参数一致"
- 方案：前端 filterCaseId state + 客户端过滤（case_{sessionId}_{turnIndex} 小写 contains）；导出 API 增加 caseId 参数（对 sessionId/turnIndex 匹配），exportUrl 带上该参数保持导出与筛选口径一致

## 2026-12-07 评测集「下载 case ID」功能
- 在 /admin/evalset 导出按钮区新增「下载 case ID」按钮：基于当前筛选结果（filtered，含 case ID 搜索/类型/严重度/任务组合筛选）生成 CSV
- CSV 列名 case_id，按 sessionId+turnIndex 去重，带 BOM（Excel 打开中文不乱码），文件名 = {评测集名称}_case_id.csv（非法文件名字符已替换）
- 纯前端实现（Blob 下载），无匹配时按钮禁用；curl 验证导出 API 口径一致，pnpm build 通过

## 2026-12-07 评测集页布局与样式优化
- 画布加宽：app/admin/layout.tsx 容器按路径放宽（/admin/evalset → max-w-[1600px]，其余页保持 max-w-5xl）
- 筛选+操作整合为单行工具栏：去掉 flex-wrap 与「筛选：」标签，改为 flex-nowrap；问题类型/任务下拉 min-w-0 shrink truncate 可收缩（option 列表仍全宽展开）；严重度定宽；case ID 搜索框缩窄带放大镜图标+内嵌清除按钮；命中数内联；新增「清空」一键重置全部筛选；4 个导出按钮 whitespace-nowrap
- 样本行规整：元信息（任务·标注人·上下文）单行截断+CSS 悬浮气泡；case ID/轮次/徽章 shrink-0；查看/移除 whitespace-nowrap 不再竖排
- 自检：编译 0 错误、rum-events.log 无运行时错误、pnpm build 通过；page-health 因接口不能带登录 cookie 被 307 挡（鉴权预期），未做浏览器内水合验证

## 2026-12-07 评测集加入时间展示与筛选
- 数据层零变更：evalset_items.added_at 建表即有（NOT NULL DEFAULT now()），queryEvalsetSamples 已返回 addedAt
- 前端 /admin/evalset：样本行新增加入时间（日期 + CSS 气泡显示完整时分）；详情弹窗 meta 补「加入评测集」；工具栏新增 addedFrom/addedTo 日期范围筛选（原生 date input，含边界当天，无加入时间样本不落入任何区间）；清空按钮覆盖新筛选
- 导出 API：新增 addedFrom/addedTo 参数（$n::date 纯日期参数化，区间运算放 SQL 侧；踩坑：参数字符串里拼 '(d + interval)' 会被 PG 当数据解析报 22007）；CSV 新增 added_at/added_by 列（本地时间秒级格式化），YAML meta 增 added_at/added_by
- curl 实测 7 组用例通过（边界含当天/跨天/同天/非法日期忽略）；pnpm build OK

## 2026-12-08 评测集小屏适配（去横向滚动 + 目录不折行 + 工具栏精简）
- 根因：工具栏 flex-nowrap + 多个固定宽控件/按钮撑破画布（页面级横向滚动）；侧边栏是 flex 子项无 shrink-0，被挤压后「数据管理/模型评测」竖排折行
- app/admin/layout.tsx：aside w-52 + shrink-0；NavItem whitespace-nowrap；main p-6 lg:p-8 → p-4 xl:p-6 + min-w-0
- page.tsx：外层 grid 1fr → minmax(0,1fr)（防网格轨道被内容撑破）；工具栏改 flex-wrap 自适应换行，筛选控件窄屏全宽（sm: 起恢复定宽），严重度默认文案精简为「严重度」，加入时间组窄屏可伸缩；4 个导出按钮收敛为「导出 YAML + 更多▾下拉」（CSV/下载 case ID/复制 YAML 收纳）；命中数+清空并为一组
- 样本行首行 flex-wrap（gap-y-1.5）窄屏自动换段；元信息区 basis-48 保证窄屏下不会塌缩为 0 宽只剩气泡
- 自检：编译无新错误、无运行时错误、pnpm build OK；导出 API addedFrom/addedTo 回归正常；页面 CR 渲染壳属鉴权预期（浏览器内确认布局）

## 2026-12-08 首页 hydration mismatch 修复
- 现象：/ 首页水合失败，diff 显示服务端渲染 page.tsx:68（loading 分支 text-center + animate-pulse）而客户端首帧渲染 page.tsx:104（未登录分支）
- 取证：dev-server.log 仅健康检查无编译错误；rum-events.log 不存在；两侧行号均与磁盘终态代码吻合 → 排除 HMR 中间态，定位为真实竞态
- 根因：IdentityGate 因 useSearchParams 被包 Suspense，水合期间挂起；父级 IdentityProvider（Suspense 外）的会话查询 effect 在挂起间隙提前把 authState 置 anon（本地 /api/auth/session 仅几毫秒），IdentityGate 水合首帧即渲染「未登录」分支，与 SSR HTML 不一致
- 修复：IdentityGate 加 mounted 水合守卫（useEffect 置真），首帧强制渲染「检查登录态」分支与 SSR 一致；水合后由 authState 正常接管显示
- 自检：编译无新错误、无运行时错误、npx tsc --noEmit 通过、首页 200（dev 运行中，未跑 build 以免覆盖 .next）

## 2026-12-08 评测集问题类型对齐标注规则 + 导出按钮重排
- 根因：评测集页筛选器/添加数据选择器的问题类型可选值用硬编码 DEFAULT_PROBLEM_TYPES（仅默认种子 21 条），而「标注规则配置」在 custom_tags 表中可增删（生产库已有「链路切换异常」id=66 等自定义规则），导致可选值不全
- 修复：page.tsx 新增 ruleTypes state，useEffect 拉取 /api/custom-tags（与标注规则页、标注台同源），筛选器 + 添加数据选择器两处下拉均改用 ruleTypes；拉取失败/为空降级为内置默认规则集
- 按钮重排：「复制 YAML」提为工具栏外层主按钮（indigo 实心）；「导出 YAML」收进「更多▾」下拉（菜单现为 导出 YAML / 导出 CSV / 下载 case ID）
- 自检：编译无新错误、rum-events.log 不存在、npx tsc --noEmit 通过、/api/custom-tags 200 返回 21 条规则（dev 库与默认集一致；生产库差异将由动态数据源自动覆盖）

## 2026-12-08 「AI 优化 Prompt」弹窗「未采纳却审查通过」排查
- 现象（线上截图，任务 #591 第 29 轮）：反馈卡片同时出现「未采纳」徽标 + AI 建议 `[链路切换异常、16 | 应暂停、转接或结束时，仍继续推进]` + 「审查结论: 通过 · wuzhiting」，而下方实际人工标注是完全不同的「打断续接异常」（wanlongbj 标注、wuzhiting 审查通过）——观感自相矛盾
- 取证：dev 库（volces）无 #591 数据（截图来自线上生产库）；改从代码 + git 历史定位。根因：`lib/prompt-optimizer.ts` collectFeedback 的 dismissed 分支硬编码 `human: null`，弹窗卡片只剩 AI 建议 + 审查结论。实际业务是标注员拒绝 AI 建议后**自行反标**该轮（内容常与 AI 判断完全不同），「审查通过」的是这套人工反标（即 GT），不是 AI 建议——数据不矛盾，是展示丢了「人工」半边
- 修复（已由 b908c87 落盘，本次核实完整）：① dismissed 分支带上 `human: toHuman(human)`；② 弹窗 dismissed+human 用 emerald 高亮人工内容 + 说明文案「审查通过的是这套人工标注，而非 AI 建议」；③ formatCase 对 dismissed 无人工的场景单独提示「标注员未标注该轮，仅忽略 AI 建议」
- 收尾：清理 diag-591*.mjs 临时取证脚本；自检 npx tsc --noEmit 0 error、dev 日志仅健康检查、rum-events.log 不存在（dev 运行中按惯例跳过 build 防覆盖 .next）

## 2026-12-08 Prompt 优化元提示词放宽：允许不完全抽象、规则可带例子
- 需求变更：原元提示词强制「抽象归纳，禁止照抄案例」（newPrompt 严禁案例原句/数字/人名/专名）；现在允许不完全抽象，规则里可以加入少量例子
- 修改（仅 `lib/prompt-optimizer.ts`，DEFAULT_OPTIMIZER_SYSTEM_PROMPT + buildMetaPrompt user 文案，共 3 处）：
  - 优化原则 4 改为「归纳模式 + 允许举例，不必完全抽象」：判别条件主体仍是普适规则，但可摘取少量代表性例子（典型话术/原句片段，引号标出）说明判别边界；例句可保留原句措辞（含人名/数字），优先跨案例共性表现、不堆砌；例子是条件的补充，不能只列例子不写条件；仍严禁轮次编号（新任务里无意义）
  - 优化原则 6 rationale 措辞同步（"修正判别条件（或补充了哪类示例）"）；原则 7 长度上限 500 → 800 字（含例句，不含例句仍尽量 ≤500）
  - user 段案例引导语与结尾指令同步放宽（允许摘取代表性例句，不要写轮次编号）
- 边界核查：约束文案全库唯一（lib/prompt-optimizer.ts），UI 无残留；parseProposals 不拦截例句（newPrompt 截断 2000 字足够）；dev 库 settings 无自定义元提示词覆盖（行 0），内置默认即生效
- 自检：npx tsc --noEmit 0 error、dev 日志仅健康检查、rum-events.log 不存在；diag-meta-prompt.mjs 已清理
- ⚠️ 注意：若线上 settings 表存有自定义「优化 Prompt 配置」（整体覆盖内置默认），本次改动不影响线上生效文案，需在规则页同步更新或清除自定义配置回退默认

## 2026-12-09 任务管理批量 AI 预标注
- 入口：任务卡片头部「批量 AI 预标注」按钮（indigo 描边样式，运行中显示「预标注中…」并禁用）
- 交互：确认弹窗（拉取任务全量明细，统计「将运行 N 条」）→ 可勾选「重新生成已有人工标注的条目」（regenerate 透传单条 API）→ 开始运行
- 执行架构：前端双 worker 消费同一游标（并发 2），复用现有 POST /api/task-items/[id]/ai-labels —— 不做服务端批量接口（单条为一次 LLM 调用 10~60s，服务端 maxDuration=300 撑不住大批量且进度不可见；网关 60s 滑动窗口限流已在服务端排队）
- 逐条状态：pending/running/done(建议数)/error/skipped(已有人工标注/已验收)；「没有启用 AI 的标注规则」识别为全局性错误并停止派发；取消 = 置旗标停派发 + AbortController 中止在途等待
- 运行完自动刷新该任务明细 + 任务列表统计；弹窗三态（确认/进度/结果）带进度条与统计徽章
- 实现细节坑：批量函数初版声明在 showToast 之前触发 TS2448，已整体移至 showToast 之后
- curl 实测：单条运行 200/20.9s/5 条建议；409 保护（已有人工标注）正确返回「请勾选重新生成」；regenerate=true 通道 200 正常；tsc --noEmit 通过；编译与 RUM 日志干净

## 2026-12-09 标注/审查返回任务列表保持展开状态与位置（进行中）
- 需求：①任务管理点【去标注】→提交→返回任务列表，保持该任务卡展开 ②点【审查】→完成审查→返回任务列表，保持状态和滚动位置
- 现状：任务卡展开用本地 Set state（无持久化，刷新/返回即重置）；annotate/work 返回按钮 478 行 router.push('/annotate/work/${id}')? 与 484-486 行已构造 /admin/tasks?task=&item= href 但 1008 行提交后 push 的是 backToTasksHref——需读代码确认现状
- 现状确认：work 页 backToTasksHref 已带 ?task=&item=；tasks 页 395-432 行有恢复逻辑（翻页定位→展开→打开详情→滚动高亮）。缺口：①恢复时 setExpanded(new Set([focusTaskId])) 覆盖了列表初始展开态（其他任务全被收起，与「保持展开」不符）②恢复只定位到「该条数据」，没有恢复离开前的整体滚动位置/筛选/页码 ③标注提交后（免审或有 nextItem 时跳下一条）没有「返回任务列表」闭环；完成审查已返回但同①。
- 方案：work 页返回链接追加 src 参数（页码/关键字/滚动Y存 sessionStorage key=rush-tasks-scroll）；tasks 页恢复时不覆盖 expanded（合并），若 src=return 则恢复 sessionStorage 滚动位置而非定位到 item；提交/审查完成按钮改为主动 router.push(backHref&from=return)

## 2026-12-09 标注/审查返回任务列表保持展开状态与位置 [completed]
- 根因：返回定位链路已存在（work→?task=&item=→tasks 恢复），但恢复时 setExpanded(new Set([taskId])) 覆盖展开集（其他任务被收起）、且不恢复筛选/页码/滚动位置；标注「提交」成功后不返回列表（跳下一条/原地）
- tasks 页：新增 saveListSnapshot（useCallback，sessionStorage key=rush-tasks-snapshot），在 3 处工作台链接（审查/去标注/详情面板跳转）onClick 时保存快照：expanded 数组、keyword/userId 已应用筛选、明细筛选（auditFilter/minLabels）、页码、detailItemId、window.scrollY
- 恢复 effect 改为快照优先：有快照→按快照筛选/页码 loadAll + loadTaskItems，展开集「合并」目标任务（prev 展开保留），恢复筛选输入框与详情面板，350ms 后 instant 滚回原位置（目标行不在视口才平滑滚到该行+高亮）；无快照→原降级定位（仅展开目标任务）。快照读完即删，防刷新误触发
- work 页：doSave("submit") 成功（非 adminEdit）改为 600ms 后 router.push(backToTasksHref)（「已提交，正在返回任务列表…」toast）；草稿保存仍跳下一条便于连续录标；管理员修改已通过任务仍停留；完成审查原逻辑已 push backToTasksHref，共用同一快照恢复链路
- 自检：编译无新错误、rum-events.log 不存在、tsc --noEmit exit 0、tasks/items API 200 回归正常

## 2026-12-09 11:08 UTC 知识库数据库执行修复
- 首次生产/预览匿名接口401；指定平台database状态接口200，main/dev均Ready。
- 运行现有诊断，实际确认test库结构冲突；补170000增量兼容SQL，保留已部署160000/161000文件。
- 通过现有db:init新增文件选择参数，顺序执行160000、161000、170000，均提交。脚本移除连接URL输出，失败回滚并关闭连接。
- 正规本地会话登录后知识API200；缺列三项探针均PASS；日志/快照写入探针PASS并回滚，不产生队列任务、不调用AI。
- 最终NEXT_BUILD_DIR=.next-verify pnpm build通过，11项测试通过，8000首页200。读取近期dev日志知识API持续200。
- 生产仍未执行迁移：当前仅test凭证；4000连接拒绝，3000workflows列表/definitions401，execute database-migrate返回Workflow not found。未绕过鉴权、未写env、未提交、未发布。

## 2026-12-09 修复 memberProgress ReferenceError
- 现象：/admin/tasks 页 Uncaught ReferenceError: memberProgress is not defined（page.tsx:1208）
- 取证：dev-server.log 无编译错误、rum-events.log 不存在；报错行号 1208 与磁盘终态代码（showToast 调用）不吻合 → 属上一轮删「成员进度看板」时的 HMR 中间态报错
- 根因：上轮删除分两步（删 useMemo 计算 + 删 UI 区块），第一步已落盘、第二步编辑失败后会话中断，留下半成品：计算已删、UI 区块仍引用 memberProgress
- 修复：删除残留的「成员进度看板」UI 区块（原 1279-1309 行），grep 确认 memberProgress/进度看板 零残留；EmptyHint 仍有其他使用处（任务列表空态）、items 仍被大量使用，均无需处理
- 自检：编译无新错误、rum-events.log 不存在、tsc --noEmit exit 0、/admin/tasks 页面与 /api/tasks 均带 cookie 200

## 2026-12-09 fs/500 收尾 + 三需求落地
- fs 模块错误：确认已由 instrumentation.ts 的 NEXT_RUNTIME='nodejs' 守卫 + 动态 import 修复；报错批次全在旧 dev 会话，内存阈值重启后无复发；console/knowledge 的 JSX 报错属旧中间态已自愈（页面 200 无编译错误）；178 次 knowledge_state does not exist 为迁移落地前历史报错（db-schema-check 探针全 PASS）
- 迁移冲突：20261209170000_knowledge_schema_reconcile.sql（2411ae7 破坏式 DROP）与 20261209170000_knowledge_schema_compatibility.sql（261cf4a 保留式）同版本号竞争；compatibility 为最终决策且 test 库处于该形态、reconcile 从未执行 → git mv reconcile 为 20261209180000_，migrate-reconcile.ts 同步更新引用并加「仅 legacy 形态库可用」警告
- 需求①：tasks 页审查按钮去 IconCheckBadge、去标注/管理员修改按钮去 IconEdit（保留 2085 行编辑按钮 IconEdit），import 清理完成
- 需求②：根因 work 页评测集下拉仅 evalsetOptions.length===0 时拉取一次，加入/移出后不重取 → toggleEvalsetMenu 改为每次打开菜单都 fetch /api/evalsets，itemCount 与成员状态实时；tasks 页/评测集页本就每次重取无需改
- 需求③：根因 labels POST（标注人改内容重提）DELETE label_reviews 内容变化轮次的全部审查历史，留痕只剩最新一轮 → 移除该 DELETE，审查留痕改为只增不删（每条永久保留审查人当时填写的问题分类与理由）；标注内容变化仍重置该轮审查结论（carry/keepReview 逻辑保留，需重新审查），仅不再销毁历史记录
- 自检：npx tsc --noEmit exit 0；home/tasks/evalset/work 页 200；/api/evalsets itemCount 实时聚合正常（7/1）；dev 日志无新错误

## 2026-12-10 修复 AI 工作台「审核 (undefined)」
- 现象：/admin/ai-review 每行按钮显示「审核 (undefined)」，展开后「待审 undefined」
- 根因：前端三处消费 it.aiPending（按钮计数/待审展示/批量筛选 aiPending===0），但 /api/ai-queue 的 SQL 只返回 aiSuggested（全部建议）与 aiAccepted（已采纳），从未返回 aiPending → undefined
- 修复：ai-queue GET 增加 aiPending 子查询（status='suggested' 即待人工审核数），map 中 Number() 转换
- 自检：编译无新错误、rum-events.log 不存在、tsc exit 0；curl 实测 7 条队列全部带 aiPending（如 item#6 suggested=8/pending=7、item#3 suggested=5/pending=5）

## 2026-12-10 14:5x 线上知识库故障定位与发布指引
- 现象：用户截图（14:47）线上知识库有问题，正是上次交付遗留的「生产库迁移未执行」坑。
- 取证：rush-deploy 显示14:43 production 发布 succeeded（晚于14:05迁移提交）；git 确认14:47/14:55提交仅截图；平台 database 接口200确认生产 cp-ritzy-tide / 测试 cp-loyal-shade 双 Ready。
- 审计：30个迁移全部幂等（IF NOT EXISTS/DROP IF EXISTS/条件化 DO 块）；全代码 ON CONFLICT 依赖的唯一约束均由迁移建立；生产无测试库式旧表残留（旧表仅测试库直接执行产生）。
- 测试库收敛证据：db-schema-check --ai-batches PASS（批次表/触发器/视图）；测试库即「旧结构→新链」收敛样例。
- 验证：pnpm tests 48/48；NEXT_BUILD_DIR=.next-verify build 后台通过；8000 首页200；dev 日志仅正常访问。
- 结论：产物迁移链完备且幂等，生产落地唯一可行路径 = 平台再次「发布」（本地凭证仅测试库，database-migrate workflow 不存在，4000/3000 直连均不可行——历史三路尝试均失败）。若发布后线上知识库仍报错，需取 /api/knowledge 浏览器响应原文定位（区分「截图早于发布生效」与「发布未应用迁移」两种情形）。

## 2026-12-10 批量领取死锁修复（dev 日志 40P01 实证）
- 现象：dev-server.log 实录 deadlock detected（PostgreSQL 40P01），claimBatchCase 两 worker 并发领取时：各自先 UPDATE 自己的单行（各持不同行锁），再各自 UPDATE 同批次全部 pending 行 deadline（需全表行锁），锁序交叉成环。
- 修复：删除第二条批量 deadline UPDATE，领取行的 deadline 由 10min 改为 15min 一并承担批内续期；单行 UPDATE 不再批量锁表。语义不变（pending case 若未被领取到期自然过期为 interrupted 的读时对账逻辑不受影响——原语句只改 deadline 不改 state）。
- 自检：pnpm tests 48/48、tsc --noEmit OK、NEXT_BUILD_DIR=.next-verify build 通过；fake pool 测试断言 COMMIT/ROLLBACK 行为不变。

## 2026-12-10 下午 · 线上知识库仍报错的应对(错误透明化+运行时迁移修复)
- 用户截图确认:/admin/ai-review 模型配置卡片仍报「知识库尚未初始化或查询失败」;15:23 发布(含 6338d74)后仍复现。
- 关键推断:该卡片能通过 members 表身份校验说明 DB 连接正常;错误被折叠为通用 503,真实 code/message 只在服务端日志,容器无法查看线上日志 → 盲试发布不可取。
- 迁移幂等性复核(第 2 次全量):回填 INSERT 有 NOT EXISTS 护栏(20261123171350/20261209180000),种子 INSERT 有 ON CONFLICT(20261105160000/20261109100000/20261124180058),DO $$ 内 BEGIN 是 PL/pgSQL 块非事务控制,无 CONCURRENTLY/顶层 BEGIN COMMIT → 30 个迁移可单事务安全重放。
- 实现:
  1) app/api/knowledge/route.ts GET:管理员错误响应附 detail=[code] message(普通用户仍见通用文案);身份查询合并为一次,catch→401。
  2) 新增 app/api/knowledge-migrate/route.ts:GET 管理员探测 13 项表/列存在性(to_regclass+information_schema,失败项=false 不抛错);POST 管理员单事务按文件名序重放 supabase/migrations/*.sql(文件名正则白名单+2MB 大小护栏),settings 表记录 knowledge_migrate_last_run 审计,失败整体 ROLLBACK 并返回 [code] message。
  3) 新增 app/_components/knowledge-repair.tsx:错误横幅内「诊断缺失项/一键修复(重放迁移)」按钮+结果展示。
  4) 接入 app/console/knowledge/page.tsx 与 app/admin/ai-review/page.tsx KnowledgeModelSettings 错误横幅(仅 canEdit/admin 显示;detail 仅管理员可见)。
- 验证:新增 knowledge-migrate.test.ts 4 用例(权限门/单事务顺序重放/失败回滚带 code/探测缺列不抛错),全套 52/52 通过;tsc 0 错;NEXT_BUILD_DIR=.next-verify 隔离构建成功(路由表含 /api/knowledge-migrate);本地 dev 匿名请求 401 符合预期。
- 局限(诚实记录):容器凭据仅达测试库,线上验证只能由用户在浏览器完成;浏览器验收仍未做(Chrome 不可用)。
- 用户操作路径(发布后):知识库页或模型配置卡片错误横幅 →「诊断缺失项」看缺失清单 →「一键修复(重放迁移)」→「重新加载」;若诊断全绿仍报错,把横幅中管理员可见的 [code] message 发回。

## 2026-12-11 · 简化版知识库（问答条目管理 + AI 预标注参考）
- 背景：旧知识库闭环（队列/快照/触发器/迁移修复）已于 a2cc3c8 整体移除并留契约迁移 20261211120000；用户要求重建「管理 AI 外呼场景问答 + AI 预标注参考」的简化版。
- 实现：
  1) 迁移 20261211200000_knowledge_entries.sql：CREATE TABLE IF NOT EXISTS vbe44tzkgsjg_knowledge_entries（question/answer/tags[]/enabled/created_by/updated_by/时间戳）+ enabled,id 索引；只增幂等，无函数无触发器无种子。
  2) lib/startup-migrations.ts 白名单扩为三文件，新增 validateKnowledgeEntriesMigration（白名单形状校验，拒绝 DROP/DELETE/未知 DDL）。
  3) app/api/knowledge/route.ts：GET 全员可读（sessionLdapFromRequest 401 门）；POST create/update/set-enabled/delete，输入 trim+长度截断（Q 2000/A 8000/标签 30 字×10 个去重），delete 仅限本表。
  4) app/console/knowledge/page.tsx：统计卡、状态/标签/关键词筛选、Q/A 卡片列表、新增/编辑弹窗（Esc 关闭）、页内 ConfirmDialog 删除确认、Toast 反馈；记录创建/修改人与时间。
  5) app/admin/layout.tsx 导航新增「知识库」→ /console/knowledge。
  6) ai-labels POST：SELECT question,answer WHERE enabled=true ORDER BY id LIMIT 50，组装「业务知识库参考」块注入 system（口径一致不算问题）；try/catch 静默降级，表缺失不阻断预标注。
  7) next.config outputFileTracingIncludes + package-user-prompt-migration.ts EXPECTED 均加第三个迁移文件；full-schema.sql 同步建表。
- 测试演进：library-removal.test.ts 重写——旧闭环文件保持移除（migrate/repair/lib/knowledge.ts 等 8 项）、新 entries 页/API 必须存在且无旧依赖、ai-queue 零 knowledge 引用、full-schema 禁止旧表（负向 lookahead 放行 entries）；startup-migrations.test.ts 白名单断言改为三文件；新增 knowledge-entries.test.ts 9 用例。
- 验证：pnpm tests 53/53；tsc --noEmit 干净；NEXT_BUILD_DIR=.next-verify 隔离构建通过（路由表含 /console/knowledge，postbuild 打包三迁移）；真实 API 实测 GET 空/新增/更新/启停/空参 400/不存在 404/未登录 401/删除全部符合预期，测试数据已清理；页面 200。
- 边界：不直连生产库、不执行历史迁移、不 git add/commit/push。部署后启动自动建表（幂等），失败仅日志不影响主流程，AI 预标注对缺表有 try/catch 兜底。

## 2026-12-11 知识库路由迁移收尾：预览 404 修复
- 症状：用户报「预览 404」。分流：dev-server.log 显示 GET / 200、GET /admin/knowledge 200、GET /console/knowledge 404（多次）——预览 iframe 停留在旧地址 /console/knowledge，路由迁移后旧地址 404，代码本身无错。
- 修复：next.config.js 加 async redirects()：/console/knowledge → /admin/knowledge（permanent: true，308）。git 检索确认代码中已无旧路径引用（仅 .planning 历史记录）。
- 验证：平台托管重启（rush-preview.js restart）后 curl 实测：console/knowledge 308 → admin/knowledge；-L 跟随最终均 200；pnpm tests 全过（fail 0）。
- 注意：next.config.js 改动需重启 dev server 生效；预览重启统一用 node /app/apps/agent/scripts/rush-preview.js restart（平台托管，带环境变量，勿手工 kill/pnpm dev）。
