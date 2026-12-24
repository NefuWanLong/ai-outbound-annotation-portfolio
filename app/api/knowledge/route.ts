import { NextResponse } from 'next/server';
import { query, queryOne, execute, TABLES } from '@/lib/db';
import { sessionLdapFromRequest } from '@/lib/auth';
import { isLocalMockMode, mockKnowledge } from '@/lib/mock-data';

export const runtime = 'nodejs';

export interface KnowledgeEntry {
  id: number;
  history: { role: 'ai' | 'user'; content: string }[];
  question: string;
  answer: string;
  caseType: 'positive' | 'negative';
  ruleNames: string[];
  errorReason: string;
  correctReason: string;
  correctAnswer: string;
  tags: string[];
  enabled: boolean;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

const SELECT_COLS = `id, question, answer, tags, enabled, history, ai_owned AS "aiOwned", human_protected AS "humanProtected", revision,
  case_type AS "caseType", rule_names AS "ruleNames",
  CASE WHEN case_type = 'negative' THEN error_reason ELSE '' END AS "errorReason",
  CASE WHEN case_type = 'positive' THEN error_reason ELSE '' END AS "correctReason", correct_answer AS "correctAnswer",
  created_by AS "createdBy", updated_by AS "updatedBy",
  created_at AS "createdAt", updated_at AS "updatedAt"`;

function normalizeTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(
    raw
      .filter((t): t is string => typeof t === 'string')
      .map((t) => t.trim().slice(0, 30))
      .filter(Boolean)
  )].slice(0, 10);
}

// GET: 知识条目列表（所有登录成员可查阅）
export async function GET(request: Request) {
  try {
    const ldap = sessionLdapFromRequest(request);
    if (!ldap) {
      return NextResponse.json({ success: false, error: '未登录' }, { status: 401 });
    }
    if(isLocalMockMode()) return NextResponse.json({success:true,entries:mockKnowledge});
    const rows = await query<KnowledgeEntry>(
      `SELECT ${SELECT_COLS} FROM ${TABLES.knowledgeEntries} ORDER BY id DESC`
    );
    const sources=await query(`SELECT entry_id,extraction_id,label_id,task_id,snapshot,created_at FROM vbe44tzkgsjg_knowledge_sources ORDER BY created_at`);
    const revisions=await query(`SELECT id,entry_id,snapshot,actor,created_at FROM vbe44tzkgsjg_knowledge_revisions ORDER BY id DESC`);
    return NextResponse.json({ success: true, entries: rows.map(row=>({...row,sources:sources.filter(s=>Number(s.entry_id)===Number(row.id)),caseCount:new Set(sources.filter(s=>Number(s.entry_id)===Number(row.id)).map(s=>s.label_id)).size,revisions:revisions.filter(r=>Number(r.entry_id)===Number(row.id))})) });
  } catch (err) {
    console.error('[knowledge GET]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '查询失败' },
      { status: 500 }
    );
  }
}

// POST: 新增 / 更新 / 切换启用 / 删除知识条目
export async function POST(request: Request) {
  try {
    const ldap = sessionLdapFromRequest(request);
    if (!ldap) {
      return NextResponse.json({ success: false, error: '未登录' }, { status: 401 });
    }
    if(isLocalMockMode()) return NextResponse.json({success:true,entry:mockKnowledge[0]});
    const member = await queryOne<{role:string}>(`SELECT role FROM ${TABLES.members} WHERE name=$1`,[ldap]);
    if(member?.role !== 'admin') return NextResponse.json({success:false,error:'仅管理员可修改知识'},{status:403});
    const body = (await request.json()) as {
      action?: 'create' | 'update' | 'set-enabled' | 'delete' | 'restore';
      revisionId?: number;
      id?: number;
      question?: string;
      answer?: string;
      tags?: unknown;
      history?: unknown;
      caseType?: unknown;
      ruleNames?: unknown;
      errorReason?: unknown;
      correctReason?: unknown;
      correctAnswer?: unknown;
      enabled?: boolean;
    };

    const id = Number(body.id);
    if (body.action !== 'create' && (!Number.isSafeInteger(id) || id <= 0)) {
      return NextResponse.json({ success: false, error: '无效的知识条目 ID' }, { status: 400 });
    }

    if (body.action === 'create' || body.action === 'update') {
      const invalid = (error: string) => NextResponse.json({ success: false, error }, { status: 400 });
      const { caseType = 'positive' } = body;
      if (caseType !== 'positive' && caseType !== 'negative') return invalid('案例类型无效');
      const question = typeof body.question === 'string' ? body.question.trim().slice(0, 2000) : '';
      const answer = typeof body.answer === 'string' ? body.answer.trim().slice(0, 8000) : '';
      if (!question || !answer) {
        return NextResponse.json(
          { success: false, error: '问题和答案不能为空' },
          { status: 400 }
        );
      }
      const tags = normalizeTags(body.tags);
      const history: KnowledgeEntry['history'] = [];
      if (body.history !== undefined) {
        if (!Array.isArray(body.history)) return invalid('历史对话必须为数组');
        for (const turn of body.history) {
          if (turn?.role !== 'ai' && turn?.role !== 'user') return invalid('历史对话角色无效');
          const content = typeof turn.content === 'string' ? turn.content.trim() : '';
          if (!content || content.length > 8000) return invalid('每条历史对话需填写 1 至 8000 字');
          history.push({ role: turn.role, content });
        }
      }
      let ruleNames: string[] = [];
      let errorReason = '', correctAnswer = '';
      if (caseType === 'negative') {
        errorReason = typeof body.errorReason === 'string' ? body.errorReason.trim() : '';
        correctAnswer = typeof body.correctAnswer === 'string' ? body.correctAnswer.trim() : '';
        if (!errorReason) return invalid('请填写错误原因');
        if (errorReason.length > 8000 || correctAnswer.length > 8000) return invalid('错误原因和建议处理方式各限 8000 字');
      } else {
        // 两种判定原因互斥，共用历史原因列，接口按类型拆分。
        errorReason = typeof body.correctReason === 'string' ? body.correctReason.trim() : '';
        if (errorReason.length > 8000) return invalid('不应判错的原因限 8000 字');
      }
      if (caseType === 'negative' || (body.ruleNames != null &&
          (!Array.isArray(body.ruleNames) || body.ruleNames.length > 0))) {
        if (!Array.isArray(body.ruleNames) || !body.ruleNames.length ||
            body.ruleNames.some(name => typeof name !== 'string' || !name.trim())) {
          return invalid('请至少选择一条标注规则');
        }
        ruleNames = [...new Set(body.ruleNames.map((name: string) => name.trim()))];
        const rules = await query<{ name: string }>(
          `SELECT name FROM ${TABLES.customTags} WHERE name = ANY($1::text[])`, [ruleNames]
        );
        if (rules.length !== ruleNames.length) return invalid('标注规则已变化，请重新选择');
      }
      const values = [question, answer, tags, ldap, caseType, ruleNames, errorReason, correctAnswer];
      const row = body.action === 'create'
        ? await queryOne<KnowledgeEntry>(
            `INSERT INTO ${TABLES.knowledgeEntries}
             (question, answer, tags, created_by, updated_by, case_type, rule_names, error_reason, correct_answer, history)
             VALUES ($1, $2, $3, $4, $4, $5, $6, $7, $8, $9::jsonb) RETURNING ${SELECT_COLS}`,
            [...values, JSON.stringify(history)]
          )
        : await queryOne<KnowledgeEntry>(
            `UPDATE ${TABLES.knowledgeEntries}
             SET question = $1, answer = $2, tags = $3, updated_by = $4, updated_at = now(),
                 case_type = $5, rule_names = $6, error_reason = $7, correct_answer = $8,
                 history = COALESCE($11::jsonb, history)
             WHERE id = $9 AND ($10::boolean OR case_type = 'positive') RETURNING ${SELECT_COLS}`,
            [...values, id, body.caseType !== undefined, body.history === undefined ? null : JSON.stringify(history)]
          );
      if (!row) {
        return NextResponse.json({ success: false, error: '知识条目不存在' }, { status: 404 });
      }
      return NextResponse.json({ success: true, entry: row });
    }

    if(body.action==='restore') {
      if(!Number.isSafeInteger(body.revisionId)||Number(body.revisionId)<1)return NextResponse.json({error:'无效历史版本'},{status:400});
      const row=await queryOne(`UPDATE ${TABLES.knowledgeEntries} e SET question=r.snapshot->>'question',answer=r.snapshot->>'answer',error_reason=r.snapshot->>'error_reason',correct_answer=r.snapshot->>'correct_answer',case_type=r.snapshot->>'case_type',rule_names=ARRAY(SELECT jsonb_array_elements_text(r.snapshot->'rule_names')),tags=ARRAY(SELECT jsonb_array_elements_text(r.snapshot->'tags')),history=r.snapshot->'history',enabled=(r.snapshot->>'enabled')::boolean,updated_at=now(),updated_by=$3,human_protected=true FROM vbe44tzkgsjg_knowledge_revisions r WHERE e.id=$1 AND r.entry_id=e.id AND r.id=$2 RETURNING e.id`,[id,body.revisionId,ldap]);
      return NextResponse.json({success:!!row},{status:row?200:404});
    }
    if (body.action === 'set-enabled') {
      if (typeof body.enabled !== 'boolean') {
        return NextResponse.json({ success: false, error: 'enabled 必须为布尔值' }, { status: 400 });
      }
      const row = await queryOne<KnowledgeEntry>(
        `UPDATE ${TABLES.knowledgeEntries}
         SET enabled = $2, updated_by = $3, updated_at = now()
         WHERE id = $1
         RETURNING ${SELECT_COLS}`,
        [id, body.enabled, ldap]
      );
      if (!row) {
        return NextResponse.json({ success: false, error: '知识条目不存在' }, { status: 404 });
      }
      return NextResponse.json({ success: true, entry: row });
    }

    if (body.action === 'delete') {
      // 仅删除知识条目本身；不触碰标注/评测集等任何业务数据
      const deleted = await execute(
        `UPDATE ${TABLES.knowledgeEntries} SET enabled=false, updated_at=now() WHERE id = $1`,
        [id]
      );
      if (!deleted || deleted.rowCount === 0) {
        return NextResponse.json({ success: false, error: '知识条目不存在' }, { status: 404 });
      }
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ success: false, error: '未知操作' }, { status: 400 });
  } catch (err) {
    console.error('[knowledge POST]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '操作失败' },
      { status: 500 }
    );
  }
}
