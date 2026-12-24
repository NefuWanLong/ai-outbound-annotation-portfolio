import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

interface ZgyUserInfo {
  uid?: number | string;
  id?: number | string;
  username?: string;
  name?: string;
  nickname?: string;
  email?: string;
  ldap?: string;
  [k: string]: unknown;
}

// GET /api/me — 经服务端代理获取当前登录用户（LDAP 账号体系）
// 浏览器端 cookie 属于预览域，无法直连公司域，必须由服务端转发
export async function GET(request: Request) {
  if (process.env.NETLIFY === 'true' || process.env.LOCAL_AUTH_BYPASS !== '0') {
    return NextResponse.json({ success: true, user: { ldap: 'wanlongbj', name: '万龙', email: 'wanlongbj@example.com' } });
  }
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
      // 公司门户以 data.name 为 LDAP 账号（userInfo.name 即 currentLdap）；其余字段兜底
      const account =
        body.ldap ?? body.name ?? body.username ?? (typeof body.uid === 'string' || typeof body.uid === 'number' ? String(body.uid) : '');
      const name = body.nickname ?? account;
      if (account) {
        return NextResponse.json({
          success: true,
          user: { ldap: account, name: name ?? account, email: body.email ?? null },
        });
      }
    } catch {
      // 尝试下一个端点
    }
  }
  return NextResponse.json({ success: false, error: '未登录或登录态失效' }, { status: 401 });
}
