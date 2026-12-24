import { NextResponse } from 'next/server';
import { sessionLdapFromRequest } from '@/lib/auth';
import { queryOne, TABLES } from '@/lib/db';
import { advance, latest, start } from '@/lib/knowledge-extraction';
import { maintain } from '@/lib/knowledge-maintenance';
export const runtime = 'nodejs';
export const maxDuration = 240;
async function handle(request: Request, context: { params: Promise<{ id: string }> }) {
  const ldap = sessionLdapFromRequest(request);
  if (!ldap) return NextResponse.json({error:'未登录'},{status:401});
  try {
    const member = await queryOne<{role:string}>(`SELECT role FROM ${TABLES.members} WHERE name=$1`,[ldap]);
    if (member?.role !== 'admin') return NextResponse.json({error:'仅管理员可访问'},{status:403});
    const taskId = Number((await context.params).id);
    if (!Number.isSafeInteger(taskId) || taskId<1) return NextResponse.json({error:'无效任务'},{status:400});
    if (!await queryOne(`SELECT id FROM ${TABLES.tasks} WHERE id=$1`,[taskId])) return NextResponse.json({error:'任务不存在'},{status:404});
    if (request.method==='GET') return NextResponse.json({record:await latest(taskId)});
    async function ingest(id:string){try{const results=await maintain(taskId,id);return NextResponse.json({record:await latest(taskId),results});}catch{return NextResponse.json({stage:'ingestion',error:'提炼已完成，入库失败；重试仅执行入库',record:await latest(taskId)},{status:502});}}
    const body = await request.json();
    if (body.action==='ingest' && typeof body.id==='string' && /^[0-9a-f-]{36}$/.test(body.id)) return ingest(body.id);
    if (body.action==='start') {
      const record=await start(taskId,ldap);
      return record.status==='completed'?ingest(record.id):NextResponse.json({record,results:null});
    }
    if (!['advance','retry'].includes(body.action) || typeof body.id!=='string' || !/^[0-9a-f-]{36}$/.test(body.id)) return NextResponse.json({error:'无效操作'},{status:400});
    const record = await advance(taskId,body.id,body.action==='retry');
    return record?.status==='completed'?ingest(record.id):NextResponse.json({record,results:null}, {status:record ? 200 : 404});
  } catch(e) {
    const safe = e instanceof Error && /安全窗口|暂无有效人工标注或有据拒绝QA/.test(e.message) ? e.message : '提炼服务暂不可用，请重试';
    return NextResponse.json({error:safe},{status:500});
  }
}
export const GET = handle;
export const POST = handle;
