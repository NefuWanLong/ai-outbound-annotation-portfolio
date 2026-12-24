# 验收

- pnpm tests：117通过，0失败（首次两个固定白名单旧断言失败，补充新批准文件后全过）。
- pnpm exec tsc --noEmit：通过。
- NEXT_BUILD_DIR=.next-production-repair pnpm build：通过；postbuild成功打包6个精确白名单文件，包含修复文件；构建不执行SQL。
- git diff --check：通过；未git提交。
- localhost:8000：HTTP200。
- 真实生产 /api/knowledge：修复前500，修复后200 success=true，再次验证200。
- dev-server.log存在既往Unexpected end of JSON input一条，不存在ai_owned/startup-migrations错误匹配；不能据此宣称生产服务端日志全量无错误。
- Chrome缺失、Browser MCP未连接，因此无浏览器交互验收；已用认证真实生产HTTP替代。
- 未重建、清空、执行历史migration或修改已部署migration；未修改dev数据。
- 日志：/tmp/knowledge-repair-tests.log、/tmp/knowledge-repair-types.log、/tmp/knowledge-repair-build.log、/tmp/knowledge-repair-live.log。
