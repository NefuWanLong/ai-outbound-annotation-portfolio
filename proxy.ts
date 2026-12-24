import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { sessionLdapFromRequest, SESSION_COOKIE } from '@/lib/auth';

/**
 * 服务端认证网关（Next 16 的 proxy 文件约定，等价于旧版 middleware）：
 * - 页面：无有效会话 → 一律 307 到 /?next=<原始路径>，由首页完成认证后跳回
 * - API：无有效会话 → 401 JSON（前端统一提示并跳首页）
 * 放行：静态资源、/api/auth/*、首页 /（认证入口本身）、favicon
 */

const PUBLIC_EXACT = new Set(['/', '/favicon.ico']);

function isPublic(pathname: string): boolean {
  if (PUBLIC_EXACT.has(pathname)) return true;
  if (pathname.startsWith('/_next/')) return true;
  if (pathname.startsWith('/api/auth/')) return true;
  return false;
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // 本地作品集演示模式：不访问公司 SSO，也不连接生产数据。
  // 通过 LOCAL_AUTH_BYPASS=1 启用，线上环境不设置该变量。
  if (process.env.LOCAL_AUTH_BYPASS !== '0') return NextResponse.next();

  if (isPublic(pathname)) return NextResponse.next();

  const ldap = sessionLdapFromRequest(request);
  if (ldap) return NextResponse.next();

  // 未认证拦截
  if (pathname.startsWith('/api/')) {
    return NextResponse.json(
      { success: false, error: '未登录，请先通过 LDAP 认证' },
      { status: 401 }
    );
  }
  const loginUrl = new URL('/', request.url);
  loginUrl.searchParams.set('next', pathname + search);
  const res = NextResponse.redirect(loginUrl);
  // 防御：无效/过期会话 cookie 一并清掉，避免死循环
  res.cookies.delete(SESSION_COOKIE);
  return res;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
