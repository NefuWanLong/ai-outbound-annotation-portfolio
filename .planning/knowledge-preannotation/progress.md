# 最终验收证据

## 本轮续验（2026-12-14）：未完成自然检索验收
- 已阅读task_plan/findings/progress、lib/knowledge-preannotation.ts、verify-knowledge-request-chain.ts、diagnose-knowledge-relevance.ts。项目范围未找到CLAUDE.md。
- 已确认旧链路脚本默认INSERT任务，并可覆盖rank为固定分数；未运行它，未创建任务，也未把既往fixture算作自然证据。
- 当前shell未注入USER_POSTGRESQL_URL。两次仅加载已有配置的只读查询命令均被平台环境文件保护钩子拦截，未执行数据库查询；未写环境文件、未回显凭证、未尝试规避保护。因此本轮没有读取到实际知识/规则，没有提交自然对话、没有产生新的request hash/completed证据。下一轮需先恢复允许的凭证加载/数据库访问方式，再继续复用10/12/13验收，不能宣称已通过。
- 修正知识页统计卡片：已开启的正反例按相关性参与AI预标注。未改检索实现、0.8阈值、规则、人工知识或评测模块；没有schema改动或migration。
- 本轮验证：pnpm tests 107/107通过；pnpm exec tsc --noEmit --incremental false通过；NEXT_BUILD_DIR=.next-knowledge-preannotation-build pnpm run build通过（29页及postbuild）；curl localhost:8000返回200；git diff --check通过。
- Chrome工具仍缺/opt/google/chrome/chrome，无法浏览器验收。未git提交。

以下为既往记录，不是本轮自然检索结果。

## 完成
- 全量enabled正反例按意图/规则语义检索；跨规则pair合批，阈值0.8，每规则3条及全请求16000字符预算；无相关不强引。
- 来源递归、跨任务同session、多来源整条排除、label/task回溯及旧文本匹配。
- 独立动态模块，原各规则prompt/配置未改；反例错误行为/原因/规则明确，规则最高，外部知识和对话不可信。
- 新migration文件已执行、full-schema及schema-sync-record同步，旧migration未改。
- 每次每规则request/run/session/model/条目快照/排序/原因/空状态及准备、runner调用、完成/失败审计；AI工作台明细和标注台可查；知识库旧文案清理。
- 六个新增行为tests：>50候选、enabled正反例、相关/无关、规则隔离、来源排除、真实POST runner截获/原prompt不变、精确引用、空引用、错误阶段、并发identity和批量pair成本/全局预算。

## 真实模型链路（均实际执行生产POST，不是独立helper拼接）
verify-knowledge-request-chain.ts调用原route，在annotationModelRunner.annotate边界断言最终system包含所有原规则prompt及逐规则module_snapshot，重算system+prompt+model SHA256与库中sent请求一致，再转交原runner实际调用当前配置网关gpt-6.1-sol并等待完整文本和保存。只输出ID/hash/状态，未记录真实敏感对话。

1. 安全任务10/item40/session1018：原真实来源通话，跨任务仍排除知识4/49/50，14规则均completed且空引用。SHA256 6b1212d6c4d9df9acdadeae775e526cc00852d4458f02633f43daa1b274fd00f。
2. 安全任务10/item41/session2：真实其他通话，实际批次a2870eab-024b-414a-be9b-1bba084e1de8，通过claim/save完整批量共用路径，14规则completed。SHA256 929699ca84e4b012c4604865ecf697241507e73fb82bebb6cb3c82b8c7b9d326。初选认为与49相似，但正式语义检索判断49与当前规则短暂沉默边界冲突，最终全空，不伪称跨通话相关引用成功。
3. 明确派生合成session1045/task12/item43：真实知识4派生匿名输入，全真实语义检索仍空；保留该限制，不调整规则或降低阈值强引。
4. 为验证非空引用的最终请求链路，明确注入检索runner fixture（仅脚本进程，无HTTP开关）：安全任务13/item44/session1045，批次bf2e35dc-41b4-466b-863e-a599c4f5cf26，知识4在05/08两个原归属规则进入实际模块并真实调用标注网关，其余12规则空引用；14规则completed。SHA256 a6eb962b7f00925fac5537399cc1ce5a4dba48c8fb10b19771c705b5515aac18。此项仅证明真实route请求注入/审计一致，不是未经注入的语义检索成功。非空与空记录均可在item44明细查看。

已用运行库真实loadCandidates验证1018排除4/49/50、7整条排除多源50。原custom_tags全表hash前后相同。测试只新建安全验收任务/建议，未覆盖原人工标注，未触碰评测集/模型评测或prompt优化。安全验收记录保留可查。

## 最终命令
pnpm tests：107/107通过、0失败（新增6项）。tsc --noEmit --incremental false及git diff --check通过。最终 NEXT_BUILD_DIR=.next-knowledge-preannotation-build pnpm run build 成功，含TypeScript、29页生成和postbuild。curl localhost8000持续HTTP200。曾在网关任务并发写安全测试ai_labels时全表hash测试一次失败，待网关完成后完整重跑107项全通过，不改掉该保护断言。

## 环境限制
Chrome DevTools缺Chrome执行文件，Browser MCP无连接；不能浏览器点击验收。dev-server.log已读最新段，未见该功能新异常；workspace和tmp未找到rum-events.log，无法读取/宣称RUM无错。真实POST为带签名cookie Request直接调用生产route并原网关，非公网HTTP POST；非空脚本同时验证签名认证HTTP GET明细及admin页面200。未抓网关底层HTTP字节，精确证据为AI SDK runner输入及数据库hash一致。

迁移只执行当前配置运行库；其他部署环境须先执行新migration，不声称已公网发布。无git add/commit/push。
