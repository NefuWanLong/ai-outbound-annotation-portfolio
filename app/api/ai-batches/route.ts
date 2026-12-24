import { NextResponse } from 'next/server';
import { batchAdmin, BatchError, createAiBatch, listAiBatches, parseBatchInput, cancelAiBatch, UUID } from '@/lib/ai-batches';
export const runtime = 'nodejs';
function failure(e: unknown) {
  if(e instanceof SyntaxError) e=new BatchError('请求JSON无效');
  console.error('[ai-batches]', e);
  return NextResponse.json({success:false,error:e instanceof BatchError ? e.message : '批次操作失败'}, {status:e instanceof BatchError ? e.status : 500});
}
export async function GET(request: Request) {
  try {
    await batchAdmin(request);
    if ([...new URL(request.url).searchParams.keys()].some(k=>k!=='batchId')) throw new BatchError('不支持的参数');
    const id = new URL(request.url).searchParams.get('batchId');
    if (id !== null && !UUID.test(id)) throw new BatchError('batchId无效');
    const batches = await listAiBatches();
    if (id) {
      const { query } = await import('@/lib/db');
      const cases = await query(`SELECT c.* FROM vbe44tzkgsjg_ai_batch_cases c WHERE batch_id=$1 ORDER BY task_item_id`,[id]);
      if (!cases.length) throw new BatchError('批次不存在',404);
      return NextResponse.json({success:true,batches,cases});
    }
    return NextResponse.json({success:true,batches});
  } catch(e) { return failure(e); }
}
export async function POST(request: Request) {
  try {
    const actor = await batchAdmin(request);
    const input = parseBatchInput(await request.json());
    return NextResponse.json({success:true,batch:await createAiBatch(actor,input)});
  } catch(e) {return failure(e);}
}
export async function PATCH(request: Request) {
  try {
    const actor = await batchAdmin(request);
    const body = await request.json();
    if (typeof body?.batchId !== 'string' || !UUID.test(body.batchId) || body.action !== 'cancel') throw new BatchError('取消参数无效');
    await cancelAiBatch(body.batchId,actor);
    return NextResponse.json({success:true});
  } catch(e) {return failure(e);}
}
