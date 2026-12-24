# 发现
候选池共享 lib/evalset.ts 的 ELIGIBLE_CONDITION、SAMPLE_COLUMNS/JOIN/map；原候选条件较宽（免审含草稿，missed 含未确认）。本次复用共享查询构造，但另加严格复盘条件，不改变原候选池与流程。
审查完成会将带漏标的任务项置 rejected，因此不能简单排除 rejected 整通话，否则审查确认补标被丢失。按 label.review_decision=approved 且任务项 audited 纳入，排除驳回标注/未确认补标；免审需 approved 且 submitted_at 非空。
原任务统计已标注含草稿，复盘概览沿用统计定义并明确说明；符合条件及有效人工标注另按严格口径算。
TTS 内置规则名 TTS｜...，custom_tags.category=TTS；只移除 TTS 标签，混合标签保留文本部分，非 TTS 其他类型保留。
新接口显式校验 LDAP 与 members.admin（沿用审查接口）；全量统计不受候选池500条上限影响，列表分页，展开按标注上下文范围读目标之前轮次与目标。
错误记录：尝试旧 review 路径不存在，已定位实际 label-review 路径。
