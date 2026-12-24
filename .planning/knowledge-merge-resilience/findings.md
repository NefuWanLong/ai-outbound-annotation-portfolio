# Findings: Knowledge Merge Resilience

## 真实根因（生产 main 实测证据，2026-12-14）
- 目标任务：tasks.id=1「51个案例标注」；extraction id=`f6f50e07-68f5-4b0d-8bb0-9804f62c2e6a`
- record.error 原文：`AI 提炼失败（网关、超时或引用校验未通过），可明确重试；已完成批次保留`
- snapshot=85 源（1,098,145 字符）、batches=33、partials=33 批 / **78 组**、result 空、status=failed、model=gpt-6.1-sol、created_by=wanlongbj、ingestion pending
- **旧全局归并输入实测 18,338 字符（`{phase:'global_merge',groups:partials.flat()}` 序列化），
  远低于 80000 窗口 → 「窗口超限」假设被证据推翻**。partials 落库是 validateGroups 后的轻量组
  （18,304 字符投影），不含对话历史。
- 78 组对 85 源覆盖完整（partialCoveredSourceIds=85，缺口=0）。
- 真实失败点（排除法+代码路径）：78 组一次性单请求归并 → 模型需在单个输出里精确覆盖 85 个
  sourceIds（覆盖/去重/代表校验极严）→ 三类可折叠失败之一：网关超时（150s abort）、JSON 解析
  失败、引用校验（覆盖/伪造/重叠）失败。advance 的 catch 把这三类全部折叠为统一文案，掩盖了
  具体原因；且每次重试都重做整个 78 组单请求，失败模式可复现。
- dev-server.log：无 tasks/1 提炼 POST 记录（该生产任务从未在本地跑过）；仅历史任务 GET 与
  prompt-review 502 闪断，与根因无关。

## main 知识侧基线（只读）
- knowledge_entries：29 行全部 ai_owned=false（人工），enabled=29，ai=0
- 人工行内容 hash 基线：`683c513906194bd5bd769b044959c68e`
  （md5(string_agg(md5(to_jsonb(t)::text)) ORDER BY id) WHERE NOT ai_owned）
- knowledge_processing=0 行；knowledge_sources=0 行
- knowledge_entries 触发器：knowledge_guard（BEFORE DELETE OR UPDATE）在位
- merge_steps 表不存在（待建）
- 规则分布：16 种规则、97 个规则标注（07=13 最多）；partial 组数分布见 production-inspect.json

## 代码机制（已核对）
- 旧最终归并：advance() → `runModel({phase:'global_merge',groups:r.partials.flat()},model)` 单请求；
  失败重试=重做同一单请求（无分层、无检查点、无错误分类）。
- callExtractionModel：>80000 抛「安全窗口」；AbortSignal.timeout(150000)；acquireGatewaySlot（24/min 滑窗）。
- publicRecord 无归并阶段信息 → 需新增 mergeState。
- maintain() 幂等：processing PK(extraction_id,item_index) 跳过已处理项；整事务+SHARE ROW EXCLUSIVE 锁。

## 固定断言位置（新增迁移需同步更新）
- scripts/startup-migrations.test.ts L14-26：STARTUP_MIGRATIONS 精确 6 文件有序列表
- scripts/knowledge-entries.test.ts L40-52："six additive migrations" 排序 deepEqual
- scripts/library-removal.test.ts L45：full-schema 白名单正则需加 `merge_steps`
- lib/startup-migrations.ts：STARTUP_MIGRATIONS + validate 函数
- 合同：inspect 脚本 --contract 13 张表清单 → 需扩展 knowledge 表后重新生成
  lib/production-schema-contract.json（当前 13 表/142 列/35 索引/48 约束，host=cp-ritzy-tide-…volces.com）

## 生产安全通道（已验证可用）
- POST {POD_DEPLOYMENT_SERVICE_URL||'https://rush-pod-server-test.zhenguanyu.com'}/pod/api/supabase/query
  {workspaceId:'fancy-aloe-c0ed494x'} → branches[branchName==='main'].dbConnectionUrl（仅内存）
- 检查脚本 scripts/inspect-knowledge-merge-production.cjs 已产出 .planning/knowledge-merge-resilience/production-inspect.json

## 设计决策
- 预算 30000 字符/请求；最大 8 层；每步自动重试≤3（退避 1s/2s）；一次 advance 推进一个工作单元
- 层级：L1 按主要规则分桶（桶内超预算再分块）→ L2+ 跨桶单步/分块；单步输出组数≥输入组数（无进展）
  即收敛为最终结果；结果必须 validateGroups 全 85 源 + hydrate 通过才写 completed
- 模型输入只有轻量投影（8 字段+primaryRule），绝不含对话历史
