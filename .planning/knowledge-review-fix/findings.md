# 调查记录与脱敏证据

## 根因
- label-review POST 实际新增补标写入 missed=true、review_decision=rejected、review_reason=漏标（审查人标记）、reviewed_by/at，并追加 decision=missed 的审查记录。旧注释“默认未决策”与实现不符。此前复盘强制 approved，漏掉该补标。
- needs_review 只是任务配置。每日标注配置 false，却真实存在 audited + rejected 整通，内部有 approved 标签。此前将免审限制为整通 approved，也遗漏这些已确认标签。
- API 原先按 context_range last_n 截断历史，前端无法展开更早内容。现改成传输目标之前全部轮次（含目标、不含未来），只在前端默认显示最后6条。

## 真实数据库（当前项目连接，不声称生产/其他测试环境）
通过 Next 依赖的 @next/env 正常加载配置，lib/db 只执行 SELECT；未打印连接或凭证。初次 dotenv 加载命令被平台误判为写环境文件而拦截；未写任何环境文件。全局进程变量原本缺失，之后使用 Next 正常环境加载成功。
- 任务2：第1轮05｜死循环，missed=true、rejected、无reject_type、最新审查missed，修复后 eligible=true；第3轮16通过 eligible=true。queryKnowledgeReview真实返回2条、1通。
- 任务3（每日标注）：needs_review=false，audited/rejected整通内第1、5轮approved均eligible=true，第31轮明确rejected为false。该任务复盘全量32条、2通（分页30条，包含另一正式提交免审通话）。
- 另有1条missed=true但reject_type=unreasonable_reason，明确拒绝，不按补标放行。
- 实际task_items列只有reject_note等，无专门invalid字段；当前所有reject_note均为空。按reject_note包含“原始数据…无效”排除整通，此分支通过真实PostgreSQL只读CTE构造用例验证，但没有真实无效样本可核实，也未发现当前代码中的整通无效写入口。此限制不隐瞒。

## 修复口径
共享 KNOWLEDGE_REVIEW_CONDITION 用于列表/有效统计/详情资格。已审整通不依赖needs_review配置；普通approved纳入；补标必须具有真实写入特征且最新审查动作仍missed才纳入，后续明确拒绝排除。免审未审分支需正式提交且整通approved，明确rejected标签不纳入。草稿/待审/未确认不放宽。TTS逻辑和候选池ELIGIBLE_CONDITION保持不变。

## 验证边界
浏览器Chrome缺失，Browser MCP无连接，未完成真实交互验收。只核验当前配置数据库，不推断生产结果。pg输出已有SSL模式弃用警告，未修改连接配置。
