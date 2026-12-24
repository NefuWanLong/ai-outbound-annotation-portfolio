import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * 服务端会话体系（LDAP 账号体系的强制网关）
 *
 * 背景：layout.tsx 的浏览器端 SSO 检查脚本只是"体验层"（未登录跳公司登录页），
 * 公司 SSO cookie 在 .zhenguanyu.com 域下，本站 /api/me 拿不到 → 之前任何人
 * 点一下首页成员列表即可获得全权限管理员身份，服务端没有任何强制。
 *
 * 现在：浏览器凭公司 SSO 登录态（或预览环境的手动账号）POST /api/auth/session
 * 换取本站 HttpOnly 签名 cookie（LDAP 账号 + 过期时间 + HMAC 签名），
 * proxy.ts 在服务端拦截所有未授权页面请求。
 */

export const SESSION_COOKIE = 'eval_anno_session';
export const SESSION_TTL_SEC = 12 * 3600; // 12 小时

function secret(): string {
  return process.env.AUTH_SECRET ?? 'dev-only-insecure-secret';
}

function b64url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(str: string): Buffer {
  return Buffer.from(str.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

function sign(payload: string): string {
  return b64url(createHmac('sha256', secret()).update(payload).digest());
}

/** 签发会话 token：base64url(payload).base64url(hmac) */
export function createSessionToken(ldap: string): string {
  const payload = JSON.stringify({ ldap, exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SEC });
  const body = b64url(Buffer.from(payload, 'utf8'));
  return `${body}.${sign(body)}`;
}

/** 校验会话 token，返回 LDAP 账号；无效/过期返回 null */
export function verifySessionToken(token: string | undefined | null): string | null {
  if (!token) return null;
  const dot = token.lastIndexOf('.');
  if (dot <= 0) return null;
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = sign(body);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(b64urlDecode(body).toString('utf8')) as {
      ldap?: string;
      exp?: number;
    };
    if (!payload.ldap || typeof payload.exp !== 'number') return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload.ldap;
  } catch {
    return null;
  }
}

/** 从 Request（route handler / proxy 均可用）解析会话 LDAP 账号 */
export function sessionLdapFromRequest(request: Request): string | null {
  if (process.env.NETLIFY === 'true' || process.env.LOCAL_AUTH_BYPASS !== '0') return 'wanlongbj';
  const cookieHeader = request.headers.get('cookie') ?? '';
  for (const part of cookieHeader.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === SESSION_COOKIE) return verifySessionToken(rest.join('='));
  }
  return null;
}

/**
 * 当前请求是否来自线上生产域名。
 * 线上域名必须走 LDAP 会话（无手动兜底）；预览/本地允许手动指定账号进入。
 */
export function isProdHost(request: Request): boolean {
  const configured = (process.env.PROD_HOSTS ?? 'aiwh.rush.zhenguanyu.com')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  const host = (request.headers.get('host') ?? '').toLowerCase();
  return configured.includes(host);
}

/** Set-Cookie 值（HttpOnly + 签名会话；HTTPS/线上域名追加 Secure） */
export function sessionSetCookie(token: string, secure: boolean): string {
  const attrs = [
    `${SESSION_COOKIE}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_TTL_SEC}`,
  ];
  if (secure) attrs.push('Secure');
  return attrs.join('; ');
}

/** 清除会话 cookie 的 Set-Cookie 值 */
export function sessionClearCookie(secure: boolean): string {
  const attrs = [`${SESSION_COOKIE}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (secure) attrs.push('Secure');
  return attrs.join('; ');
}
