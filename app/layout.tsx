import type { Metadata } from 'next';
import './globals.css';
import StaticApiShim from './_components/static-api-shim';

export const metadata: Metadata = {
  title: '离线评测集标注平台',
  description:
    '任务派发 → 多人标注 → 验收 → 评测集构建，用于离线模型评测的闭环标注工具',
};

/**
 * 认证说明：这里不再注入公司 SSO 的浏览器端跳转脚本。
 * 登录态由服务端会话网关（proxy.ts + /api/auth/session）强制，
 * 旧脚本在每次刷新时会因跨域预检失败而把已登录用户再次踢去登录页。
 */
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN">
      <body>
        <StaticApiShim />
        {children}
      </body>
    </html>
  );
}
