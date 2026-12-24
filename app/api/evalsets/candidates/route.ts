import { NextResponse } from 'next/server';
import { queryCandidateSamples } from '@/lib/evalset';

export const runtime = 'nodejs';

// GET /api/evalsets/candidates — 可加入评测集的候选样本（验收通过口径）
// 可选筛选：taskId / severity / problemType / q（关键词）/ excludeEvalsetId
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const num = (s: string | null): number | undefined => {
      if (!s) return undefined;
      const n = Number.parseInt(s, 10);
      return Number.isNaN(n) ? undefined : n;
    };
    const samples = await queryCandidateSamples({
      taskId: num(searchParams.get('taskId')),
      severity: searchParams.get('severity') ?? undefined,
      problemType: searchParams.get('problemType') ?? undefined,
      q: searchParams.get('q') ?? undefined,
      excludeEvalsetId: num(searchParams.get('excludeEvalsetId')),
    });
    return NextResponse.json({ success: true, samples });
  } catch (err) {
    console.error('[evalsets/candidates GET]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '查询失败' },
      { status: 500 }
    );
  }
}
