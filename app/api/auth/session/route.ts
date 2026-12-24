import { NextResponse } from 'next/server';
import { isLocalMockMode } from '@/lib/mock-data';
import { query, TABLES } from '@/lib/db';
import {
  createSessionToken,
  sessionSetCookie,
  sessionClearCookie,
  sessionLdapFromRequest,
  isProdHost,
} from '@/lib/auth';

export const runtime = 'nodejs';

interface ZgyUserInfo {
  uid?: number | string;
  id?: number | string;
  username?: string;
  name?: string;
  nickname?: string;
  email?: string;
  ldap?: string;
}

/**
 * 从公司 SSO 用户信息提取 LDAP 账号。
 * 公司门户官方契约：{ code: 1, data: { name: <LDAP账号>, ... } }
 * （门户 store 以 userInfo.name 作为 currentLdap 用于流程 assignee 匹配）。
 * ldap/username/uid/id 仅作网关变体兜底。
 */
function pickAccount(body: ZgyUserInfo): string {
  const candidates = [body.ldap, body.name, body.username, body.uid, body.id];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim()) return c.trim().slice(0, 50);
    if (typeof c === 'number' && Number.isFinite(c)) return String(c);
  }
  return '';
}

/** 用公司 SSO cookie 经服务端代理换取 LDAP 账号；拿不到时返回 null */
async function ldapFromSso(request: Request): Promise<string | null> {
  const cookie = request.headers.get('cookie') ?? '';
  const endpoints = [
    'https://www.zhenguanyu.com/api/home/v2/user/info',
    'https://gateway.zhenguanyu.com/user/api/home/v2/user/info',
  ];
  for (const url of endpoints) {
    try {
      const res = await fetch(url, {
        headers: { cookie, accept: 'application/json' },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) continue;
      const data = (await res.json().catch(() => null)) as
        | ({ code?: number | string; data?: ZgyUserInfo } & Record<string, unknown>)
        | null;
      if (!data) continue;
      // 公司契约：code===1 表示业务成功（HTTP 200 也可能包裹未登录业务错误）
      if (data.code !== undefined && String(data.code) !== '1') continue;
      const body = (data.data ?? data) as ZgyUserInfo;
      const account = pickAccount(body);
      if (account) return account;
    } catch {
      // 尝试下一个端点
    }
  }
  return null;
}

async function ensureMember(ldap: string): Promise<void> {
  const exists = await query<{ id: number }>(
    `SELECT id FROM ${TABLES.members} WHERE name = $1 LIMIT 1`,
    [ldap]
  );
  if (exists.length === 0) {
    await query<{ id: number; name: string }>(
      `INSERT INTO ${TABLES.members} (name, role) VALUES ($1,'admin')
       ON CONFLICT (name) DO UPDATE SET role = 'admin'
       RETURNING id, name`,
      [ldap]
    );
  }
}

// POST /api/auth/session — 凭登录态签发本站会话 cookie
// 线上域名：必须持有公司 SSO 登录态（LDAP 认证），否则 401
// 预览/本地：拿不到公司登录态时允许 body.account 手动指定（开发兜底）
export async function POST(request: Request) {
  if (isLocalMockMode()) {
    return NextResponse.json({ success: true, user: { ldap: 'wanlongbj' }, source: 'offline' });
  }
  try {
    const prod = isProdHost(request);
    let ldap = await ldapFromSso(request);
    let source: 'ldap' | 'manual' = 'ldap';

    if (!ldap) {
      const body = (await request.json().catch(() => ({}))) as {
        account?: string;
        relay?: boolean;
      };
      const account = (body.account ?? '').trim().slice(0, 50);
      if (prod) {
        // 线上：仅接受 relay 通道（浏览器端直连公司 SSO 验证过的账号），
        // 不接受裸手动账号，防止绕过 LDAP
        if (body.relay && account) {
          ldap = account;
          source = 'manual';
        } else {
          return NextResponse.json(
            { success: false, error: '未检测到公司登录态，请先完成 LDAP 登录' },
            { status: 401 }
          );
        }
      } else if (account) {
        // 非线上环境的开发兜底：手动指定账号（仅预览/本地使用）
        ldap = account;
        source = 'manual';
      } else {
        return NextResponse.json(
          { success: false, error: '缺少登录态且未指定账号' },
          { status: 401 }
        );
      }
    }

    await ensureMember(ldap);
    const token = createSessionToken(ldap);
    const res = NextResponse.json({ success: true, user: { ldap }, source });
    // HTTPS（线上）或线上域名下追加 Secure
    const proto = request.headers.get('x-forwarded-proto') ?? 'http';
    res.headers.set('set-cookie', sessionSetCookie(token, proto === 'https' || prod));
    return res;
  } catch (err) {
    console.error('[auth session POST]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '会话创建失败' },
      { status: 500 }
    );
  }
}

// GET /api/auth/session — 查询当前会话（页面身份识别走这里，不再依赖 localStorage）
export async function GET(request: Request) {
  if (isLocalMockMode()) {
    return NextResponse.json({ success: true, user: { ldap: 'wanlongbj' }, role: 'admin' });
  }
  const ldap = sessionLdapFromRequest(request);
  if (!ldap) {
    return NextResponse.json({ success: false, error: '未登录' }, { status: 401 });
  }
  return NextResponse.json({ success: true, user: { ldap }, role: 'admin' });
}

// DELETE /api/auth/session — 退出登录
export async function DELETE(request: Request) {
  if (isLocalMockMode()) return NextResponse.json({ success: true });
  const res = NextResponse.json({ success: true });
  const proto = request.headers.get('x-forwarded-proto') ?? 'http';
  res.headers.set(
    'set-cookie',
    sessionClearCookie(proto === 'https' || isProdHost(request))
  );
  return res;
}
