import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// 作品集部署为完全离线演示：不依赖 Rush/LDAP/数据库会话。
// 线上 Rush 源码仓库不受此文件影响。
export function proxy(_request: NextRequest) {
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
