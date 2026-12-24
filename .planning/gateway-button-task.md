# 任务计划：规则页新增「网关配置」按钮

## 背景
`/admin/rules` 页「AI 标注模型」区块因服务端缺 `ANTHROPIC_BASE_URL` / `ANTHROPIC_API_KEY` 而报
「未能获取平台模型列表」。用户要求在顶部工具栏（恢复默认规则 / 新增规则右侧）加一个按钮，
直接在页面内配置 AI 网关。

## 方案
- 配置存数据库 `vbe44tzkgsjg_settings`（KV 表已存在），key = `ai_gateway_config`，
  值为 JSON：`{ baseUrl, apiKey, updatedAt, updatedBy }`。API Key 存库不回传明文（前端只显示掩码）。
- 读取优先级：DB 配置 → 环境变量。整条 AI 链路统一：
  - `app/api/ai-models/route.ts`（模型列表）
  - `app/api/task-items/[id]/ai-labels/route.ts`（AI 预标注，经 buildAgent）
  - `lib/agent-runtime/create-agent.ts`（provider env 注入）
- 页面：`app/admin/rules/page.tsx` 工具栏加「⚙ 网关配置」按钮 → 弹窗（baseUrl + apiKey 输入、
  保存/清除、当前状态展示、保存后自动重载模型列表）。
- 新 API：`app/api/ai-gateway/route.ts` GET/PUT/DELETE（会话保护由 proxy.ts 统一覆盖 /api/*）。

## 阶段
- [x] Phase 1 探查链路（ai-models、buildAgent、auth、settings 表）
- [ ] Phase 2 lib/ai-model.ts 网关配置读写函数
- [ ] Phase 3 create-agent.ts 注入 DB 配置
- [ ] Phase 4 /api/ai-gateway 路由
- [ ] Phase 5 ai-models 路由接入
- [ ] Phase 6 页面按钮 + 弹窗
- [ ] Phase 7 验证（curl + 日志 + build）

## 决策记录
- 不写 .env.local（平台管理文件，手工写会被拦截且重建丢失）；DB 是正确持久化位置。
- Key 明文存 DB（内网管理端，postgres 直连；回传前端时掩码）。
- buildAgent 改 async：唯一调用点在 ai-labels route，影响可控。
