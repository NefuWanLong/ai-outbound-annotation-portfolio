import { NextResponse } from 'next/server';
import { sessionLdapFromRequest } from '@/lib/auth';
import { query, queryOne, TABLES } from '@/lib/db';
import { readReviewDiff } from '@/lib/ai-review-diff-query';
import { summarizeDiffByRule, summarizeGlobalByRule, selectDiffScope } from '@/lib/ai-review-diff';
export const runtime = 'nodejs';
export async function GET(request: Request, {params}: {params: Promise<{id:string}>}) {
  const ldap=sessionLdapFromRequest(request);
  if (!ldap) return NextResponse.json({error:'未登录'},{status:401});
  try {
    const member=await queryOne<{role:string}>(`SELECT role FROM ${TABLES.members} WHERE name=$1`,[ldap]);
    if (member?.role!=='admin') return NextResponse.json({error:'仅管理员可访问'},{status:403});
    const {id}=await params; const taskId=Number(id); const url=new URL(request.url);
    const page=Number(url.searchParams.get('page') ?? 1);
    const item=url.searchParams.get('itemId'); const turn=url.searchParams.get('turnIndex');
    const type=url.searchParams.get('problemType') ?? ''; const tag=url.searchParams.get('tag') ?? '';
    const rule=url.searchParams.get('rule') ?? '';
    if (!Number.isSafeInteger(taskId)||taskId<1||!Number.isSafeInteger(page)||page<1||page>1000000||type.length>300||tag.length>100||rule.length>100||
      ((item!==null||turn!==null)&&(!Number.isSafeInteger(Number(item))||Number(item)<1||turn===null||!Number.isSafeInteger(Number(turn))||Number(turn)<0)))
      return NextResponse.json({error:'无效参数'},{status:400});
    const task=await queryOne(`SELECT id,title FROM ${TABLES.tasks} WHERE id=$1`,[taskId]);
    if (!task) return NextResponse.json({error:'任务不存在'},{status:404});
    if (item!==null) {
      const scoped=await queryOne<{session_id:number}>(`SELECT i.session_id FROM ${TABLES.taskItems} i WHERE i.task_id=$1 AND i.id=$2 AND (
        EXISTS(SELECT 1 FROM ${TABLES.labels} l WHERE l.task_item_id=i.id AND l.turn_index=$3) OR
        EXISTS(SELECT 1 FROM ${TABLES.aiLabels} a WHERE a.task_item_id=i.id AND a.turn_index=$3) OR
        EXISTS(SELECT 1 FROM vbe44tzkgsjg_ai_suggestion_snapshots s WHERE s.task_item_id=i.id AND s.turn_index=$3))`,[taskId,Number(item),Number(turn)]);
      if (!scoped) return NextResponse.json({error:'记录不属于任务'},{status:404});
      const turns=await query(`SELECT turn_index AS "turnIndex",role,text FROM ${TABLES.turns} WHERE session_id=$1 AND turn_index<=$2 ORDER BY turn_index`,[scoped.session_id,Number(turn)]);
      return NextResponse.json({turns});
    }
    const result=await readReviewDiff(taskId);
    const filtered=selectDiffScope(result.rows,rule,type,tag);
    const summary=summarizeGlobalByRule(filtered);
    return NextResponse.json({...result, rows:filtered.slice((page-1)*30,page*30),total:result.rows.length,filteredTotal:filtered.length,page,task,
      byRules:summarizeDiffByRule(filtered),globalByRule:summarizeGlobalByRule(result.rows),rule,ruleSummary:summary});
  } catch { return NextResponse.json({error:'差异加载失败，请重试'},{status:500}); }
}
