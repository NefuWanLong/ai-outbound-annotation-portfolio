# 已核验证据

- 必需平台 GET localhost:3000/api/projects/vbe44tzkgsjg/database 成功：main=production、dev=test，Ready。
- 通过源码规定的生产 Pod 服务 `/pod/api/supabase/query` 查询 workspace，连接仅在内存中使用，未回显/落盘凭证。默认测试服务返回404，生产服务返回200。
- 使用现有签名 session 格式、已有成员及项目现有 secret 配置，真实 HTTPS /api/knowledge 复现500：column ai_owned does not exist；修复后两次真实请求200 success=true。
- main原有29条知识，缺少ownership/revision、来源/修订/处理表、提炼表和状态、保护触发器；history已存在。
- 新文件20261216000000_repair_knowledge_maintenance.sql只加缺失结构，不重放任何历史迁移。首次42601 dollar delimiter语法错误，事务未提交，原文件修正后成功。
- 事务提交前校验全部26张既有项目表count及原字段hash完全一致；knowledge新增字段不纳入旧字段hash比较。before.json/after.json/verified.json保留指纹。
- main：知识29，人工标注560，AI标注1024，任务6，任务项603，会话3998，轮次94621，评测集条目315；全部保留。main原记录没有ownership信息，保守默认人工保护，不凭created_by猜测AI归属。
- dev只读检查5条：人工2条（protected）；AI3条（其中2条protected），未修改dev。
- knowledge_guard已存在；rollback内真实测试AI改保护知识及DELETE均被拒绝，测试未保留内容变更。
- 根因：内部项目不能假设平台发布会迁移；代码启动白名单未包含维护、提炼状态，trace漏history。已新增受SHA256锁定的修复白名单；打包脚本改为直接遍历运行时白名单并逐项validate，附加到instrumentation trace；next.config补齐。
- full-schema已有等价结构，新增reconciliation注释并更新schema hash记录，没有执行full-schema。
- 新打包/白名单代码尚未发布，需下一次常规发布生效；当前生产数据库及接口已修好，无须以发布作为本次恢复前提。
