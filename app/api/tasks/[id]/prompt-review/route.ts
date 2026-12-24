import { NextResponse } from 'next/server';
import { sessionLdapFromRequest } from '@/lib/auth';
import { queryOne, TABLES } from '@/lib/db';
import { generatePromptReview, latestPromptReview, PromptModelError } from '@/lib/review-prompt-optimization';
export const runtime = 'nodejs';
export const maxDuration = 240;
async function handle(request: Request, context: {params: Promise<{id:string}>}) {
  const ldap = sessionLdapFromRequest(request);
  if (!ldap) return NextResponse.json({error:'未登录'},{status:401});
  try {
    const member = await queryOne<{role:string}>(`SELECT role FROM ${TABLES.members} WHERE name=$1`,[ldap]);
    if (member?.role!=='admin') return NextResponse.json({error:'仅管理员可访问'},{status:403});
    const taskId = Number((await context.params).id);
    if (!Number.isSafeInteger(taskId)||taskId<1) return NextResponse.json({error:'无效任务'},{status:400});
    if (!await queryOne(`SELECT id FROM ${TABLES.tasks} WHERE id=$1`,[taskId])) return NextResponse.json({error:'任务不存在'},{status:404});
    if (request.method==='POST') {
      const body = await request.json().catch(()=>null);
      if (body?.action!=='generate' || Object.keys(body).some(k=>k!=='action')) return NextResponse.json({error:'仅支持生成建议'},{status:400});
      return NextResponse.json({record:await generatePromptReview(taskId,ldap)});
    }
    const record = await latestPromptReview(taskId);
    return NextResponse.json({record,state:record?'generated':'not_generated'});
  } catch(e) {
    if (e instanceof PromptModelError) return NextResponse.json({code:'MODEL_FAILED',error:'模型调用或输出校验失败，未保存建议，请重试'},{status:502});
    if (e instanceof Error && e.message.includes('安全窗口')) return NextResponse.json({code:'EVIDENCE_WINDOW_EXCEEDED',error:e.message},{status:422});
    const code = e && typeof e==='object' && 'code' in e ? String(e.code) : 'UNKNOWN';
    console.error('[prompt-review] database/read failure', {code:/^[A-Z0-9]{5}$/.test(code)?code:'UNKNOWN',method:request.method});
    return NextResponse.json({code:'DATABASE_ERROR',error:'数据库读取或保存失败，请联系管理员检查目标库兼容性'},{status:503});
  }
}
export const GET=handle;
export const POST=handle;
