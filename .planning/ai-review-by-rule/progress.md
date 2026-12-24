# 进度日志（ai-review-by-rule）

## 2026-12-14 最终收尾（按实际结果）
- 已实现：DiffRow 显式 aiType/humanType，rowRules 仅关联本行配对类型；按规则统计表、查看明细按钮规则筛选、当前规则与任务全局摘要；保留原明细、人工标注与知识提炼。
- 核心函数：summarizeDiffByRule(rows)、summarizeGlobalByRule(rows)。A/B 分类差异双规则关联，全局不把规则表各行相加。
- 新增4项行为测试；差异测试11/11通过，全套 pnpm tests 最后重新执行79/79通过。
- 最后串行执行 pnpm tests && pnpm exec tsc --noEmit --incremental false && NEXT_BUILD_DIR=.next-ai-review-by-rule NEXT_TELEMETRY_DISABLED=1 pnpm run build，整体退出0；编译、类型检查、静态页与postbuild成功。postbuild仅打包既有迁移，不执行迁移。
- tsconfig.json 保留Next为隔离构建自动增加的两个types include；未清缓存、未重启开发服务。
- curl localhost:8000/ 为200，匿名差异API为401；读取dev-server.log最新请求段为200。项目根目录、workspace根目录及/tmp均未找到rum-events.log，无法宣称RUM验收通过；未做浏览器登录态交互验收。
- 真实数据核验脚本 scripts/verify-ai-review-by-rule.ts 已执行：任务8原始建议168、拆分对齐187、人工标注3；一致3、疑似误报2、待审核182行。真实数据没有分类差异样本，A/B双关联由单测验证，不能冒称真实样本已验证。
- 只读核验注意：脚本显式Client的BEGIN READ ONLY与readReviewDiff使用的应用连接池不是同一连接；readReviewDiff本身仅单条SELECT，未执行业务写入。此脚本没有提供数据库级同事务只读隔离保证。

## 尚未完成/已发现限制（不再新增功能）
- 按规则表默认折叠（open依赖是否选中规则），不符合“默认按规则统计”的完整要求。
- 规则名本身不是按钮，只有“查看明细”按钮触发规则筛选。
- 未实现已确认优先排序：规则表仍按建议数排序，明细仍按任务项/轮次排序。
- 待审核只在无人工或人工valid=false的测试覆盖；suggested/protected与valid=true人工配对时，现有align可能同时产生待审核与差异标签，聚合也仍计入人工确认。不能宣称所有待审都已严格排除已确认指标。
- 顶部八类卡片仍显示任务全局counts；新增当前规则摘要随规则筛选，但卡片未随规则变化。
- 当前规则摘要humanLabels实际为人工确认命中，而全局humanLabels为全部人工标签；字段语义不一致，当前规则全部人工标注数未单独返回。
- 人工problemTypes为空的标签不产生对齐行，故从rows计算的全局人工数会漏掉此类记录；当前真实核验样本没有证明这种边界已解决。
- 新增规则API筛选的行为覆盖主要为纯函数及源码断言，未有登录态浏览器端到端验证。

## 边界
未新增AI调用、未修改Prompt/评测集/schema或执行迁移；未git add/commit/push。当前为部分交付且验证通过，不等于全部需求验收通过。
