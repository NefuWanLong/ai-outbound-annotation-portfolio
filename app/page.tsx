'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { IdentityProvider, useIdentity } from './_components/identity';
import { IconTag } from './_components/icons';

function IdentityGate() {
  const { identity, authState, manualLogin, ssoRelayLogin, members } = useIdentity();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get('next') ?? '/admin/data';
  const [manual, setManual] = useState(false);
  const [account, setAccount] = useState('');
  const [manualErr, setManualErr] = useState<string | null>(null);
  const [isProd, setIsProd] = useState(false);
  const [relayTried, setRelayTried] = useState(false);
  // 水合守卫：本组件在水合期间可能挂起（useSearchParams + Suspense），而父级
  // IdentityProvider（Suspense 之外）的会话查询 effect 会在挂起间隙提前把
  // authState 置为 anon——若不拦截，水合首帧会渲染「未登录」分支，与服务端
  // 渲染的「检查登录态」HTML 不一致（hydration mismatch）。mounted 仅在本组件
  // 水合提交后的 effect 中置真，保证水合首帧与服务端渲染完全一致。
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // 线上域名不做手动兜底（服务端同样拒绝），仅预览/本地展示
  useEffect(() => {
    setIsProd(window.location.host === 'aiwh.rush.zhenguanyu.com');
    // 清理旧版 localStorage 身份残留（身份现由服务端会话唯一决定）
    try {
      localStorage.removeItem('eval_annotation_identity');
    } catch {
      // ignore
    }
  }, []);

  // 线上未认证：自动尝试 SSO 中继登录一次（浏览器直连公司 SSO 拿账号）
  useEffect(() => {
    if (isProd && authState === 'anon' && !relayTried) {
      setRelayTried(true);
      ssoRelayLogin().then((res) => {
        if (!res.ok) setManualErr(res.error ?? 'SSO 登录未通过');
      });
    }
  }, [isProd, authState, relayTried, ssoRelayLogin]);

  // 已认证：自动进入（支持 ?next= 登录后回跳原始页面）
  useEffect(() => {
    if (identity && authState === 'authed') {
      const target = nextPath.startsWith('/') ? nextPath : '/admin/data';
      window.location.href = target;
    }
  }, [identity, authState, nextPath]);

  const doManualLogin = async () => {
    const name = account.trim();
    if (!name) return;
    const res = await manualLogin(name);
    if (!res.ok) setManualErr(res.error ?? '登录失败');
  };

  const enterAsMember = async (name: string) => {
    const res = await manualLogin(name);
    if (!res.ok) setManualErr(res.error ?? '登录失败');
  };

  const shell = (children: React.ReactNode) => (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-indigo-950 via-slate-900 to-zinc-900 p-6">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-2xl">{children}</div>
    </main>
  );

  // 会话查询中：静默过渡态（水合首帧强制走此分支，与 SSR HTML 一致）
  if (!mounted || authState === 'loading') {
    return shell(
      <div className="text-center">
        <div className="mx-auto mb-3 flex h-14 w-14 animate-pulse items-center justify-center rounded-2xl bg-indigo-600 text-white">
          <IconTag className="h-7 w-7" stroke strokeWidth={1.8} />
        </div>
        <p className="text-sm text-zinc-500">正在检查登录态…</p>
      </div>
    );
  }

  // 已认证：自动跳转过渡态
  if (identity) {
    return shell(
      <div className="text-center">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-600 text-white">
          <IconTag className="h-7 w-7" stroke strokeWidth={1.8} />
        </div>
        <h1 className="text-xl font-bold text-zinc-900">离线评测集标注平台</h1>
        <p className="mt-2 text-sm text-zinc-500">LDAP 认证通过：{identity.name}，正在进入…</p>
      </div>
    );
  }

  // 线上 SSO 中继进行中
  if (isProd && !relayTried) {
    return shell(
      <div className="text-center">
        <div className="mx-auto mb-3 flex h-14 w-14 animate-pulse items-center justify-center rounded-2xl bg-indigo-600 text-white">
          <IconTag className="h-7 w-7" stroke strokeWidth={1.8} />
        </div>
        <p className="text-sm text-zinc-500">正在通过公司 LDAP 验证登录态…</p>
      </div>
    );
  }

  // 未认证：线上只允许跳公司 LDAP 登录；预览/本地可手动指定账号
  return shell(
    <div>
      <div className="mb-6 text-center">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-600 text-white">
          <IconTag className="h-7 w-7" stroke strokeWidth={1.8} />
        </div>
        <h1 className="text-xl font-bold text-zinc-900">离线评测集标注平台</h1>
        <p className="mt-1 text-sm text-zinc-500">登录经公司 LDAP 认证，认证通过后自动进入系统</p>
      </div>

      <a
        href={`https://account.zhenguanyu.com/login?service=${encodeURIComponent(
          typeof window !== 'undefined' ? window.location.origin + nextPath : ''
        )}`}
        className="flex w-full items-center justify-center rounded-xl bg-indigo-600 py-3 text-sm font-medium text-white transition hover:bg-indigo-700"
      >
        使用公司 LDAP 账号登录
      </a>
      {manualErr && isProd && (
        <p className="mt-3 text-center text-xs text-red-600">{manualErr}</p>
      )}

      {!isProd && (
        <div className="mt-6 border-t border-zinc-100 pt-4">
          <p className="mb-2 text-xs text-zinc-400">
            预览/本地环境（无公司登录态）兜底：手动指定 LDAP 账号进入
          </p>
          {manual || members.length > 0 ? (
            <div className="space-y-2">
              {members.map((m) => (
                <button
                  key={m.id}
                  onClick={() => enterAsMember(m.name)}
                  className="flex w-full items-center justify-between rounded-xl border border-zinc-200 px-4 py-2.5 text-left transition hover:border-indigo-400 hover:bg-indigo-50"
                >
                  <span className="flex items-center gap-2.5">
                    <span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-400" />
                    <span className="font-medium text-zinc-800">{m.name}</span>
                  </span>
                  <span className="text-xs text-zinc-400">管理员</span>
                </button>
              ))}
              {!manual && (
                <button
                  onClick={() => setManual(true)}
                  className="w-full rounded-xl border border-dashed border-zinc-300 py-2.5 text-sm text-zinc-500 hover:border-indigo-400 hover:text-indigo-600"
                >
                  + 指定其他账号进入
                </button>
              )}
            </div>
          ) : (
            <button
              onClick={() => setManual(true)}
              className="w-full rounded-xl border border-dashed border-zinc-300 py-2.5 text-sm text-zinc-500 hover:border-indigo-400 hover:text-indigo-600"
            >
              + 指定账号进入（预览兜底）
            </button>
          )}
          {manual && (
            <div className="mt-3 flex gap-2">
              <input
                value={account}
                onChange={(e) => setAccount(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && doManualLogin()}
                placeholder="输入 LDAP 账号"
                className="flex-1 rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-800 outline-none focus:border-indigo-500"
              />
              <button
                onClick={doManualLogin}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white hover:bg-indigo-700"
              >
                进入
              </button>
            </div>
          )}
          {manualErr && <p className="mt-2 text-xs text-red-600">{manualErr}</p>}
        </div>
      )}
    </div>
  );
}

export default function Page() {
  return (
    <IdentityProvider>
      <Suspense
        fallback={
          <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-indigo-950 via-slate-900 to-zinc-900 p-6">
            <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-2xl">
              <div className="mx-auto mb-3 flex h-14 w-14 animate-pulse items-center justify-center rounded-2xl bg-indigo-600 text-white">
                <IconTag className="h-7 w-7" stroke strokeWidth={1.8} />
              </div>
              <p className="text-sm text-zinc-500">正在加载…</p>
            </div>
          </main>
        }
      >
        <IdentityGate />
      </Suspense>
    </IdentityProvider>
  );
}
