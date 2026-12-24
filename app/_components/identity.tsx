'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import type { Member } from '@/lib/types';

interface IdentityCtx {
  /** 当前会话身份（服务端会话驱动）；null = 未认证（加载中或未登录） */
  identity: Member | null;
  members: Member[];
  ldapAccount: string | null;
  /** 会话状态：loading=查询中 / anon=未认证 / authed=已认证 */
  authState: 'loading' | 'anon' | 'authed';
  /** 预览/本地手动登录（线上域名服务端拒绝手动账号，返回 401） */
  manualLogin: (account: string, relay?: boolean) => Promise<{ ok: boolean; error?: string }>;
  /** 线上 SSO 中继登录：浏览器探测公司登录态拿账号 → 服务端签发会话 */
  ssoRelayLogin: () => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  refreshMembers: () => Promise<void>;
  isAdmin: boolean;
}

const Ctx = createContext<IdentityCtx>({
  identity: null,
  members: [],
  ldapAccount: null,
  authState: 'loading',
  manualLogin: async () => ({ ok: false }),
  ssoRelayLogin: async () => ({ ok: false }),
  logout: async () => {},
  refreshMembers: async () => {},
  isAdmin: false,
});

/**
 * 从公司 SSO 用户信息中提取 LDAP 账号。
 * 公司门户官方契约：{ code: 1, data: { name: <LDAP账号>, ... } }——
 * 门户 store 以 userInfo.name 作为 currentLdap（查部门、匹配流程 assignee）。
 * 兜底保留 ldap/username/uid/id 以防网关变体。
 */
function pickLdap(u: Record<string, unknown>): string {
  const candidates = [u.ldap, u.name, u.username, u.uid, u.id];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim()) return c.trim().slice(0, 50);
    if (typeof c === 'number' && Number.isFinite(c)) return String(c);
  }
  return '';
}

export function IdentityProvider({ children }: { children: React.ReactNode }) {
  const [identity, setIdentity] = useState<Member | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [authState, setAuthState] = useState<'loading' | 'anon' | 'authed'>('loading');

  const refreshMembers = async () => {
    try {
      const res = await fetch('/api/members');
      const data = await res.json();
      if (data.success) setMembers(data.members);
    } catch {
      // ignore
    }
  };

  // 服务端会话是唯一身份来源：GET /api/auth/session 拿当前 LDAP 账号
  // （替代旧的 localStorage 方案——那会让任何人手动注入身份获得全权限）
  useEffect(() => {
    const isGithubPages = typeof window !== 'undefined' && window.location.hostname.endsWith('github.io');
    if (process.env.NEXT_PUBLIC_GITHUB_PAGES === '1' || isGithubPages) {
      setIdentity({ id: 1, name: 'wanlongbj', role: 'admin' });
      setAuthState('authed');
      setMembers([{ id: 1, name: 'wanlongbj', role: 'admin' }]);
      return;
    }
    (async () => {
      try {
        const res = await fetch('/api/auth/session');
        if (res.ok) {
          const data = await res.json();
          if (data?.success && data.user?.ldap) {
            setIdentity({
              id: 0,
              name: String(data.user.ldap),
              role: 'admin',
            } satisfies Member);
            setAuthState('authed');
            refreshMembers();
            return;
          }
        }
      } catch {
        // ignore
      }
      setAuthState('anon');
    })();
  }, []);

  const manualLogin = async (account: string, relay = false) => {
    try {
      const res = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // relay=true：账号来自浏览器端公司 SSO 探测（线上域名仅接受此通道）
        body: JSON.stringify(relay ? { account, relay: true } : { account }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success && data.user?.ldap) {
        setIdentity({ id: 0, name: String(data.user.ldap), role: 'admin' } satisfies Member);
        setAuthState('authed');
        refreshMembers();
        return { ok: true };
      }
      return { ok: false, error: data?.error ?? '登录失败' };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : '网络错误' };
    }
  };

  /**
   * 线上 LDAP 中继登录：浏览器直连公司 SSO 接口（跨域携带 .zhenguanyu.com cookie，
   * CORS 已放行）拿到当前 LDAP 账号后中继给服务端换本站会话。
   * 服务端 cookie 转发拿不到登录态时（SSO cookie 不随子域请求流动），此通道兜底。
   */
  const ssoRelayLogin = async (): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetch('https://www.zhenguanyu.com/api/home/v2/user/info', {
        credentials: 'include',
        headers: { accept: 'application/json' },
      });
      if (!res.ok) return { ok: false, error: `SSO 探测失败（${res.status}）` };
      const data = (await res.json()) as {
        code?: number | string;
        data?: Record<string, unknown>;
      } & Record<string, unknown>;
      // 公司契约：code===1 表示业务成功（HTTP 200 也可能是未登录态的业务错误）
      if (data.code !== undefined && String(data.code) !== '1') {
        return {
          ok: false,
          error: typeof data.message === 'string' && data.message ? data.message : 'SSO 登录态无效',
        };
      }
      const ldap = pickLdap((data.data ?? data) as Record<string, unknown>);
      if (!ldap) return { ok: false, error: 'SSO 未返回账号' };
      return manualLogin(String(ldap), true);
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'SSO 探测异常' };
    }
  };

  const logout = async () => {
    try {
      await fetch('/api/auth/session', { method: 'DELETE' });
    } catch {
      // ignore
    }
    setIdentity(null);
    setAuthState('anon');
  };

  return (
    <Ctx.Provider
      value={{
        identity,
        members,
        ldapAccount: identity?.name ?? null,
        authState,
        manualLogin,
        ssoRelayLogin,
        logout,
        refreshMembers,
        isAdmin: identity != null,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useIdentity() {
  return useContext(Ctx);
}

export function IdentityBanner({ onSwitch }: { onSwitch?: () => void }) {
  const { identity } = useIdentity();
  if (!identity) return null;
  return (
    <button
      onClick={onSwitch}
      className="flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-sm text-white hover:bg-white/20"
      title="退出登录"
    >
      <span className="inline-block h-2 w-2 rounded-full bg-amber-400" />
      {identity.name}
      <span className="text-white/50">LDAP</span>
      <span className="text-white/60">管理员</span>
    </button>
  );
}
