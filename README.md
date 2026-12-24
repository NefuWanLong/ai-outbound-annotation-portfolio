# nextjs-fullstack

- **类型**：前后端一体化项目
- **技术栈**：Next.js 16 + React 19 + TypeScript 5 + Tailwind CSS v4
- **用途**：需要前后端一体化的全栈 Web 应用
- **特点**：
  - ✅ Next.js 16 App Router
  - ✅ API Routes 预配置
  - ✅ SSR/SSG 支持
  - ✅ Tailwind CSS v4（使用 `@tailwindcss/postcss`）
  - ✅ lucide-react 图标库（AI 推荐使用）
  - ✅ shadcn/ui 工具库（clsx, class-variance-authority, tailwind-merge）
  - ✅ CORS 配置已预置
  - ✅ ESLint 配置
  - ✅ 示例 API 路由和页面
  - ✅ 双数据库连接模式（Supabase SDK + PostgreSQL 直连）
  - ✅ 自动化数据库初始化脚本

## 数据库配置与发布

标注平台运行时需要 PostgreSQL 直连变量 `USER_POSTGRESQL_URL`，请在本地通过 .env.local 提供。
空库使用 `pnpm db:init`；已有库使用 `pnpm db:check` 和 `pnpm db:migrate`，禁止重跑全量脚本。
生产发布只用显式的 `PUBLISH_DATABASE_URL`。迁移、首次接入和发布步骤见[迁移手册](supabase/README.md)。
