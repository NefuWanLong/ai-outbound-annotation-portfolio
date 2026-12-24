import { NextResponse } from 'next/server';
import { queryAiStats } from '@/lib/ai-stats';
import { batchAdmin, BatchError } from '@/lib/ai-batches';
import { isLocalMockMode, mockAiStats } from '@/lib/mock-data';

export const runtime = 'nodejs';

// GET /api/ai-stats：AI 预标注统计（全局总量口径，不区分批次）
// 核心指标：采纳 / 未采纳 / 修改（采纳后人工调整）/ 漏标，及按规则、按模型细分
export async function GET(request: Request) {
  if (isLocalMockMode()) return NextResponse.json({ success: true, ...mockAiStats });
  try {
    await batchAdmin(request);
    const stats = await queryAiStats();
    return NextResponse.json({ success: true, ...stats });
  } catch (err) {
    console.error('[ai-stats GET]', err);
    return NextResponse.json(
      { success: false, error: err instanceof BatchError ? err.message : '统计查询失败' },
      { status: err instanceof BatchError ? err.status : 500 }
    );
  }
}
