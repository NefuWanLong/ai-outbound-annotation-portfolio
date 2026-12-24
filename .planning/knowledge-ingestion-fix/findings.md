# 实际证据与根因

## 环境与边界
本轮操作为本项目 localhost:8000 运行环境及 .env.local 指向的 USER_POSTGRESQL_URL 项目数据库，不是 aiwh.rush.zhenguanyu.com 生产环境，也不声称独立测试站已部署。Chrome DevTools缺可执行文件；Browser MCP没有连接。因此无法确认用户浏览器JavaScript执行情况或点击交互。本机认证HTTP已实际发出且收到响应，使用现有admin签名会话机制，没有修改用户、泄露cookie或token。

## 复现
原代码认证POST /api/tasks/8/knowledge-extraction action=ingest 返回500 {"error":"提炼服务暂不可用，请重试"}。同一历史记录id c583c5a2-2547-494e-aec2-0f8fd38918bd 为completed、3项。真实maintain调用（真实模型网关，非注入分类器）抛出原始错误 Invalid semantic response。

数据库bigint候选id为字符串，原始模型prompt直接使用数据库候选，但校验期待Number(id)，validateRelations严格includes不接受字符串。原模型协议不一致导致真实数据失败；之前合成探测id=1数字因此漏检。修复在发送prompt前统一数字ID，严格验证不放宽。相同真实历史通过真实网关语义比较后HTTP200并提交，证明不是网关不可达或SQL触发器阻断。原路由将任何入库错误误报成提炼服务失败，且没有独立入库持久化状态，形成completed预览但库不增长的误导。

## 实际保留结果
来源130 未建立有效沟通即推进信息核对 -> new #49。
来源131 查找失败后重复无效引导 -> protected #4；真实语义判duplicate，人工保护优先，不改内容和启用状态。
来源132 忽视金额差异仍推进支付 -> new #50。
六类统计：新增2、更新0、重复0、保护1、冲突0、失败0。知识总数2到4。本轮没有rollback真实入库结果。

## 保护证据
两条人工知识全行hash（包括启用状态）前后 f0266d4f08ca4d80cf377f885b5c3679。
历史extraction id/input_hash/result组合hash前后 3852857bd5adb79b8f9adfa50e74ab9c。
labels dc6f5240f6f6c33532166812a7682ea4；label_reviews e3baca2e925f3e44ca505dccb09c326f；evalsets e6b78902a14cadfd03f5caf4a4963b05；evalset_items a489028249267cab09596f6bd5d45c73；custom_tags 0f1e2672c4e06011ddac0408d00188d2。真实重放脚本断言前后一致。

## SQL与状态
新migration 20261214220000_knowledge_ingestion_state.sql已从文件执行，full-schema与同步记录已同步；旧migration未改。提炼status/error与ingestion_status/error/results独立，成功原子保存，失败rollback后独立保存逐条failed结果。重试completed仅入库，不再调用提炼模型；已处理索引重放跳过语义模型。原表锁、人工保护触发器保留。知识链接使用现有console重写路径与条目锚点，未新增admin路由。

部署边界：本轮未发布/迁移生产；现有启动迁移白名单不包含复杂维护迁移及本轮迁移，不能承诺生产已修复或发布时自动迁移。
