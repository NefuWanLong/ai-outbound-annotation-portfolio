# 生产知识结构修复

- [完成] 真实生产 HTTP、认证、平台数据库环境和安全连接获取调查。
- [完成] 阅读启动、打包及发布机制，逐项核对生产结构；保存知识及业务 count/hash。
- [完成] 新建只补缺失的幂等 migration、同步 full-schema，修复迁移白名单/打包。
- [完成] 经安全渠道执行main生产增量迁移，验证26张原表数据不变、结构及认证API恢复。
- [完成] 117 tests/types/build通过、日志检查及8000 HTTP200；生产真实API两次HTTP200。

发布边界：生产DB修复已生效；防复发代码在工作区，尚未发布。浏览器不可用，采用真实认证HTTPS接口验收。详细见findings.md及progress.md。

约束：不清库、不重建、不重放历史迁移、不改已发布迁移、不输出凭证、不提交 git。

初步证据：生产首页 HTTP 200；GET localhost:3000/api/projects/vbe44tzkgsjg/database 成功，production=main、test=dev，均 Ready。旧规划明确生产未迁移且启动白名单未包含复杂触发器迁移。
planning skill 文件已阅读；Skill 调用返回 Unknown skill，按已读规范手动落盘。
