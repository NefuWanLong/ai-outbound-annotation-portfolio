import { NextResponse } from 'next/server';
import { isLocalMockMode } from '@/lib/mock-data';
import { query, execute, TABLES } from '@/lib/db';
import type { Member } from '@/lib/types';

export const runtime = 'nodejs';

// 成员列表（首次调用自动 seed 默认管理员；成员身份由 LDAP 登录自动创建）
export async function GET() {
  if (isLocalMockMode()) {
    return NextResponse.json({ success: true, members: [{ id: 1, name: 'wanlongbj', role: 'admin' }] });
  }
  try {
    let members = await query<Member>(
      `SELECT id, name, role FROM ${TABLES.members} ORDER BY id ASC`
    );
    if (members.length === 0) {
      await execute(
        `INSERT INTO ${TABLES.members} (name, role) VALUES ($1,'admin')
         ON CONFLICT (name) DO NOTHING`,
        ['管理员']
      );
      members = await query<Member>(
        `SELECT id, name, role FROM ${TABLES.members} ORDER BY id ASC`
      );
    }
    return NextResponse.json({ success: true, members });
  } catch (err) {
    console.error('[members GET]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '查询失败' },
      { status: 500 }
    );
  }
}

// 新增成员（仅管理员角色；name 传 LDAP 账号）
export async function POST(request: Request) {
  if (isLocalMockMode()) {
    const body = (await request.json().catch(() => ({}))) as { name?: string };
    return NextResponse.json({ success: true, member: { id: 1, name: body.name?.trim() || 'wanlongbj', role: 'admin' } });
  }
  try {
    const body = (await request.json()) as { name?: string };
    const name = (body.name ?? '').trim();
    if (!name) {
      return NextResponse.json({ success: false, error: '姓名不能为空' }, { status: 400 });
    }
    const inserted = await query<{ id: number; name: string; role: string }>(
      `INSERT INTO ${TABLES.members} (name, role) VALUES ($1,'admin')
       ON CONFLICT (name) DO UPDATE SET role = 'admin'
       RETURNING id, name, role`,
      [name]
    );
    return NextResponse.json({ success: true, member: inserted[0] });
  } catch (err) {
    console.error('[members POST]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '创建失败' },
      { status: 500 }
    );
  }
}
