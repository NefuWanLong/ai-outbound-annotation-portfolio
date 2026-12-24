-- ===== 标注规则层级 (20261109110000) =====
-- 给标注规则（问题分类）加上层级维度，与《AI外呼模型单项能力评测维度》一致：
--   category    = 归类（5 大类：理解与承接 / 业务说明、操作引导与故障处理 /
--                     收线与边界控制 / 表达与异常控制 / 知识与一致性）
--   sub_category = 二级分类（意图识别错误、操作进度确认…；空串 = 无二级分类，如「其他」）
-- 规则配置页与标注台按「归类 → 二级分类」分组展示；自定义规则默认无层级（可后续补配）。

ALTER TABLE vbe44tzkgsjg_custom_tags
  ADD COLUMN IF NOT EXISTS category    TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS sub_category TEXT NOT NULL DEFAULT '';

-- 按维度文档回填 13 项具体问题 + 兜底「其他」的层级
UPDATE vbe44tzkgsjg_custom_tags SET category = '理解与承接', sub_category = '意图识别错误'
  WHERE name = '06｜家长提问后答非所问';

UPDATE vbe44tzkgsjg_custom_tags SET category = '理解与承接', sub_category = '需求诊断/异议处理不好'
  WHERE name = '08｜未针对家长的问题进行有效回应';

UPDATE vbe44tzkgsjg_custom_tags SET category = '业务说明、操作引导与故障处理', sub_category = '操作进度确认'
  WHERE name = '07｜操作进度未对齐/过早推进';

UPDATE vbe44tzkgsjg_custom_tags SET category = '业务说明、操作引导与故障处理', sub_category = '业务说明与操作指引'
  WHERE name = '10｜说明与指引不清晰/不完整';

UPDATE vbe44tzkgsjg_custom_tags SET category = '业务说明、操作引导与故障处理', sub_category = '故障诊断与澄清'
  WHERE name = '09｜操作故障定位不足';

UPDATE vbe44tzkgsjg_custom_tags SET category = '业务说明、操作引导与故障处理', sub_category = '重试与恢复策略'
  WHERE name = '13｜无效方法重复/故障恢复不当';

UPDATE vbe44tzkgsjg_custom_tags SET category = '收线与边界控制', sub_category = '暂停、转接与结束决策'
  WHERE name = '16｜应暂停、转接或结束时，仍继续推进';

UPDATE vbe44tzkgsjg_custom_tags SET category = '表达与异常控制', sub_category = '系统卡死'
  WHERE name = '05｜死循环';

UPDATE vbe44tzkgsjg_custom_tags SET category = '表达与异常控制', sub_category = '未设二级分类'
  WHERE name = '22｜读出思考过程';

UPDATE vbe44tzkgsjg_custom_tags SET category = '表达与异常控制', sub_category = '表达冗余/无效重复'
  WHERE name = '18｜被打断后重复原话';

UPDATE vbe44tzkgsjg_custom_tags SET category = '知识与一致性', sub_category = '事实错误'
  WHERE name IN ('19｜自身身份前后不一致', '20｜品牌知识错误', '21｜用户纠正年级后仍说错');

-- 兜底类：不归入任何维度层级
UPDATE vbe44tzkgsjg_custom_tags SET category = '', sub_category = ''
  WHERE name = '其他';
