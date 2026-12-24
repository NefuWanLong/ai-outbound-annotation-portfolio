import { NextResponse } from 'next/server';
import { importPromptsOnly } from '@/lib/prompt-only-import';
import { getClient, TABLES } from '@/lib/db';
import {
  parseCsv,
  csvRowsToCallRecords,
  parseTranscript,
  makeSessionKey,
} from '@/lib/parse';
import type { CsvCallRecord } from '@/lib/parse';

import { MAX_CSV_BYTES, MAX_UPLOAD_BYTES, CSV_SIZE_ERROR, CsvUploadError, readCsvUpload } from '@/lib/csv-upload';

export const runtime = 'nodejs';

async function promptOnlyResponse(text: string) {
  try {
    const result = await importPromptsOnly(text);
    return new Response(JSON.stringify({ type: 'done', mode: 'prompt-only', ...result }) + '\n', {
      headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  } catch {
    return NextResponse.json({ success: false, error: '只补充 user prompt 失败；已提交批次保留，当前批次回滚，请检查必需列及数据库字段后重试' }, { status: 400 });
  }
}

/**
 * 以流式方式导入通话记录（application/x-ndjson）：
 * - 每处理完一行推送一条 progress 事件（前端据此渲染进度条）
 * - 全部成功 COMMIT 后推送 done 事件（含新增/跳过/补充userprompt/轮次/会话池总数）
 * - 任一步失败 ROLLBACK，推送 error 事件，避免出现「提示成功但实际未写入/只写了一半」的对不上
 * - session_key 已存在时执行「存在即补空」：仅当 CSV 带非空 userprompt 且库中该列为空时
 *   UPDATE 补写 user_prompt（计数 updated），绝不覆盖已有值，不触碰 turns / 标注链路
 */
function importRecordsStream(
  records: CsvCallRecord[],
  fileName: string,
  parseErrors: string[]
): Response {
  const encoder = new TextEncoder();
  const total = records.length;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (obj: unknown) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(obj) + '\n'));
        } catch {
          // 客户端已断开时忽略入队错误
        }
      };

      let imported = 0;
      let skipped = 0;
      let skippedExists = 0;
      let skippedNoTurns = 0;
      let updated = 0;
      let turnCount = 0;
      const detail: string[] = [];
      const pushDetail = (msg: string) => {
        // 明细仅用于排查，避免超大文件把响应撑爆
        if (detail.length < 200) detail.push(msg);
      };

      let client: Awaited<ReturnType<typeof getClient>> | null = null;
      try {
        client = await getClient();
        await client.query('BEGIN');
        const column = await client.query<{ present: boolean }>(
          `SELECT EXISTS (SELECT 1 FROM pg_attribute
           WHERE attrelid = to_regclass($1) AND attname = 'user_prompt'
             AND attnum > 0 AND NOT attisdropped) AS present`, [TABLES.sessions]
        );
        if (!column.rows[0]?.present) {
          throw new Error('导入暂停：生产/当前数据库待执行增量迁移 20261211030000_add_sessions_user_prompt.sql；未写入任何数据');
        }

        for (let i = 0; i < records.length; i += 1) {
          const rec = records[i];
          const turns = parseTranscript(rec.transcript);
          if (turns.length === 0) {
            skipped += 1;
            skippedNoTurns += 1;
            pushDetail(`用户 ${rec.userId}：通话记录无法解析出轮次，已跳过`);
            send({ type: 'progress', processed: i + 1, total, imported, skipped, turnCount });
            continue;
          }

          const key = makeSessionKey(rec.userId, rec.callTime, rec.transcript);
          const exists = await client.query<{ id: number; user_prompt: string | null }>(
            `SELECT id, user_prompt FROM ${TABLES.sessions} WHERE session_key = $1`,
            [key]
          );
          if (exists.rows.length > 0) {
            // 「存在即补空」：仅当 CSV 带非空 userprompt 且库中该列为空时补写，
            // 绝不覆盖已有值；turns / 标注关联一概不动。
            const existing = exists.rows[0];
            if (rec.userPrompt && !(existing.user_prompt ?? '').trim()) {
              const filled = await client.query(
                `UPDATE ${TABLES.sessions} SET user_prompt = $2 WHERE id = $1
                 AND (user_prompt IS NULL OR btrim(user_prompt) = '')`,
                [existing.id, rec.userPrompt]
              );
              updated += filled.rowCount ?? 0;
              if (filled.rowCount) {
                pushDetail(`用户 ${rec.userId} @ ${rec.callTime ?? '?'}：已存在，补充 userprompt`);
              } else {
                skippedExists += 1;
              }
            } else {
              skippedExists += 1;
              pushDetail(`用户 ${rec.userId} @ ${rec.callTime ?? '?'}：已存在，跳过`);
            }
            skipped += 1;
            send({ type: 'progress', processed: i + 1, total, imported, skipped, turnCount });
            continue;
          }

          const inserted = await client.query<{ id: number }>(
            `INSERT INTO ${TABLES.sessions}
              (session_key, user_id, robot_id, leads_source_id, leads_source, call_time,
               duration_sec, wechat_status, convert_status, convert_time, record_url, user_prompt, imported_file,
               uploaded_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,now())
             RETURNING id`,
            [
              key,
              rec.userId,
              rec.robotId,
              rec.leadsSourceId,
              rec.leadsSource,
              rec.callTime,
              rec.durationSec,
              rec.wechatStatus,
              rec.convertStatus,
              rec.convertTime,
              rec.recordUrl,
              rec.userPrompt,
              fileName,
            ]
          );
          const sessionId = inserted.rows[0]?.id;
          if (!sessionId) {
            skipped += 1;
            pushDetail(`用户 ${rec.userId}：会话写入失败，已跳过`);
            send({ type: 'progress', processed: i + 1, total, imported, skipped, turnCount });
            continue;
          }

          for (const t of turns) {
            await client.query(
              `INSERT INTO ${TABLES.turns} (session_id, turn_index, role, text, flags, wait_ms)
               VALUES ($1,$2,$3,$4,$5,$6)`,
              [sessionId, t.turnIndex, t.role, t.text, JSON.stringify(t.flags), t.waitMs]
            );
          }
          turnCount += turns.length;
          imported += 1;
          send({ type: 'progress', processed: i + 1, total, imported, skipped, turnCount });
        }

        await client.query('COMMIT');

        const totalRow = await client.query<{ total: string }>(
          `SELECT count(*) AS total FROM ${TABLES.sessions}`
        );
        send({
          type: 'done',
          fileName,
          imported,
          skipped,
          skippedExists,
          skippedNoTurns,
          updated,
          turnCount,
          parseErrors,
          sessionTotal: Number(totalRow.rows[0]?.total ?? 0),
          detail,
        });
        try {
          controller.close();
        } catch {
          // 客户端已断开时忽略关闭错误
        }
      } catch (err) {
        if (client) await client.query('ROLLBACK').catch(() => {});
        send({ type: 'error', error: err instanceof Error ? err.message : '导入失败' });
        try {
          controller.close();
        } catch {
          // 忽略
        }
      } finally {
        if (client) client.release();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

// 内置示例数据（与用户提供样例一致），用于无文件时快速体验
function buildSampleCsv(): string {
  const t1 = [
    '1. AI: 喂，您好，是佳焕爸爸吗？<WAIT{1500}>',
    '2. 用户: 喂，你好。',
    '3. AI: 我是猿辅导负责跟进咱家宝贝儿学习的赵老师，我们计划10月11号 19:00开始花5天时间给孩子们讲新学期的衔接课，让孩子们能够轻松跟得上学校讲的，快速提高学习效率。咱家孩子是上五年级，没错吧？<WAIT{5000}>',
    '4. 用户: 喂，你好。',
    '5. AI: 我是猿辅导负责跟进咱家宝贝儿学习的赵老师，我们计划10月11号 19:00开始花5天时间给孩子们讲新学期的衔接课，让孩子们能够轻松跟得上学校讲的，快速提高学习效率。咱家孩子是上五年级，没错吧？<WAIT{5000}>',
    '6. 用户: 喂，你好。',
    '7. AI: 我是猿辅导负责跟进咱家宝贝儿学习的赵老师，我们计划10月11号 19:00开始花5天时间给孩子们讲新学期的衔接课，让孩子们能够轻松跟得上学校讲的，快速提高学习效率。咱家孩子是上五年级，没错吧？<WAIT{5000}>',
    '8. 用户: 喂，你好。',
    '9. AI: 我是猿辅导负责跟进咱家宝贝儿学习的赵老师，我们计划10月11号 19:00开始花5天时间给孩子们讲新学期的衔接课，让孩子们能够轻松跟得上学校讲的，快速提高学习效率。咱家孩子是上五年级，没错吧？<WAIT{5000}>',
    '10. 用户: 喂，你好。',
    '11. AI: 我是猿辅导负责跟进咱家宝贝儿学习的赵老师，我们计划10月11号 19:00开始花5天时间给孩子们讲新学期的衔接课，让孩子们能够轻松跟得上学校讲的，快速提高学习效率。咱家孩子是上五年级，没错吧？<WAIT{5000}>',
    '12. 用户: 喂，你好。',
    '13. AI: 我是猿辅导负责跟进咱家宝贝儿学习的赵老师，我们计划10月11号 19:00开...(被打断)',
    '14. 用户: 课程是怎么收费的？',
    '15. AI: 咱们这个课原价30块...(被打断)',
    '16. 用户: 可以详细说说有哪些课程吗？',
    '17. AI: 咱们这个体验课主要围绕语数英三科的重难点，专门梳理开学后校内常考、易错的知识点，教孩子实用的做题方法和解题技巧。比如数学里应用题怎么拆解、语文阅读理解怎么抓关键词、英语语法怎么快速掌握这些——都是五年级新学期马上要用到的内容。课程一共5天，每天晚上7点开课，讲完还能在猿辅导App里三年内无限回看。另外还送全科电子资料包，班主任老师全程答疑，孩子有不会的随时能问。您看佳焕平时哪科稍微弱一点？我重点给您说说那部分怎么帮孩子提升<WAIT{5000}>',
  ].join('\n');
  const t2 = [
    '1. AI: 喂，您好，是佳焕爸爸吗？<WAIT{1500}>',
    '2. 用户: (用户沉默)',
    '3. AI: 您之前在我们这留的西安...(被打断)',
  ].join('\n');

  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const header =
    '用户ID,机器人ID,leads来源Id,leads来源,接通时间,通话时长,加微状态,转化状态,转化时间,录音文件地址,通话记录';
  const row1 = [
    '1086935450',
    '72',
    '1986',
    'T-return-2',
    '2026-10-03 10:04:50',
    '149',
    '未发送',
    '未转化',
    '',
    '',
    esc(t1),
  ].join(',');
  const row2 = [
    '1086935450',
    '33',
    '1476',
    '【自研AI外呼-1】猿辅导活跃-有课',
    '2026-08-16 13:58:00',
    '14',
    '未发送',
    '未转化',
    '',
    '',
    esc(t2),
  ].join(',');
  return [header, row1, row2].join('\n');
}

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get('content-type') ?? '';
    let records: CsvCallRecord[] = [];
    let fileName = '示例数据';
    const parseErrors: string[] = [];

    const mediaType = contentType.split(';')[0].trim().toLowerCase();
    if (mediaType === 'text/csv') {
      if (new URL(request.url).searchParams.get('mode') !== 'prompt-only') {
        throw new CsvUploadError('text/csv 仅支持 mode=prompt-only', 415);
      }
      const bytes = await readCsvUpload(request, MAX_CSV_BYTES);
      return promptOnlyResponse(new TextDecoder().decode(bytes));
    }
    if (mediaType === 'multipart/form-data') {
      const bytes = await readCsvUpload(request, MAX_UPLOAD_BYTES);
      let form: FormData;
      try {
        form = await new Response(bytes as BodyInit, { headers: { 'Content-Type': contentType } }).formData();
      } catch {
        throw new CsvUploadError('无法解析上传表单：multipart boundary 缺失或内容不完整，可能被代理截断，请重试或拆分 CSV');
      }
      const file = form.get('file');
      if (!(file instanceof File)) {
        return NextResponse.json({ success: false, error: '缺少 file 字段' }, { status: 400 });
      }
      if (file.size > MAX_CSV_BYTES) throw new CsvUploadError(CSV_SIZE_ERROR, 413);
      fileName = file.name || '上传文件';
      const text = await file.text();
      if (form.get('mode') === 'prompt-only') {
        return promptOnlyResponse(text);
      }
      const rows = parseCsv(text);
      const parsed = csvRowsToCallRecords(rows);
      records = parsed.records;
      parseErrors.push(...parsed.errors);
    } else {
      // 无文件 → 内置示例数据
      const rows = parseCsv(buildSampleCsv());
      const parsed = csvRowsToCallRecords(rows);
      records = parsed.records;
    }

    if (records.length === 0) {
      return NextResponse.json(
        { success: false, error: '未解析到有效数据行', detail: parseErrors },
        { status: 400 }
      );
    }

    return importRecordsStream(records, fileName, parseErrors);
  } catch (err) {
    if (err instanceof CsvUploadError) {
      return NextResponse.json({ success: false, error: err.message }, { status: err.status });
    }
    console.error('[import/csv]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '导入失败' },
      { status: 500 }
    );
  }
}
