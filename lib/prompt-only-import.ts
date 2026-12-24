import { parseCsv } from './parse';
import { getClient, TABLES } from './db';

export function normalizeMinute(value: string): string | null {
  const m = value.trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m;
  const year = Number(y), month = Number(mo), day = Number(d);
  const days = [31, year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28, 31,30,31,30,31,31,30,31,30,31];
  if (month < 1 || month > 12 || day < 1 || day > days[month - 1] || Number(h) > 23 || Number(mi) > 59 || (s && Number(s) > 59)) return null;
  return `${y}-${mo.padStart(2,'0')}-${d.padStart(2,'0')} ${h.padStart(2,'0')}:${mi}`;
}

export function parsePromptRows(text: string) {
  const rows = parseCsv(text);
  const headers = (rows.shift() ?? []).map(h => h.replace(/^\uFEFF/, '').trim().toLowerCase());
  const user = headers.indexOf('用户id'), time = headers.indexOf('接通时间');
  const prompts = headers.map((h,i) => ['userprompt','user_prompt','user prompt'].includes(h) ? i : -1).filter(i => i >= 0);
  if (user < 0 || time < 0 || prompts.length !== 1) throw new Error('需要用户ID、接通时间及唯一 userPrompt 列；不需要通话记录');
  return rows.map((r,i) => ({ row: i + 2, userId: (r[user] ?? '').trim(), time: (r[time] ?? '').trim(), prompt: r[prompts[0]] ?? '' }));
}

export async function importPromptsOnly(text: string, acquire = getClient) {
  const rows = parsePromptRows(text);
  const result = { total: rows.length, updated: 0, existing: 0, unmatched: 0, ambiguous: 0, emptyPrompt: 0,
    unmatchedRows: [] as { row: number; userId: string; time: string }[] };
  const client = await acquire();
  try {
    for (let offset = 0; offset < rows.length; offset += 500) {
      await client.query('BEGIN');
      try {
        for (const rec of rows.slice(offset, offset + 500)) {
          if (!rec.prompt.trim()) { result.emptyPrompt++; continue; }
          const minute = normalizeMinute(rec.time);
          if (!rec.userId || !minute) {
            result.unmatched++; result.unmatchedRows.push({ row: rec.row, userId: rec.userId, time: rec.time }); continue;
          }
          // Lock all user candidates in deterministic order. Match only session_key suffix, never call_time.
          const candidates = await client.query<{ id: number; session_key: string; user_prompt: string | null }>(
            `SELECT id, session_key, user_prompt FROM ${TABLES.sessions} WHERE user_id = $1 ORDER BY id FOR UPDATE`, [rec.userId]);
          const matches = candidates.rows.filter(s => normalizeMinute(s.session_key.slice(s.session_key.indexOf('__') + 2)) === minute && s.session_key.includes('__'));
          if (!matches.length) { result.unmatched++; result.unmatchedRows.push({ row: rec.row, userId: rec.userId, time: rec.time }); continue; }
          if (matches.length !== 1) { result.ambiguous++; continue; }
          const match = matches[0];
          const updated = await client.query(`UPDATE ${TABLES.sessions} SET user_prompt = $2 WHERE id = $1 AND (user_prompt IS NULL OR btrim(user_prompt) = '')`, [match.id, rec.prompt]);
          if (updated.rowCount === 1) result.updated++; else result.existing++;
        }
        await client.query('COMMIT');
      } catch (error) { await client.query('ROLLBACK'); throw error; }
    }
    return result;
  } finally { client.release(); }
}
