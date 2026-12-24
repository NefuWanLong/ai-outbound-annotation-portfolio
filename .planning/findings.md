# 研究发现与技术决策

## 本轮磁盘复核
- 初始git干净，完整核心实现与现有迁移已经落盘。发现save完成条件使用now()：PG该值固定于BEGIN，不能证明事务末尾尚未过期，改为clock_timestamp()，并在COMMIT前再次检查signal。
- 评分返回及审计写入返回后增加取消检查，避免取消后继续派新评分或进入模型。
- schema同步脚本及现有apply脚本使用.schema-sync-record.json作源码同步记录，不是平台迁移账本；现有full-schema sha256与记录1264eb98…一致。本轮未修改记录，不伪装迁移已应用。
- 新增真实限流器排队取消、失败评分drain、完成更新后取消回滚；最终定向54/54。生产匿名307/API401仅证明无权限，仍不能定位761根因。


## 当前核心修复方案（实施前）
- 已证源码：scoreCandidates逐批await；preparing覆盖候选加载及全部评分；audit捕错后永久禁写；completed在模型返回、解析与save事务之前。限流无abort，单次120/150秒timeout不覆盖排队和全链路。批处理有独立15分钟deadline，不能证明单次知识请求成功。
- 生产本轮匿名页307/API401，不能确认761实际中断原因或历史3建议归属。
- 方案：新增可空execution_deadline及状态scoring/validating/saving（旧记录NULL不回填），新请求统一270秒硬期限及请求取消信号，限流可取消，评分有界并发2、失败全批拒绝。阶段写入严格失败不降级；失败写回单独尝试并安全记录。
- completed只由saveAiLabels同一事务更新，校验状态/期限/归属，和建议提交原子化；save前无completed。GET对有明确deadline且过期记录只做可解释timeout投影，不凭旧记录年龄改失败。最近请求覆盖不变。
- 测试均离线fake pool/model，不调用业务数据库；不执行迁移或发布。

## 最新续接：最近请求覆盖展示
- 磁盘已有latestKnowledgeRequest和MIN(created_at)窗口排序，返回最新request完整规则，包含失败/准备/零引用；无删除审计。两页面key随运行开始/结束改变，失败亦刷新；组件取消旧请求写回。
- maintenance旧验证脚本加载业务URL，克隆最新真实completed提取再假设新建恰好1条（第26行）。现maintain优先精确重复（第56/83行），历史重放已插入相同条目，再跑可全部duplicate，0!==1属于过时且依赖业务状态的测试假设，不是本任务覆盖语义失败。未连接库复现，不能断言当时具体历史内容。
- 修复测试安全入口：默认skip，脚本只接受显式KNOWLEDGE_MAINTENANCE_TEST_DATABASE_URL，不加载dotenv或回退业务URL；两连接使用同一隔离URL。旧五结果集成测试尚需专用确定性fixture重写，未为旧断言修改业务。
- 定向8/8；安全全量排除只读PG测试knowledge-review-db，178项177通过、1显式跳过、0失败。不是179项全量全通过。

## 生产761调查（本轮）
- 生产页匿名HTTP307（next=/annotate/work/761），audit API401；Browser MCP无连接，Chrome工具无可执行文件。未获得生产request/建议/网关日志，根因不能确认。
- 源码annotationWithKnowledge在loadCandidates/串行评分前插preparing，随后system=args.system+modules并传run；completed在模型返回即写，早于JSON校验和saveAiLabels。故completed不是落库成功，0准备引用不是未注入的证明。
- save-ai-labels单次运行runId可空，建议行无request_id；历史3建议不能可靠关联最新request，不按时间推定、不回填完成或统计。
- 已修正GET stale为updated_at优先、包含prepared、独立stale_reason而不伪造failure_stage；audit unavailable返回空数组并显式不可用。UI按request_id分组并说明归属/完成边界。
- 未新增DDL、连接业务DB、真实模型调用或历史数据写入；持久任务/租约与建议request关联仍需独立实现，不能声称已解决生产中断。
- 工作区出现外部自动快照：本轮未运行git add/commit/push；检查时业务修改已不在diff，仅新增测试仍为修改。未撤销他人变更。
- 用户报告：24规则、preparing、2026-12-15 18:01:39、0引用、stale_preparing_over_300s、已有3建议。尚未独立验证，不能当作同request证据。

## 实际调用预览修复
- preview共享production的候选pair及12项/70000字符贪心分批，不调用rank/run、不写审计；实际调用数成功=B+1，B=实际分批数，空候选B=0。0.8、每规则3条/10000、全局16000与业务prompt未改。
- 已保存启用规则权威；已有会话读取turn_index/role/text并复用生产转录格式、原始文本排除来源。自定义输入明确模拟，不能确证session身份。
- 排名payload单独展示，不伪造score或空引用结论；最终annotation阻塞，基础system不是最终system。非annotation流程仅片段。
- 注意pnpm tests并非全部离线：含真实PostgreSQL rollback验证。本次误运行两轮，maintenance失败，停止进一步DB测试；不能宣称无数据库写尝试或生产环境已验证。

## 当前：规则与Prompt配置
- 已读取批准计划、planning-with-files技能和rush-database-workflow/AGENTS.md。
- 已核实 app/api/prompt-optimizer-config/route.ts 的 GET/PUT/DELETE 均410，不能恢复。首次猜测 app/api/optimizer-config/route.ts 不存在，已纠正路径。
- knowledge-maintenance.ts semanticMatch 候选超过8直接拒绝；疑似筛选也有8上限，不是旧全库调用。
- knowledge-extraction-core.ts 导出 selectiveMergeStep，内部payload仍有phase:global_merge；不可把该字段误读为无条件全局AI。
- knowledge-preannotation.ts rankingSystem、referenceModule动态文字与JSON序列化均参与实际边界；selectReferences用referenceModule长度计算预算，改模板接入必须保持同一快照与预算语义。
- 迁移必须先文件后执行并同步full-schema；未知库环境不得推定为开发库。

## 本轮知识展示
- GET /api/knowledge 无分页/过滤，返回完整 entries；Tab 用过滤前全量，缺 caseType 沿用 positive；下方保留 shown 筛选后数量。加载/失败无数据不冒充0。
- 实际页面 app/admin/knowledge/page.tsx；布局需兼容 console 与 admin 路径，只扩宽知识页，不改变其他页面。
- 仅 app 前端知识文案改提取，API/lib/prompt不改；review tab字符串是本地展示状态，需同步引用。


## 当前：任务列表 grid
- 原卡片标题和统计/操作使用flex，标题无min-width:0且箭头可压缩；共享admin容器max-w-5xl，固定208px侧栏会使390px内容极窄。
- Browser MCP无连接；Chrome工具缺少可执行文件。生产匿名GET返回307登录跳转，未获得六任务真实内容，不能伪造真实数据。
- 本机/app/node_modules有playwright；搜索无已装chrome/chromium，尝试安装临时浏览器作为替代。


## 当前：横向交互流程
- 已实现原生 details 六处默认收起，正反例并列来源、四处理节点、横向滚动；完整规则与原结果/来源保留。ingesting 仅跟踪实际入库请求，避免新轮请求 busy 被误显示入库处理中。
- 浏览器限制：Chrome executable 缺失，Browser MCP 未连接；未做窄屏/键盘实测，以离线真实组件 SSR 与状态测试补充，不冒充浏览器通过。
- 批准计划要求分类归并/智能去重共用 mergeProgress，不能模拟独立阶段或百分比；技术规则全部保留在默认折叠区域。仅展示层实现。

## 当前：最终归并规则指纹优先
- 根因确认：advance在全部批次完成后无条件将所有摘要发AI，摘要没有规则范围，校验却禁止跨规则；新路径selectiveMergeStep逐摘要处理，不再无条件全局AI收尾。
- caseType缺省negative，完整规则名称集合按snapshot精确排序隔离（规则名不做模糊归一，避免碰撞）。指纹NFKC/大小写/标点空格标准化，包含scenario/intent/essence/reason/真实QA及全成员QA集合；确定重复合并完整sourceIds并保留原有效代表。
- 复用入库原则而不改共享入库实现：字符bigram Dice，文本长度至少8；场景/意图/用户表达至少一项>=0.55，且本质/原因至少一项>=0.55。每次最多8疑似+当前项、JSON含包装<=80000；第9项明确失败不截断。42000原始窗口不变。
- version=2 JSONB检查点逐成功步骤保存；旧检查点将output+input.slice(offset)完整校验后迁移，不重跑原始成功批次；旧completed结果仍只读复用。损坏/跨范围/缺来源拒绝且不覆盖断点。成功AI摘要后不再全量AI收尾。
- 错误仅返回固定分类（网关/超时/JSON/格式/引用/作用域/检查点/租约/窗口），不输出原始异常；网关maxRetries=0。UI显示规则指纹处理步数。
- 限制：启发式可能漏掉完全改写；本地比较/JSONB整体持久化随来源增长有开销，未生产性能验收；逐摘要可能增加HTTP次数。旧请求发布前应排空，旧代码不应消费v2检查点。不修改maintenance，避免入库回归。

## 本轮：人工有效标注与拒绝规则正例
- 已核实真实表为labels（非annotations别名）和ai_labels；AI状态只有suggested/accepted/dismissed，modified不是持久状态。review入口accept写labels草稿，dismiss只写AI status/reviewed_by/reviewed_at；labels保存按轮携带ai_source_snapshot_id，submit免审approved、需审pending_review。最终修改内容取labels而非AI旧建议。
- 原collectSources已包含有效labels中的采纳/修改结果，本轮补同快照采纳凭据，不要求AI差异。沿用KNOWLEDGE_REVIEW_CONDITION逐标签有效性，并增加实际调用的纯函数复核。evalset候选ELIGIBLE_CONDITION宽松、无提交检查，不作为提取有效性；未改无关评测集功能。
- positive真实case_type已存在，与negative共用error_reason存原因（API映射correctReason），correct_answer非空约束默认空。复用snapshot/conclusion/来源JSONB，无DDL。AI拒绝来源引用使用负AI id与正labels id区分命名空间；sources.label_id无外键，是本轮snapshot引用键，原始aiLabelId/审核人/时间/taskItemId完整留在snapshot，不冒充人工label实体。
- 拒绝QA仅明确dismissed且有审核人时间，已正式提交approved、需审audited、真实前置用户话语和目标文本、非TTS；同轮存在被拒绝规则的任何人工标注时保守跳过（不以无标注作为正例证据）。多规则建议保留原非TTS规则集边界，不推断具体拒绝理由。缺拒绝原因时服务器固定事实说明，不采信AI臆造原因。
- Group缺caseType默认negative；批次、分层/最终归并、hydrate、maintain均按snapshot复核类型与规则集合，禁止跨类型/规则归并。指纹与疑似筛选先类型隔离，写库case_type显式参数；历史人工/编辑/隐藏保护、并发2、短事务、同轮检查点及每次start新轮不变。
- 限制：未连接生产，生产历史记录完整性/状态漂移及真实PG SQL未验证。历史不带type按negative恢复；历史本就跨规则集合的旧归并结果会被严格拒绝，需新轮，不静默拆分或伪造来源。当前规则定义非反馈当时版本，原AI/人工结论完整保留，不臆造历史规则版本。

## 当前：并发2与反例事实
- 实现固定批号槽位JSONB数组（旧连续前缀兼容，缺项填null）；单条UPDATE从当前JSONB重建槽位，租约令牌防旧请求覆盖。Promise.allSettled最多两项，逐成功项独立落盘，全部settled后才释放/标失败，不整数组覆盖并行结果。
- schema correct_answer 为 text NOT NULL DEFAULT ''，新反例写空字符串而非NULL，无需DDL；AI更新保留旧字段，人工编辑/保护逻辑不变。指纹仅比较用户原话、实际回复、错误原因，忽略建议；疑似AI输入移除correct_answer。
- 初次测试发现括号位置错误及两旧测试仅靠建议变化制造疑似，已修正；新规则下建议差异不触发AI。
- 新反例不生成处理建议；历史suggestion仅兼容读取，不参与新流程。

## 当前：规则优先入库（2026-12-15）
- 根因：maintain 对每个摘要将全库 rows 传 matcher，semanticMatch 再每12条调用一次网关；短事务已存在，但未减少网关工作量。
- Group 无 rule 字段，规则取 source.rules.name；rule_names 标准化排序后必须全等，禁止不同规则自动合并。NFKC/大小写/空格/标点标准化，保留数字和否定词。
- 确定重复需四个完整落库文本一致（且negative）、有摘要时场景/意图/本质全部一致。通过已有processing.detail.summary保留新知识摘要，不新增schema；旧知识缺摘要时仅严格全文匹配或保守文本筛选，不伪造场景。
- 疑似检索：字符bigram Dice，至少8字符，场景/意图/用户表达之一>=0.55且错误本质/原因之一>=0.55。短通用字段不算证据；最多8候选，一次AI，不截断隐藏候选，超过上限明确人工复核失败。阈值是可解释启发式，可能漏掉完全改写，不是完美语义查重。
- AI显式maxRetries=0；失败不落业务条目或processing，保留成功项和明确重试。现有全库提交前快照重验保留（并发无关变化亦可能要求重试），保护逻辑和补来源不变。
- 全库仍做本地读取/比较，且summary相关子查询可能随历史增长变慢；本轮优化网关次数而非宣称数据库扫描已解决。无真实PG/AI性能或生产验收。

## 当前：每次点击新轮
- 用户明确取消 start 跨轮缓存复用；只保留同轮 advance/retry/ingest 检查点，不重置历史记录。
- inputHash 只接受 Source[]，返回 SHA256 hex；使用 createHash 对快照 hash + randomUUID 再 SHA256，保持64位固定长度。schema input_hash 为 text，唯一键保留，INSERT 移除 ON CONFLICT，无 migration。
- advance 租约/失败重试、归并检查点与入库保护不改；UI 原说明包含跨轮复用，需替换。

## 本轮：最终归并恢复
- 已确认原实现成功原始批次已持久化，并非服务端全部重跑；真正瓶颈为 partials.flat() 最终一次输入超过80000，重复请求必然再次失败。页面通用重试错误地调用 advance 而非 retry；start 后未恢复 results，完成记录可能再触发入库。
- result 为无结构约束 JSONB，可在非 completed 状态保存带标记分层归并检查点；无需迁移。每次只处理一个有界组，所有层完成仍须全局归并与完整来源校验。无法进一步收敛则明确失败，不截断。
- maintenance 已按 processing 跳过成功条目并保护人工/隐藏；保留实现，不执行真实数据库或模型。

## 当前调查：提取入库55P03（2026-12-15）
- 用户报告24条全部失败；生产匿名GET401、Chrome缺失，未取得生产已认证响应及历史锁现场，不把报告当作已复现。
- 源码证据：maintain原先BEGIN后立即LOCK TABLE SHARE ROW EXCLUSIVE，再在同一事务内遍历所有条目等待模型（每12候选一次150秒调用）；任何异常整批ROLLBACK，随后把所有结果标failed，解释24条全失败。并发入库同样锁在15s后55P03；全表写锁贯穿网关等待显著放大竞争。
- 未发现逐条ensure schema/DDL/advisory lock；模型配置读取经池的另一连接（max=5），长事务期间调用getSavedModel/buildChildEnv会交叉占池。当前修复将模型移到事务外，短事务提交单项、重读全候选防陈旧决策、保留已提交结果。
- 已有日志无55P03现场；直接环境未注入DB URL，未能获取生产pg_stat_activity/pg_locks。生产锁阻塞者及具体等待语句仍未知，不能声称已确认唯一根因。
- .gitignore已覆盖日志、环境文件、隔离构建产物，无需额外修改。
- 生产仅只读或安全查询，禁止重跑提炼和写真实知识。
知识弹窗：规则按类型分组，建议与答案分开；行校验标记仅在编辑器中使用。
多轮知识：history JSONB 数组按下标保序，未传不覆盖，空数组清空；建议处理方式沿用 correct_answer。
正反原因互斥，沿用原因列，接口按类型返回 correctReason 或 errorReason。
知识条目沿用原表，新增类型、规则名称快照、原因、参考回答；AI 在 LIMIT 前只读取已开启正例。console 路径内部重写复用原页面。

## 当前 prompt 展示与导出
- workbench 真实读取 /api/task-items/[id]/labels；新增 session userPrompt，使用 to_jsonb(s)->>'user_prompt' 兼容缺列；list、evalset candidate/member/export 同步可选读取。
- 原 Copy YAML 已使用 exportUrl，本轮补 HTTP/网络失败保护，避免复制错误响应。case-ID 下载与全部筛选保持原样。
- YAML 保留 null/空字符串，CSV null 使用空单元格（既有 CSV 约定）；完整多行/引号/长 prompt round-trip 测试通过。未插入 messages，不改 turn 编号及标签。
- 当前实现仅只读字段扩展；未连接数据库或执行迁移，上传及 RUM 未修改。

## 2026-12-11 续接核验依据
- startup 源码仅严格白名单固定加列语句 + NOTIFY；失败被捕获，构建阶段返回。当前复核未执行此函数或任何真实 SQL。
- prompt-only 的四 header 实际是 lowerCase 后三种名称覆盖 userPrompt/userprompt/user_prompt/user prompt；匹配不读取 call_time；500 行分批事务，唯一匹配才执行 user_prompt IS NULL OR btrim(user_prompt) = '' 条件 UPDATE。
- 重要证据缺口：未取得当前 USER_POSTGRESQL_URL 注入与 test/dev 环境的非秘密、权威绑定记录。template.json 名称、saber.yml 文案、localhost/Next dev 都只能说明模板/执行模式，不能证明数据库身份；历史规划的 test 连接记录不能证明当前绑定。不调用用户禁止的 database API 补取连接串。
- 当前 dev 日志确在项目根目录（纠正上轮未定位结论）。最新运行段启动正常，伴随 pg SSL 兼容警告与 next16 rush-loc 定位提示；最新请求段为200。RUM 独立日志未找到，浏览器完整运行状态未验收。
- 本次全部数据库连接、真实附件上传及数据库写入均未进行；真实四类统计和幂等验收仍阻塞，不能填0或引用 mock 替代。


## 本轮实现与验证发现
- 独立 mode=prompt-only 复用 /api/import/csv 的真实上传入口，不改默认导入分支。service 仅查询 sessions、锁定用户候选，再按 session_key __ 后纯字符串分钟筛选；条件参数化 UPDATE，500输入行/事务。
- 空 prompt 独立 emptyPrompt 不计成功；完整 unmatchedRows 返回并前端逐行展示；无 call_time、INSERT 或关联表写入。
- 启动仅固定源 SQL，单条严格白名单验证，NOTIFY 后结束，异常仅固定安全日志；构建 NEXT_PHASE 阻止 SQL。原定时器清理保留。
- 真实产物 instrumentation 初始 nft 未含 SQL：postbuild 已精确将唯一源文件加入 instrumentation trace，保留 safe-migrations 单文件副本，不遍历执行。
- 当前进程未提供 ENVIRONMENT/BRANCH/DEPLOY_ENV/PROJECT_ENV/DATABASE_ENV 明确 test 标记；未调用禁止的 database API，也没有以历史1037行推断。故实际附件测试写入停止，不能报告真实库分类/计数/hash或UI已验证。

## 本轮有效边界
- 生产3998正常，平台连接密码打码，不再取连接或尝试认证。
- 仅应用启动可执行固定加 user_prompt 列文件；测试环境须明确证据而非行数推测。
- 历史记录仅作参考，本轮测试必须重新执行，不回显 prompt 或秘密。

## 当前：生产 CSV user_prompt 仅补空（2026-12-11）
- 历史记录中的 dev/test 写入与生产连接失败不是本次生产验证证据；必须重新核实。
- 只允许已有会话 user_prompt 补空，用户已明确授权；任何生产缺列不执行 DDL。
- 完整严格CSV解析：3998数据记录（另1表头），12列，列宽异常0，非空prompt3998，空0。表头：用户ID、机器人ID、leads来源Id、leads来源、接通时间、通话时长、加微状态、转化状态、转化时间、录音文件地址、通话记录、userPrompt。
- 用户ID+接通时间（trim，与makeSessionKey口径一致）唯一3998，键缺失0、重复组0/重复行0/超额行0、不同prompt冲突组0/行0。时间全部为年月日斜杠+时分，逐条格式校验3998通过，不输出值。
- 正规GET localhost:3000/api/projects/vbe44tzkgsjg/database HTTP200：hasDatabase=true，production/main与test/dev独立；生产连接字段存在。使用平台返回的production连接经pg正规认证尝试失败 SQLSTATE XX000（DatabaseError），未建立连接；未读取.env或cookie，未输出凭据。
- 因连接失败，生产列存在/匹配数/非空冲突均未知，不能写成0或用历史dev数据代替。没有执行任何业务SQL、dryrun或回填。
- proxy.ts API要求有效LDAP会话；本次没有合法生产应用会话可用，不搜cookie/不伪造登录。通用import接口存在INSERT路径且userPrompt大小写表头未映射，不适合本次严格仅UPDATE任务，未调用或修改。
- .gitignore只增加附件精确规则；git check-ignore命中，git ls-files附件为空。

## 当前有效：统计取消批次维度（2026-12-10）
- 用户原话：「取消批次，只统计总的采纳，未采纳，修改，漏标等指标」——统计页不再按批次筛选，直接全局总量；指标含 modified（采纳后人工修改）。
- 关键事实：**ai_labels.problem_types 是 text[]，labels.problem_types 是 jsonb**——两者不能直接比较（真实库先后报 42846 cannot cast、42883 无 <@ 算符），修复为 jsonb_array_elements_text+array_agg(ORDER BY) 归一为排序 text[] 再做双向 <@ 包含比较。
- modified 判定口径（与 prompt-optimizer collectFeedback 一致）：ai_labels.status='accepted' 且同轮 labels 存在且（类型集合无序不等 / severity 不同 / trim 后 comment 不同）。
- 「漏标」沿用现有 missedTurns（AI 参与项中人工标了而 AI 没标的轮次）；vbe44tzkgsjg_ai_labels_unbatched 视图仍在库中，但代码已不再使用（不删视图，留给历史迁移收敛）。
- 批次表/批次运行/取消 API 全部保留（任务管理批量预标注仍用）；只取消「统计」的批次维度。AI 预标注页批量运行后仍会创建批次并传 batchId，只是统计不再按批次拆分。

## 上一任务归档：彻底删除知识库
- 本轮正规只读诊断确认 test 库仅剩 14 列 knowledge 表及 knowledge_lookup_enabled；无知识触发器/函数。生产未连接或执行。
- prompt_optimizations / prompt_optimizer_config 在 custom-tags 与 rules 中仍有共享引用，本轮保留，不随知识库删除。
- AI 队列仅删附加知识状态查询；预标注仅删检索及附加案例提示，保留原规则、模型、批次、保存链。
- 新增 contract 迁移要求先部署无知识依赖代码，再在生产定向执行，不能回滚至依赖旧表版本。
- 所有历史重建、补列、保留入口决策均已被本次需求覆盖。
- 仅删除知识库专属能力；共享优化器和 AI 标注/队列保留核心行为。
- 历史迁移（含 20261211110000）不可变；仅新增定向删除迁移，禁止 CASCADE 和历史重放。
- 数据库环境及执行结果须以本轮实际证据为准，生产不可达则待发布/定向执行。

## 当前知识库无损调查
- 必需 GET localhost:3000/api/projects/vbe44tzkgsjg/database 已由 Node fetch 成功读取：success/hasDatabase=true，test/production 均 Ready。仅内存使用连接信息，不输出凭据；两环境返回连接均报 XX000，未改连其他主机/绕权限。生产匿名 GET /api/knowledge-migrate=401。curl管道数次返回空输入/23，改 Node fetch 成功。
- 现有正规 scripts/db-schema-check.ts 连接 test 成功：实际14列与 rebuild SQL一致，id UUID；不是从截图猜测。session-catchup 历史摘要提到生产整数主键，但本轮未获得生产元数据，不能当作已验证事实。
- 根因证据：旧 lib/knowledge.ts:38读取 task_item_id/content/conclusion/enabled 等，72读取 knowledge_state；测试库已是14列手工案例版，不含旧字段。最新 dev-server.log:33572为 knowledge_state不存在42P01。不能只靠补列宣称应用恢复。
- 高风险入口：旧 knowledge-migrate POST无条件重放全部 bundle；20261211100000_rebuild_knowledge_library.sql:40-51 DROP多表，64 DELETE设置，74 UUID重建。旧“全迁移均幂等无损”注释不成立。现改为精确白名单单个新增补列迁移，禁止历史执行。
- 新增20261211110000只对实际缺列 ADD；现存类型冲突拒绝；不改id、不写行、不加NOT NULL/default、不回填虚构案例。有意不把full-schema的严格新建约束强加旧数据。缺表拒绝，不自动重建旧队列/索引/外键。整数与UUID均原样保留；补列不解决旧代码的Number(UUID)兼容问题。
- 管理员GET新增完整列名/类型/nullable、idType、missingColumns/incompatible及明确兼容警告；POST仅运行新增迁移、短锁3s/语句15s、事务失败回滚，不再改settings。UI二次确认并撤销“重放迁移”承诺。
- 当前需求撤销全部历史删除/重建计划。初始 git status 仅 M image.png。
- 项目内 planning skill 不存在；已读取平台 /app/apps/agent/.claude/skills/planning-with-files/SKILL.md 及数据库规范。
- Read 图片证据：测试库 knowledge 为14/14列、1行，直接可见 id uuid、case_type text、status text；其余列不能从截图确认。生产列缺失清单和类型需真实诊断，不猜测。

## 当前 sessions.user_prompt 修复边界
- 用户已确认生产截图 42703 column s.user_prompt does not exist；不能用预览验证替代生产证据。
- 仅新增可选元数据，必须保留 sessions/turns/tasks/labels/evalsets 原有关联；已有迁移不可修改，禁止知识库批量执行。
- 已读数据库规范：部署不一定执行迁移，不承诺发布自动修复生产。
- API检索仅 sessions 列表/详情与 sessions/export 直接引用 s.user_prompt，均改 to_jsonb(s)->>'user_prompt'。任务/评测API无该列引用，无需额外改关联SQL。
- 导入事务开始后以 pg_attribute/to_regclass 检查实际解析的 sessions 表有效列，缺列先报待迁移；更新增加原子空值条件并按 rowCount 计数。所有已有关联保持不动。
- prebuild 原有 gen-migrations-bundle 生成33项历史SQL，仅打包并不执行；保留旧通道兼容但本轮从不调用。新增 postbuild 将且仅将已有新增列迁移复制至 ${NEXT_BUILD_DIR:-.next}/safe-migrations，内容严格白名单检查，manifest 标记 manual-only。saber仅发布.next/**，故该目录会随正式产物交付。旧全集 bundle 不可作为本次执行来源。
- 全套测试2项失败均为已有知识库断言：seed-default-goodcase与weekly checkpoint/full-schema不一致；不修无关知识库。新增7项通过，包含mock导入缺列回滚、并发填入导致rowCount=0、不插入turns/关联及长多行三表头解析。

## 当前预览四错误取证（2026-12-10）
- 本次实测：首页 200，HTML 7 个 Next JS/CSS 引用全部 200；两个 f4372f647d42709c hot-update.js 均 404（当前 HTML 不引用），旧 layout.css?v=1796877631320 200。符合旧 HMR 版本失效，需刷新，不伪造补丁。
- RUM 共20行，最新18–20行为知识页 JSX 511 编译错误；第13行为时间戳1796897727806、标注/work/36 的 unhandled TypeError Failed to fetch，旧堆栈 WorkInner.useEffect:427；当前427行是 setSeekRequest(null)，不能硬套旧行号，更不能认定 Promise 与 HMR 同源。当前 tsc 全通过。
- dev 日志最新实际有 knowledge_jobs / knowledge_state 缺表42P01与503；这是独立业务故障，未查询或修复数据库。日志无目标 HMR hash、无 heap/SIGKILL/ENOMEM，只有一次 Ready；进程19:02:58启动，RSS约1.4GB，cgroup v1 memory.failcnt=0；无证据归因为OOM或本轮build污染，但不能排除历史重启。
- package dev=NODE_ENV=development next dev --webpack -p 8000；build=next build --webpack，prebuild生成migration bundle；next config支持 distDir: process.env.NEXT_BUILD_DIR || '.next'。本轮不build、不重启、不清缓存。
- 3000 /api/page-health?url=http://localhost:8000/ 返回ok=true、problems=[]、devForm=true、hasNextF=true、HMR /_next/hmr open 4ms，无全局对象改写；此接口不是完整浏览器水合验收。标注/work/36返回307、ok=false/HMR skipped，未绕鉴权，不能复现登录态Promise。

## 知识库重建（2026-12-11，当前有效；下方所有知识库历史决策全部作废）
- 语义锚点（用户纠正，最高优先级）：goodcase/badcase 都针对**被评测的外呼模型**。goodcase=用户话语+外呼AI做对的回复+为什么对；badcase=用户话语+外呼AI实际错误回复+问题标签+严重程度+问题说明+可选正确回复参考（错误回复只作对比参考，不作答案知识）。
- 旧系统残留清单（全部删除）：表 knowledge_jobs/knowledge/knowledge_logs/knowledge_state/knowledge_checkpoints/knowledge_snapshots/knowledge_edits/prompt_optimizations；触发器 task_items.knowledge_review、labels.knowledge_source、custom_tags.checkpoint_prompts（已 DISABLE 仍存在）及其它 knowledge% 触发器；函数 queue_knowledge/knowledge_checkpoint/knowledge_snapshot_compatibility/project_knowledge_positive；设置键 knowledge_model_% / knowledge_migrate_last_run / prompt_optimizer_config；默认种子行 seed-default-goodcase-v1（随表 DROP）。
- 运行时耦合点：instrumentation.ts 5s worker（自动 UPDATE custom_tags.prompt）；ai-queue knowledgeStatus 子查询；ai-review KnowledgeModelSettings 卡片；tasks/rules 页旧优化器弹窗（调 410 路由，死代码）；custom-tags 改名时 UPDATE prompt_optimizations；package.json prebuild 生成 migrations bundle（修复通道专用）。
- 保留行为：ai-labels 预标注查库 lookupKnowledge 失败不阻断标注；/console/knowledge 入口与导航；所有成员可读、管理员写。
- 新表设计（单表 vbe44tzkgsjg_knowledge）：id uuid / case_type goodcase|badcase / status active|disputed|disabled / rule_name text NULL（可选关联规则）/ user_utterance text NOT NULL / ai_reply text NOT NULL / explanation text NOT NULL / problem_tags jsonb（多选）/ severity text NULL / correct_reply text NULL（badcase 参考）/ created_by / created_at / updated_at。索引：status、case_type、rule_name、problem_tags GIN、全文检索 GIN。
- 查库：仅 status='active'；标签/规则命中加权排序；开关 settings.key='knowledge_lookup_enabled'（'true'/'false'，缺省 true）；检索失败只记 console 不阻断。
- 技术约束：迁移文件不可变（新迁移 DROP+CREATE）；SQL 注释英文；对内项目发布可能不自动执行迁移 → 生产必须人工确认 schema；本容器凭证仅测试库。
- 平台拦截经验：内联 dotenv 脚本会被误判为写 .env.local，一律用项目脚本（pnpm db:init / scripts/db-schema-check.ts）。

## 本轮周版本数据库收尾（历史）
- 指定planning skill不存在，沿用现有规划；已读数据库AGENTS。当前应用无checkpoint/snapshot消费者，仅历史SQL和诊断引用。
- 预览test两个checkpoint触发器均仅调用knowledge_checkpoint写历史checkpoint，停用不影响队列/审计/generation/旧手动优化器。库内另有capture_knowledge_snapshot旧函数，本轮不动旧系统。
- 新增20261211010000迁移只DISABLE两个指定触发器，保留函数/定义/表/195条checkpoint及1条snapshot。full-schema及sync同步，旧migration不修改。
- 正规db:init已COMMIT，诊断验证O变D，历史数量不变。生产未执行；部署类型未知，不承诺发布自动迁移，生产需确认并应用同一文件。

## 当前 AI 统计批次调查
- ai-stats 全库聚合当前 ai_labels；save-ai-labels 删除 suggested，保护 accepted/dismissed；现审查按 case/turn 最新记录关联会串历史。
- 两入口为 admin/ai-review runAll（4路）与 admin/tasks runBatchAi（实际2路，须改4）。单case接口目前无批次。
- 实现独立 batch、batch_cases（包含零建议及失败）、suggestion snapshots；当前ai_labels仅持快照指针，旧建议内容不覆盖/删除。采纳/审查以精确指针反馈，漏标以当前运行的人工作业快照；切新运行冻结旧覆盖快照，仍保留对旧已采纳建议的明确审查反馈，不按最新轮次误连。单次成功清除当前批次上下文，不混入旧批次。
- 创建仅管理员且服务端核实case与task范围，创建请求幂等、活跃同范围防双击；运行原子claim归属及模型冻结，服务端finally持久失败、超时过期中断。历史无batch不回填。


## 实际调查与实现
- 已移除页面周卡/scope/snapshots、详情/footer回滚承诺；GET不查snapshot，管理员rollback无论参数均410；历史模块不再导出任何能力，instrumentation仅保留知识worker。
- 应用层worker/resolve/FAQ/隐藏的checkpoint调用已移除，generation、队列revision、knowledge_edits审计均保留。
- 历史20261209161000迁移/full-schema定义checkpoint数据库触发器，遵守用户禁DDL/保留历史结构，不修改、不执行；已安装触发器仍可能写checkpoint，不能声称数据库层完全停止写入。

## 最新决策：取消周版本与回滚
- 用户明确撤销整个周版本/回滚需求，覆盖以下历史快照及回滚决策。以磁盘调查实际调用；保留历史表/迁移/fullschema，不删除历史数据。
- 必须保留generation fencing与管理员编辑审计，周版本checkpoint调用应取消；历史导入等其它功能不得损伤。

## 本次恢复核查（2026-12-10）
- 初始 Git 干净，最近详情 UI 与统一 QA/enabled 未被旧任务覆盖；不需要代码修复或重跑迁移。
- knowledge-detail.tsx 已保留默认阅读、显式编辑、90dvh固定头尾/内部滚动、来源tab/50条分页、草稿不随分页重置。历史 sourceQuestion 只读优先展示，原Q折叠于证据，不在阅读区重复。
- knowledge-management.ts 仅对非人工编辑 badcase、原content完全匹配真实assistant时补全；knowledge-qa.ts 只配相邻user块，不跨assistant，手工内容不改写。
- knowledge-case-type.ts 当前按人审确认真实外呼问题判badcase，AI仅审计；FAQ创建goodcase。knowledge.ts消费明确enabled=true，隐藏重放/写回保护仍在，快照恢复取当前enabled AND快照enabled。
- 本轮36项测试、隔离build和独立tsc通过；8000首页200、匿名知识页307/API401。dev日志34953–34986为200响应；/workspace无匹配RUM日志，不能证明RUM正常。无浏览器/真实PG或AI/生产验收。

## 手动 FAQ 弹窗
- 准确入口 app/console/knowledge/manual-faq.tsx，原生 dialog、FormData 提交、selected 标签及 lock 防重入；只替换展示 JSX，保留提交处理。
- next.config.js 支持 `distDir: process.env.NEXT_BUILD_DIR || '.next'`；package 无 typecheck script，使用 pnpm exec tsc --noEmit；现有测试命令 pnpm tests。
- 收尾实测：类型检查、隔离 build、36项测试通过，未发现需修复的当前代码错误。dev-server.log 32324起存在历史 knowledge-detail.tsx 语法报错，但最新34325–34363段为首页/知识API 200，当前构建亦通过，不因历史日志改代码；/workspace 下未找到 rum-events.log，不能据此断言 RUM 正常。
- 浏览器两渠道复试均失败：Chrome stable 可执行文件缺失、Browser MCP未连接；匿名知识页307/API401仅说明鉴权边界，不能视为弹窗交互验收。
- 已读取指定 planning-with-files skill；用户已批准实现，仅改该弹窗及本地展示状态，不改业务链路。

## 本轮详情 UI
- 仅修改 knowledge-detail.tsx；helper 真实配对格式为「用户：… / 外呼AI回复：…」，只按该完整格式分区，不猜测其它文本。
- 阅读优先 sourceQuestion，原 Q 移入来源折叠证据；编辑仍使用原 draft，分页初始化 old||entry 保留脏草稿。审计 JSON 默认折叠，所有来源及分页保留。
- 固定紧凑头部/状态 pill，Q/A 主次、空可选字段不渲染、阅读无表单、编辑响应式；请求、校验长度、权限及保存语义不变。

## 本轮 Q/A
- full-schema 第459行现有 content text/conclusion text，无需 schema 迁移。新 helper 仅用唯一 target assistant 和紧邻 user 块配对，不跨 assistant；缺少/重复 target 原文返回。
- 历史仅详情按原 content 与真实 assistant 完全匹配提供独立只读 sourceQuestion；不覆盖编辑草稿和数据库，不改手工维护。列表保留历史原值并标 Q/A。
- 检索匹配 Q 和 A；模型仅增加通用 Q/A 语义约束。人工 FAQ 持久化去掉 trim 保留原样，指纹仍规范化防重复，不改变原开关。
- 已读指定 planning skill、数据库 AGENTS 和已有规划；历史 AI 一致性口径废弃。以磁盘重新核查，优先 content=Q/conclusion=A，无需 DDL 则不迁移。
- 自动 Q 只取真实 turns，预标注输出不是外呼回复；缺证据保留原文。手动 Q/A 原样保存，不批量重写历史。

## 当前知识开启/隐藏
- 已读取指定 planning skill 及 /app/apps/agent/.claude/skills/rush-database-workflow/AGENTS.md；以磁盘及新核查为准，不沿用历史完成结论。
- enabled 必须独立于 status/case_type；隐藏仍可管理编辑，历史 prompt 影响只能尽力复核，不能保证完全擦除。
- 消费集中于 lib/knowledge.ts：lookup、manual、label 重处理、resolution、suspended；必须连同自动标签重放屏蔽隐藏轮次，避免绕过隐藏重新当正知识。
- 开关锁 state 后锁 entry，generation++，重排全队列并确保本知识入队；worker 读取隐藏 ID 元数据（无全文）复核所有 ai_enabled 规则。隐藏 FAQ 仍执行撤依据复核而非报 source missing。
- checkpoint 当前只存 active 行；改为全知识以保留 enabled；恢复 enabled = 当前 enabled AND 快照 enabled（旧缺省 true），避免回滚重新开启当前隐藏。prompt 回滚仍需复核隐藏影响。
- edit 保留原 manual_key，避免编辑隐藏FAQ后重复原提交另建可用记录；duplicate 分支不更新 enabled、不新增任务。
- 隐藏复核只传 ID 与撤依据要求，不传隐藏全文；遍历所有 ai_enabled 通用规则。没有历史逐规则归因，无法可靠区分旧 prompt 中每个结论的来源，保守复核仍有遗漏/误撤风险。
- 开关使所有已有队列重排（范围保守偏大，可能增加模型成本），再确保本来源入队；没有主动触发真实开关或模型。生产必须先应用迁移再发布代码，当前库迁移不代表生产已执行。

## 独立知识属性（历史旧方案，AI一致性口径已废弃，勿据此执行）
- 实际 worker 未读取 ai_labels，标签是否为业务问题不能代表 AI 错误；现有 positive 默认 false 仅 FAQ 写 true，不可据此回填 badcase。
- 将新增 case_type（goodcase/badcase/unclassified）及 comparison_evidence JSON，明确保留 AI 原判断与最终人审对照；只对同轮有真实 AI 且最终 approved/missed 的人工判断作比较，无证据不分类。
- 历史仅可靠手动规则 FAQ 回填 goodcase，自动历史没有不可变比较证据，保持 unclassified；positive 由数据库触发器投影 case_type，不作为判定源。
- 不同属性禁止语义合并；快照整行包含新增字段，恢复需显式恢复属性与对照证据，旧快照缺失则未分类。

## 手动 FAQ 与紧凑详情
- 当前知识及 jobs 的 task_item_id 非空，编辑/resolve 强制按 case 入队；需要增量放宽并增加 manual_knowledge_id 独立队列键。
- worker 共用 generation/revision fence、重试和checkpoint，手动分支只读取自身知识、不查询或伪造labels；自动来源保持原路径。
- checkpoint 已保存整行metadata；回滚需补还原条件/备注/resolution，保留来源身份。
- 详情保留原生dialog及来源分页，默认阅读，固定头尾、内部滚动，知识/证据分区。

## 本轮知识进度与详情编辑（磁盘核实）
- 旧 jobs 仅 status/attempts/available_at/error/revision/updated_at，无真实阶段；旧 API LIMIT 200 不可用于全局统计。已新增 190000 增量迁移并通过正规 db:init 提交当前配置库，full-schema 同步。
- 新 aggregateSql 无 LIMIT，全库当前每 Case 最新 job 分待处理/重试等待/运行/成功/无需修改/失败，非历史批次百分比。真实阶段由 worker 写入。
- 来源按 sources.taskItemId 与主 task_item_id 关联 tasks/evalset_items/labels/label_reviews/turns；标注ID删除时明确原文不可追溯，当前标注不冒充历史GT。对话50条分页。
- 人工内容/结论/标签/适用条件/来源备注编辑独立存储，证据与人工标签只读；事务记录 before/after 与 actor、generation fence、现有队列重评估。manual_edit 防 worker upsert/冲突覆盖，人工正式知识加入优化输入。
- 历史提交触发器与等待澄清事项不动。模型配置仍在 AI 预标注，左侧布局不动。


## 当前需求核查：首次入队闭合边界
- 两按钮均在 app/annotate/work/[id]/page.tsx；reviewMode 来自 URL mode=review。
- 「提交」doSave 调 POST /api/task-items/[id]/labels，action=submit；普通需要审查任务只变 pending_review，不标 audited；needs_review=false 才 auto approved，亦未写 audit_status。LDAP 为服务端署名；approved 的管理员编辑转 action=save。
- 「完成审查」finishReview 调 POST /api/task-items/[id]/label-review，decisions + finish=true；服务端检查成员 admin，事务与 case 行锁，检查非 missed 的未决策标注，最后 audit_status=audited，可 rejected（已审不等于全通过）。
- 需求中「提交后已审」与现有普通标注提交验收语义存在关键歧义：是否只指免审任务提交，还是要新增管理员最终确认，不能擅自把普通 submit 标已审或批量补 approved。先询问具体选择，暂停业务代码/DDL，保留全部已有触发。

## 本次 UI 核查
- 磁盘知识页内含三个模型表单，额外重复 GET knowledge 及 ai-models；将完全删除此处模型状态与请求。
- AI 预标注为客户端页面，可使用页面内独立客户端折叠卡，不引入服务端 knowledge 模块。
- .gitignore 已有 *.log、.next-verify 及 .next-* 忽略规则，无需更改。
- 模型保存继续使用 action=models / purpose=optimization|deduplication|conflict / model，后端及 knowledge_model_* key 未改变。
- 本次日志读取仍看到 week_end 缺列/knowledge503，不以先前规划中的数据库修复结论替代磁盘日志事实；未获本轮迁移授权，不处理 schema。浏览器两种工具均不可用。

## 2026-12-09 数据库根因及实际修复
- 正规诊断脚本可正常运行，不再沿用历史hook阻塞结论。当前项目配置对应平台指定database接口列出的test分支；生产仅Ready不代表schema正常。
- 旧knowledge表已存在，160000/161000的CREATE TABLE IF NOT EXISTS跳过旧表，导致snapshot缺id/week_end/prompts/knowledge，jobs缺processed_revision，logs缺message。实际SQL报column does not exist。
- 新增170000非破坏性兼容迁移，补字段、旧非空列默认值、snapshot兼容触发器，保留legacy payload。通过改进后的现有db:init正式执行三份文件，事务全部提交。
- 本地正规登录GET /api/knowledge实际200（entries/jobs/logs均0、models3、已结束周snapshots0）。读探针、回滚写探针通过；旧审查触发器仍共存，真实AI链路未跑。
- 生产迁移没有执行；现有配置仅test，平台3000列表/定义要求SESS_V2，试用正式execute入口返回Workflow not found；4000无服务。生产匿名401，不能报告生产修复完成。需生产正式迁移与代码发布。


## 本轮实际实现（2026-12-09）
- 已新增 knowledge 核心、持久队列 SQL 触发器、每5秒 worker、独立三模型（复用现有 buildAgent/网关限流）、审查 GT 正样本/修正/存疑处理、语义去重与明确冲突隔离、预标注查库失败继续。
- 新增 /console/knowledge 与受会话/管理员角色保护的 /api/knowledge，提供队列、正式/存疑库、模型、手动选集历史导入、已结束周快照及三范围回滚。
- 新增两个尚未部署的迁移文件；full-schema 同步。数据库只读核查再次被安全 hook 拦截（dotenv 只读也被识别为 env 写入），已停止，不改写命令绕过；迁移未执行。
- 首轮新增4项纯函数测试+原3项回归共7/7通过；隔离 production build 通过。未调用真实AI/历史导入。
- 后续已补：审查路由整体事务/行锁/管理员检查，来源INSERT/UPDATE/DELETE即失效且revision隔离，管理员确认结论持久resolution并队列优化，零标注正case入库，case预标注页显示自动处理状态，快照捕获手动规则变更。
- 最终11/11测试及隔离build通过；数据库迁移仍待执行。仍需重点验证/补强：多来源删除/重建关联、规则关联精确撤销（当前由模型基于存疑/冲突复核，无精确依赖图）、周边界快照完整覆盖及回滚存疑保留语义、真实PG并发集成与浏览器环境。不可宣称全功能已验收。


## 2026-12-09 自动知识闭环续接核查
- 当前磁盘不存在 lib/knowledge.ts、knowledge-worker.ts、instrumentation、knowledge API/UI，迁移目录仅到 20261203130000_prompt_opt_unique_proposed.sql；所述三个 knowledge migration（含 20261209113000）均不存在。历史日志曾出现 knowledge-worker 浏览器 bundle 引入 fs/child_process 的错误，但不能据日志认为代码仍在磁盘。
- 当前仍为手工 prompt optimizer；自动审查完成触发、管理员修改重处理、知识库召回/语义去重/冲突隔离、独立三模型、周快照与独立回滚等均未交付，不能标完成。
- 现有预标注 ON CONFLICT 无状态保护，会把 accepted/dismissed 改回 suggested；删除和插入不在事务中，并直接传数组给 jsonb。已抽取事务保存函数修复，增加 FOR UPDATE 与提交前任务状态检查。
- 数据库只读核查命令被平台安全 hook 拦截（提示 env 文件写入，实际意图为 dotenv 读取）；已停止该路径，没有绕过安全拦截，也未改 env。没有可安全执行的 knowledge migration 文件，未执行任何 DDL，数据库实际状态尚未核实。


## 原始数据格式（CSV）
- 列：用户ID, 机器人ID, leads来源Id, leads来源, 接通时间, 通话时长(秒), 加微状态, 转化状态, 转化时间, 录音文件地址, 通话记录
- 通话记录字段带引号且跨多行：`N. AI: xxx` / `N. 用户: xxx`，特殊标记：
  - `<WAIT{1500}>` — AI 停顿
  - `...(被打断)` — 被打断
  - `(用户沉默)` — 无应答
- 样例中存在 badcase：AI 连续 5 轮重复同一话术；用户问收费被截断

## 解析决策
- 轮次正则：`/^(\d+)\.\s*(AI|用户|USER|ASSISTANT)\s*[:：]\s*/`（多行文本，按行首编号切分，允许同一轮次正文跨行）
- 特殊标记检测：`<WAIT{n}>`、`...(被打断)`、`(用户沉默)` → 前端高亮
- role 映射：AI→assistant，用户→user

## 数据模型（前缀 vbe44tzkgsjg_）
- members(id, name, role) — 轻量身份，无鉴权体系
- sessions — 会话池（唯一键 session_key = 用户ID+接通时间 防重复导入）
- turns(id, session_id, turn_index, role, text, flags) — 会话轮次
- tasks(title, deadline, status, assignee_ids, session_ids, per_day) — 任务
- task_items(task_id, session_id, assignee, status: pending/in_progress/pending_review/approved/rejected, review_note)
- labels — 标注（task_item_id, session_id, turn_index, speaker, problem_types[], severity, comment, expected_behavior, context_range{mode, n}, context JSONB, annotator, submitted_at）
- custom_tags(name) — 自定义问题标签
- eval_samples = labels 中 review=approved 的视图（导出时查询，不单独落表）

## 导出格式
- JSONL：每行 `{messages:[...context+target], label:{...}, meta:{task_id, annotator, session_id, turn_index}}`
- context_range: mode=full 截全量；mode=last_n 截最近 N 轮

## 环境要点
- Next.js 15：动态路由 params 是 Promise，必须 await
- .env.local 含 SUPABASE_URL / KEY（anon）/ USER_POSTGRESQL_URL（postgres 超管）
- 服务端 CRUD 用 postgres 连接串直连（node-postgres），不走 anon REST
- dev 端口 8000

## 2026-12-10 线上生产迁移机制关键结论
- 平台发布流程含数据库迁移阶段：校验「远端账本(supabase_migrations.schema_migrations) ⊆ 产物文件集」并应用待执行迁移；缺失已部署过的迁移文件会以 artifact publication failed 拒发（jkb758ordjkw 事故规则）。
- 14:43 (2026-12-10) production 发布 succeeded 且晚于全部30个迁移文件提交 → 账本校验已通过、迁移文件完整入产物。
- 生产库无旧版知识表残留（旧表仅存在于测试库，系12-09前直接SQL执行产生），生产迁移链为干净落地，170000/180000兼容迁移实际不会被触发。
- 运行期唯一约束保障：lib 全部 ON CONFLICT 依赖的 unique index 由迁移建立（jobs.task_item_id 表内UNIQUE、knowledge(task_item_id,turn_index) 表内UNIQUE、manual_faq_key/manual_faq_job 200000、ai_batches(actor,request_key)/ai_batch_cases(batch_id,task_item_id)/ai_suggestion_snapshots(run_id,turn_index) 20261211000000）。
- 生产验证约束：容器凭证仅测试库；匿名仅能确认 401/307；生产表结构只能通过「登录后调用知识库 API」间接验证。
