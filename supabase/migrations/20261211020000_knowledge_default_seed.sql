-- First-run default knowledge entry so a freshly initialized library is never
-- empty. Skipped whenever ANY knowledge already exists (case-derived entries,
-- manual FAQs, or a previous seed), so real data is never displaced. The fixed
-- manual_key keeps the statement idempotent; the entry is a normal manual FAQ
-- and stays fully editable/deletable by administrators afterwards.
INSERT INTO vbe44tzkgsjg_knowledge(
 task_item_id,turn_index,content,conclusion,resolution,conditions,tags,source_note,
 status,manual_edit,entry_kind,source_type,positive,created_by,manual_key,sources,case_type
)
SELECT NULL,-1,
 '客户情绪激动或明确拒绝时，外呼AI应遵循什么处理流程？',
 '第一步：识别客户情绪激动或明确拒绝，立即放缓语速并表达理解，不继续推进推销话术。
第二步：确认客户核心诉求，针对诉求给出对应方案或告知后续跟进方式。
第三步：客户仍拒绝时礼貌结束通话，不得纠缠或强行继续。
第四步：结束前礼貌告别，并如实记录本次沟通结果。
（系统初始化示例规则，管理员可编辑或删除）',
 '第一步：识别客户情绪激动或明确拒绝，立即放缓语速并表达理解，不继续推进推销话术。
第二步：确认客户核心诉求，针对诉求给出对应方案或告知后续跟进方式。
第三步：客户仍拒绝时礼貌结束通话，不得纠缠或强行继续。
第四步：结束前礼貌告别，并如实记录本次沟通结果。
（系统初始化示例规则，管理员可编辑或删除）',
 '',
 '["初始化示例","流程规则"]'::jsonb,
 '系统默认初始化数据',
 'active', true, 'faq', 'manual', true, 'system', 'seed-default-goodcase-v1', '[]'::jsonb,
 'goodcase'
WHERE NOT EXISTS (SELECT 1 FROM vbe44tzkgsjg_knowledge)
ON CONFLICT(manual_key) DO NOTHING;
