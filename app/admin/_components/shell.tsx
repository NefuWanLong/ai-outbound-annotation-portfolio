'use client';

import Link from 'next/link';
import { IdentityProvider, useIdentity } from '@/app/_components/identity';
import {
  IconImport,
  IconTag,
  IconRobot,
  IconClipboard,
  IconBox,
} from '@/app/_components/icons';

const NAV = [
  { href: '/admin/data', label: '数据管理', Icon: IconImport },
  { href: '/admin/rules', label: '标注规则', Icon: IconTag },
  { href: '/admin/ai-review', label: 'AI 预标注', Icon: IconRobot },
  { href: '/admin/tasks', label: '任务管理', Icon: IconClipboard },
  { href: '/admin/evalset', label: '评测集', Icon: IconBox },
];

function ShellInner({ children }: { children: React.ReactNode }) {
  const { identity, authState, logout } = useIdentity();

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
    <div className="flex min-h-screen bg-zinc-100">
      <aside className="flex w-52 flex-col bg-slate-900 py-5 text-zinc-300">
        <div className="mb-6 px-5">
          <div className="text-base font-bold text-white">评测集标注平台</div>
          <div className="mt-0.5 text-xs text-zinc-500">管理端</div>
        </div>
        <nav className="flex-1 space-y-1 px-3">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition hover:bg-white/10 hover:text-white"
            >
              <n.Icon className="h-4 w-4 shrink-0 text-indigo-600" stroke strokeWidth={1.8} />
              {n.label}
            </Link>
          ))}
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
      <main className="flex-1 p-6 lg:p-8">
        <div className="mx-auto max-w-5xl">{children}</div>
      </main>
    </div>
  );
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  return (
    <IdentityProvider>
      <ShellInner>{children}</ShellInner>
    </IdentityProvider>
  );
}
