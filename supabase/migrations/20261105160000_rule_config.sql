-- 标注规则配置化：custom_tags 增加规则描述，并种子化默认 6 类问题规则
-- 说明：预置分类作为「默认规则集」落库（带描述），管理员可在规则页增删改描述；
--       打标页从 DB 读规则集，规则页删掉的不再出现在打标页。

ALTER TABLE vbe44tzkgsjg_custom_tags
  ADD COLUMN IF NOT exists description TEXT NOT NULL DEFAULT '';

INSERT INTO vbe44tzkgsjg_custom_tags (name, description) VALUES
  ('重复话术', 'AI 在相邻或连续多轮重复几乎相同的话术，未根据用户应答推进对话流程'),
  ('打断处理', '用户打断 AI 后，AI 未能正确识别打断并恢复/调整话术，或回复被截断后未衔接'),
  ('沉默应对', '用户沉默/无应答时，AI 未按预期重试唤醒、更换话术或礼貌结束通话'),
  ('答非所问', 'AI 回复与用户提问意图不匹配，答非所问或绕开用户问题'),
  ('业务错误', 'AI 给出与业务事实不符的信息（价格、课程内容、政策等）'),
  ('其他', '无法归入以上类别的其他问题，请在备注中补充说明')
ON CONFLICT (name) DO NOTHING;
