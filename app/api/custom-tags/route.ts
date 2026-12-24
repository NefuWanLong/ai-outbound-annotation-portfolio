import { NextResponse } from 'next/server';
import { sessionLdapFromRequest } from '@/lib/auth';
import { isLocalMockMode, mockRules } from '@/lib/mock-data';
import type pg from 'pg';
function transactionQueries(client:pg.PoolClient) {
 const query=async<T extends pg.QueryResultRow=pg.QueryResultRow>(sql:string,params:unknown[]=[]) => (await client.query<T>(sql,params)).rows;
 return {query,queryOne:async<T extends pg.QueryResultRow=pg.QueryResultRow>(sql:string,params:unknown[]=[]) => (await query<T>(sql,params))[0]??null,execute:(sql:string,params:unknown[]=[])=>client.query(sql,params)};
}
async function ruleWrite(request:Request,run:(request:Request,client:pg.PoolClient)=>Promise<NextResponse>) {
 const denied=await requireAdmin(request);if(denied)return denied;
 const client=await getClient();
 try {
  await client.query('BEGIN');
  await client.query("SELECT set_config('app.prompt_actor',$1,true)",[sessionLdapFromRequest(request)]);
  const response=await run(request,client);
  await client.query(response.status<400?'COMMIT':'ROLLBACK');
  return response;
 } catch {await client.query('ROLLBACK');return NextResponse.json({success:false,error:'规则保存失败'},{status:500});}
 finally {client.release();}
}
export async function POST(request:Request){
  if (isLocalMockMode()) {
    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    if (body.restoreDefaults) return NextResponse.json({ success: true, tags: mockRules, canEdit: true });
    const name = String(body.name ?? '').trim();
    if (!name) return NextResponse.json({ success: false, error: '规则名称不能为空' }, { status: 400 });
    const existing = mockRules.find((r) => r.name === name);
    if (existing) {
      if (typeof body.newName === 'string' && body.newName.trim() && body.newName.trim() !== name) existing.name = body.newName.trim();
      if (typeof body.description === 'string') existing.description = body.description.trim();
      if (typeof body.category === 'string') existing.category = body.category.trim();
      if (typeof body.subCategory === 'string') existing.subCategory = body.subCategory.trim();
      if (typeof body.prompt === 'string') existing.prompt = body.prompt;
      if (typeof body.aiEnabled === 'boolean') existing.aiEnabled = body.aiEnabled;
      existing.version += 1;
    } else {
      mockRules.push({ id: Math.max(0, ...mockRules.map((r) => r.id)) + 1, name, description: String(body.description ?? ''), prompt: String(body.prompt ?? `判定要点：只依据对话事实判断“${name}”。`), aiEnabled: body.aiEnabled !== false, category: String(body.category ?? ''), subCategory: String(body.subCategory ?? ''), version: 1 });
    }
    return NextResponse.json({ success: true, tags: mockRules, canEdit: true });
  }
  return ruleWrite(request,postRule);
}
export async function DELETE(request:Request){
  if (isLocalMockMode()) {
    const name = new URL(request.url).searchParams.get('name');
    const index = mockRules.findIndex((r) => r.name === name);
    if (index >= 0) mockRules.splice(index, 1);
    return NextResponse.json({ success: true, tags: mockRules, canEdit: true });
  }
  return ruleWrite(request,deleteRule);
}
async function requireAdmin(request:Request) {
 const actor=sessionLdapFromRequest(request);
 if(!actor)return NextResponse.json({success:false,error:'请登录'},{status:401});
 const member=await queryOne<{role:string}>(`SELECT role FROM ${TABLES.members} WHERE name=$1`,[actor]);
 if(member?.role!=='admin')return NextResponse.json({success:false,error:'仅管理员可修改规则'},{status:403});
 return null;
}
import { query, queryOne, execute, getClient, TABLES } from '@/lib/db';
import { DEFAULT_PROBLEM_TYPES, DEFAULT_RULE_HIERARCHY } from '@/lib/types';

export const runtime = 'nodejs';

export interface TagRow {
  id: number;
  name: string;
  description: string;
  prompt: string;
  aiEnabled: boolean;
  category: string;    // 归类（一级分类，空串 = 未归类/兜底）
  subCategory: string; // 二级分类（空串 = 无二级分类）
}

const SELECT_COLS = `id, name, description, prompt, ai_enabled AS "aiEnabled",
  category, sub_category AS "subCategory",
  COALESCE((SELECT max(v.version) FROM vbe44tzkgsjg_rule_versions v WHERE v.rule_id=vbe44tzkgsjg_custom_tags.id),0) AS version`;

// GET: 规则（问题类型）列表，含层级、描述与 AI Prompt
export async function GET(request:Request) {
  if(!sessionLdapFromRequest(request))return NextResponse.json({success:false,error:'请登录'},{status:401});
  if (isLocalMockMode()) {
    const ruleId = new URL(request.url).searchParams.get('history');
    if (ruleId) return NextResponse.json({ history: [] });
    return NextResponse.json({ success: true, tags: mockRules, canEdit: true });
  }
  try {
    const ruleId=new URL(request.url).searchParams.get('history');
    if(ruleId){if(!/^\d+$/.test(ruleId))return NextResponse.json({error:'无效规则ID'},{status:400});return NextResponse.json({history:await query('SELECT version,snapshot,action,created_by,created_at FROM vbe44tzkgsjg_rule_versions WHERE rule_id=$1 ORDER BY version DESC',[ruleId])});}
    const rows = await query<TagRow>(
      `SELECT ${SELECT_COLS} FROM ${TABLES.customTags} ORDER BY id ASC`
    );
    const member=await queryOne<{role:string}>(`SELECT role FROM ${TABLES.members} WHERE name=$1`,[sessionLdapFromRequest(request)]);
    return NextResponse.json({ success: true, tags: rows,canEdit:member?.role==='admin' });
  } catch (err) {
    console.error('[custom-tags GET]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '查询失败' },
      { status: 500 }
    );
  }
}

// POST: 新增规则 / 更新描述 / 更新层级 / 恢复默认规则集
async function postRule(request: Request, client:pg.PoolClient) {
  const {query,queryOne,execute}=transactionQueries(client);
  try {
    const body = (await request.json()) as {
      name?: string;
      newName?: string;
      description?: string;
      category?: string;
      subCategory?: string;
      restoreDefaults?: boolean;
      prompt?: string;
      aiEnabled?: boolean;
      version?: number;
      rollbackVersion?: number;
    };

    // 恢复默认：把预置规则补回（已存在的跳过；已存在但缺层级时补回默认层级）
    if (body.restoreDefaults) {
      for (const name of DEFAULT_PROBLEM_TYPES) {
        const meta = DEFAULT_RULE_HIERARCHY[name] ?? { category: '', subCategory: '' };
        await execute(
          `INSERT INTO ${TABLES.customTags} (name, category, sub_category)
           VALUES ($1, $2, $3)
           ON CONFLICT (name) DO UPDATE SET
             category     = CASE WHEN ${TABLES.customTags}.category = '' THEN EXCLUDED.category ELSE ${TABLES.customTags}.category END,
             sub_category = CASE WHEN ${TABLES.customTags}.sub_category = '' THEN EXCLUDED.sub_category ELSE ${TABLES.customTags}.sub_category END`,
          [name, meta.category, meta.subCategory]
        );
      }
      const rows = await query<TagRow>(
        `SELECT ${SELECT_COLS} FROM ${TABLES.customTags} ORDER BY id ASC`
      );
      return NextResponse.json({ success: true, tags: rows });
    }

    const name = (body.name ?? '').trim();
    if (!name) {
      return NextResponse.json({ success: false, error: '规则名称不能为空' }, { status: 400 });
    }

    const locked=await client.query(`SELECT id FROM ${TABLES.customTags} WHERE name=$1 FOR UPDATE`,[name]);
    if(locked.rows.length){
      const versions=await client.query('SELECT COALESCE(max(version),0) AS version FROM vbe44tzkgsjg_rule_versions WHERE rule_id=$1',[locked.rows[0].id]);
      if(body.version!==Number(versions.rows[0].version))return NextResponse.json({success:false,error:'规则已更新或缺少版本，请重新加载'},{status:409});
    }
    if(body.rollbackVersion!==undefined){
      if(!locked.rows.length||!Number.isSafeInteger(body.rollbackVersion))return NextResponse.json({success:false,error:'历史版本无效'},{status:400});
      const previous=await client.query('SELECT snapshot FROM vbe44tzkgsjg_rule_versions WHERE rule_id=$1 AND version=$2',[locked.rows[0].id,body.rollbackVersion]);
      if(!previous.rows.length)return NextResponse.json({success:false,error:'历史版本不存在'},{status:404});
      body.prompt=previous.rows[0].snapshot.prompt;
    }
    if(body.prompt!==undefined&&(typeof body.prompt!=='string'||body.prompt.length>60000))return NextResponse.json({success:false,error:'规则Prompt过长或格式错误'},{status:400});

    // ===== 规则改名（newName 与 name 不同时触发）=====
    // 规则名被 labels.problem_types(JSONB) / ai_labels.problem_types(TEXT[]) /
    // prompt_optimizations.rule_name 以字符串弱引用，改名需在同一事务内全量级联，避免历史数据脱钩。
    const newNameRaw = (body.newName ?? '').trim();
    if (newNameRaw && newNameRaw !== name) {
      const exists = await queryOne<{ id: number }>(
        `SELECT id FROM ${TABLES.customTags} WHERE name = $1`,
        [name]
      );
      if (!exists) {
        return NextResponse.json({ success: false, error: `规则「${name}」不存在` }, { status: 404 });
      }
      const conflict = await queryOne<{ id: number }>(
        `SELECT id FROM ${TABLES.customTags} WHERE name = $1`,
        [newNameRaw]
      );
      if (conflict) {
        return NextResponse.json(
          { success: false, error: `规则「${newNameRaw}」已存在，改名失败` },
          { status: 409 }
        );
      }
      {
        // 1) 规则本身（同事务内一并更新描述/层级，与普通保存语义一致）
        const description = (body.description ?? '').trim();
        const category = body.category !== undefined ? body.category.trim() : null;
        const subCategory = body.subCategory !== undefined ? body.subCategory.trim() : null;
        await client.query(
          `UPDATE ${TABLES.customTags}
           SET name = $1,
               description = $3,
               category = COALESCE($4, ${TABLES.customTags}.category),
               sub_category = COALESCE($5, ${TABLES.customTags}.sub_category)
           WHERE name = $2`,
          [newNameRaw, name, description, category, subCategory]
        );
        // 2) 人工标注 labels.problem_types（JSONB 字符串数组；#>> '{}' 取不带引号的标量文本）
        await client.query(
          `UPDATE ${TABLES.labels}
           SET problem_types = (
                 SELECT COALESCE(jsonb_agg(CASE WHEN t #>> '{}' = $1 THEN to_jsonb($2::text) ELSE t END), '[]'::jsonb)
                 FROM jsonb_array_elements(problem_types) AS t
               ),
               updated_at = now()
           WHERE problem_types::text ILIKE $3`,
          [name, newNameRaw, `%"${name.replace(/[%_\\]/g, (c) => `\\${c}`)}"%`]
        );
        // 3) AI 标注 ai_labels.problem_types（TEXT[]）
        await client.query(
          `UPDATE ${TABLES.aiLabels}
           SET problem_types = array_replace(problem_types, $1, $2)
           WHERE $1 = ANY(problem_types)`,
          [name, newNameRaw]
        );
        // 4) Prompt 优化提案 rule_name（含 proposed 唯一索引；同任务同规则名不变，无冲突风险）
        await client.query(
          `UPDATE ${TABLES.promptOptimizations} SET rule_name = $1 WHERE rule_name = $2`,
          [newNameRaw, name]
        );
      }
      const rows = await query<TagRow>(
        `SELECT ${SELECT_COLS} FROM ${TABLES.customTags} ORDER BY id ASC`
      );
      return NextResponse.json({
        success: true,
        tags: rows,
        renamed: true,
        message: `已改名并同步历史标注 / AI 标注 / Prompt 提案中的引用`,
      });
    }

    const description = (body.description ?? '').trim();
    // 层级：显式传入才更新（传空串 = 清除层级）；不传则保留原值
    const category = body.category !== undefined ? body.category.trim() : null;
    const subCategory = body.subCategory !== undefined ? body.subCategory.trim() : null;

    // 有 aiEnabled/prompt 字段 → 更新 AI 配置；否则更新名称/描述/层级
    if (body.aiEnabled !== undefined || body.prompt !== undefined) {
      await execute(
        `UPDATE ${TABLES.customTags}
         SET prompt = COALESCE($2, prompt),
             ai_enabled = COALESCE($3, ai_enabled)
         WHERE name = $1`,
        [name, body.prompt !== undefined ? body.prompt : null, body.aiEnabled !== undefined ? body.aiEnabled : null]
      );
    } else {
      // 有 id → 更新；无 id → 新增（同名幂等）
      await execute(
        `INSERT INTO ${TABLES.customTags} (name, description, category, sub_category)
         VALUES ($1, $2, COALESCE($3, ''), COALESCE($4, ''))
         ON CONFLICT (name) DO UPDATE SET
           description = EXCLUDED.description,
           category = COALESCE($3, ${TABLES.customTags}.category),
           sub_category = COALESCE($4, ${TABLES.customTags}.sub_category)`,
        [name, description, category, subCategory]
      );
    }
    const rows = await query<TagRow>(
      `SELECT ${SELECT_COLS} FROM ${TABLES.customTags} ORDER BY id ASC`
    );
    return NextResponse.json({ success: true, tags: rows });
  } catch (err) {
    console.error('[custom-tags POST]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '保存失败' },
      { status: 500 }
    );
  }
}

// DELETE: 删除规则（?name=xxx）
async function deleteRule(request: Request, client:pg.PoolClient) {
  const {query,execute}=transactionQueries(client);
  try {
    const { searchParams } = new URL(request.url);
    const name = (searchParams.get('name') ?? '').trim();
    if (!name) {
      return NextResponse.json({ success: false, error: '缺少规则名称' }, { status: 400 });
    }
    const locked=await client.query(`SELECT id FROM ${TABLES.customTags} WHERE name=$1 FOR UPDATE`,[name]);
    if(locked.rows.length){
      const versions=await client.query('SELECT COALESCE(max(version),0) AS version FROM vbe44tzkgsjg_rule_versions WHERE rule_id=$1',[locked.rows[0].id]);
      const expected=searchParams.get('version');
      if(expected===null||Number(expected)!==Number(versions.rows[0].version))return NextResponse.json({success:false,error:'规则已更新，请重新加载'},{status:409});
    }
    await execute(`DELETE FROM ${TABLES.customTags} WHERE name = $1`, [name]);
    const rows = await query<TagRow>(
      `SELECT ${SELECT_COLS} FROM ${TABLES.customTags} ORDER BY id ASC`
    );
    return NextResponse.json({ success: true, tags: rows });
  } catch (err) {
    console.error('[custom-tags DELETE]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '删除失败' },
      { status: 500 }
    );
  }
}
