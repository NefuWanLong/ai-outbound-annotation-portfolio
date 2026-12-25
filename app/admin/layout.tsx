'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { IdentityProvider, useIdentity } from '@/app/_components/identity';
import {
  IconImport,
  IconTag,
  IconRobot,
  IconClipboard,
  IconBox,
  IconTarget,
  IconExternal,
  IconDoc,
} from '@/app/_components/icons';

const NAV = [
  { href: '/admin/data', label: '数据管理', Icon: IconImport },
  { href: '/console/rules', label: '规则管理', Icon: IconTag },
  { href: '/admin/ai-review', label: 'AI 预标注', Icon: IconRobot },
  { href: '/admin/tasks', label: '任务管理', Icon: IconClipboard },
  { href: '/admin/evalset', label: '评测集', Icon: IconBox },
  { href: '/console/knowledge', label: '知识库', Icon: IconDoc },
];

/**
 * 侧边栏导航项：
 * - 当前目录高亮；
 * - 点击其他目录后（路由切换期间）条目置灰并在右侧转圈，
 *   内容区由 app/admin/loading.tsx 展示骨架屏。
 *   说明：本环境的 next/navigation 不导出 useLinkStatus，
 *   故用本地 pending 状态（pathname 变化后自动复位）。
 */
function NavItem({ href, label, Icon }: (typeof NAV)[number]) {
  const pathname = usePathname();
  const [pending, setPending] = useState(false);
  const active = pathname === href || pathname.startsWith(`${href}/`);

  // 路由切换完成（pathname 变化）后结束转圈
  useEffect(() => {
    setPending(false);
  }, [pathname]);

  return (
    <Link
      href={href}
      aria-busy={pending}
      onClick={() => {
        if (!active) setPending(true);
      }}
      className={`flex items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm transition ${
        active
          ? 'bg-white/10 font-medium text-white'
          : 'text-zinc-300 hover:bg-white/10 hover:text-white'
      } ${pending ? 'pointer-events-none opacity-60' : ''}`}
    >
      <Icon className="h-4 w-4 shrink-0 text-indigo-600" stroke strokeWidth={1.8} />
      {label}
      {pending ? (
        <svg
          viewBox="0 0 24 24"
          className="ml-auto h-3.5 w-3.5 shrink-0 animate-spin text-indigo-400"
          fill="none"
          aria-hidden
        >
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3" className="opacity-25" />
          <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        </svg>
      ) : null}
    </Link>
  );
}

function ShellInner({ children }: { children: React.ReactNode }) {
  const { identity, authState, logout } = useIdentity();
  const pathname = usePathname();
  // 评测集页是宽表格型布局（左列表 + 右样本画布），放宽容器；其余页面维持 5xl
  const isTaskList = pathname === '/admin/tasks';
  const isKnowledge = pathname === '/console/knowledge' || pathname === '/admin/knowledge';
  const isRules=pathname==='/console/rules'||pathname==='/admin/rules';
  const isWide = pathname.startsWith('/admin/evalset') || isTaskList || isKnowledge || isRules;
  const isResponsiveShell = isTaskList || isKnowledge || isRules;

  if (authState === 'loading') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-zinc-100">
        <p className="text-zinc-500">正在检查登录态…</p>
      </div>
    );
  }

  if (!identity) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-zinc-100">
        <p className="text-zinc-600">请先登录（公司 LDAP 认证）</p>
        <Link href="/" className="rounded-lg bg-indigo-600 px-5 py-2 text-sm text-white hover:bg-indigo-700">
          返回首页登录
        </Link>
      </div>
    );
  }

  return (
    <div className={`flex min-h-screen bg-zinc-100 ${isResponsiveShell ? 'flex-col sm:flex-row' : ''}`}>
      {/* 侧边栏锁宽不收缩：窄屏下被内容挤压会导致「数据管理」等文字竖排折行 */}
      <aside className={`flex shrink-0 flex-col bg-slate-900 py-5 text-zinc-300 ${isResponsiveShell ? 'w-full sm:w-52' : 'w-52'}`}>
        <div className="mb-6 px-5">
          <div className="text-base font-bold text-white">评测集标注平台</div>
          <div className="mt-0.5 text-xs text-zinc-500">管理端</div>
        </div>
        <nav className="flex-1 space-y-1 px-3">
          {NAV.map((n) => (
            <NavItem key={n.href} {...n} />
          ))}
          <a
            href="https://nefuwanlong.github.io/ai-outbound-eval-portfolio/"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-zinc-300 transition hover:bg-white/10 hover:text-white"
          >
            <IconTarget className="h-4 w-4 shrink-0 text-indigo-600" stroke strokeWidth={1.8} />
            模型评测
            <IconExternal className="ml-auto h-3 w-3 shrink-0 text-zinc-500" stroke strokeWidth={1.8} />
          </a>
        </nav>
        <div className="border-t border-white/10 px-5 pt-4">
          <div className="mb-2 text-xs text-zinc-500">
            <span className="mr-1 inline-block h-2 w-2 rounded-full bg-amber-400" />
            {identity.name} · 管理员
          </div>
          <button
            onClick={() => logout().then(() => (window.location.href = '/'))}
            className="text-xs text-zinc-400 hover:text-white"
          >
            退出登录（{identity.name}）→
          </button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 xl:p-6">
        <div className={`mx-auto ${isWide ? 'max-w-[1600px]' : 'max-w-5xl'}`}>{children}</div>
      </main>
    </div>
  );
}

/**
 * 管理端共享布局：侧边栏壳只挂载一次，页面间切换不再重建壳、
 * 不再重复检查登录态（此前每页各自包 AdminShell 导致切目录闪屏）。
 * 目录切换期间展示骨架屏（loading.tsx）+ 导航项转圈。
 */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <IdentityProvider>
      <ShellInner>{children}</ShellInner>
    </IdentityProvider>
  );
}
