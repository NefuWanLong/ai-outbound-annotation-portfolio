import type { Turn, TurnFlag, TurnRole } from './types';

// ============ CSV 解析 ============

/**
 * 解析 CSV 文本为行记录（处理引号内多行、转义引号）
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;

  const pushField = () => {
    row.push(field);
    field = '';
  };
  const pushRow = () => {
    // 跳过全空行
    if (row.length > 1 || row[0]?.trim() !== '') {
      pushField();
      rows.push(row);
    }
    row = [];
  };

  while (i < text.length) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (ch === ',') {
      pushField();
      i += 1;
      continue;
    }
    if (ch === '\r') {
      i += 1;
      continue;
    }
    if (ch === '\n') {
      pushRow();
      i += 1;
      continue;
    }
    field += ch;
    i += 1;
  }
  // 最后一个 field/row
  if (field !== '' || row.length > 0) {
    pushRow();
  }
  return rows;
}

export interface CsvCallRecord {
  userId: string;
  robotId: string | null;
  leadsSourceId: string | null;
  leadsSource: string | null;
  callTime: string | null;
  durationSec: number | null;
  wechatStatus: string | null;
  convertStatus: string | null;
  convertTime: string | null;
  recordUrl: string | null;
  userPrompt: string | null;
  transcript: string;
}

// 表头映射（兼容带/不带 BOM、首列带引号的情况）
// userpromt / userprompt 均兼容（历史列名拼写差异）
const HEADER_MAP: Record<string, string> = {
  用户ID: 'userId',
  机器人ID: 'robotId',
  'leads来源Id': 'leadsSourceId',
  'leads来源': 'leadsSource',
  接通时间: 'callTime',
  通话时长: 'durationSec',
  加微状态: 'wechatStatus',
  转化状态: 'convertStatus',
  转化时间: 'convertTime',
  录音文件地址: 'recordUrl',
  user_prompt: 'userPrompt',
  userprompt: 'userPrompt',
  userpromt: 'userPrompt',
  通话记录: 'transcript',
};

function normalizeHeader(s: string): string {
  return s.replace(/^\uFEFF/, '').trim();
}

/**
 * 将 CSV 行数组转为结构化通话记录列表
 */
export function csvRowsToCallRecords(rows: string[][]): {
  records: CsvCallRecord[];
  errors: string[];
} {
  const records: CsvCallRecord[] = [];
  const errors: string[] = [];
  if (rows.length < 2) return { records, errors: ['CSV 内容为空或缺少数据行'] };

  const header = rows[0].map(normalizeHeader);
  const colIdx: Partial<Record<keyof CsvCallRecord, number>> = {};
  header.forEach((h, idx) => {
    const key = HEADER_MAP[h];
    if (key) colIdx[key as keyof CsvCallRecord] = idx;
  });
  if (colIdx.userId === undefined || colIdx.transcript === undefined) {
    return {
      records,
      errors: ['CSV 缺少必需列：用户ID / 通话记录'],
    };
  }

  const get = (row: string[], key: keyof CsvCallRecord): string => {
    const idx = colIdx[key];
    return idx === undefined ? '' : (row[idx] ?? '').trim();
  };

  for (let r = 1; r < rows.length; r += 1) {
    const row = rows[r];
    const userId = get(row, 'userId');
    const transcript = get(row, 'transcript');
    if (!userId && !transcript) continue; // 全空行
    if (!transcript) {
      errors.push(`第 ${r + 1} 行：通话记录为空，已跳过`);
      continue;
    }
    const durationRaw = get(row, 'durationSec');
    records.push({
      userId: userId || 'unknown',
      robotId: get(row, 'robotId') || null,
      leadsSourceId: get(row, 'leadsSourceId') || null,
      leadsSource: get(row, 'leadsSource') || null,
      callTime: get(row, 'callTime') || null,
      durationSec: durationRaw ? Number.parseInt(durationRaw, 10) || null : null,
      wechatStatus: get(row, 'wechatStatus') || null,
      convertStatus: get(row, 'convertStatus') || null,
      convertTime: get(row, 'convertTime') || null,
      recordUrl: get(row, 'recordUrl') || null,
      userPrompt: get(row, 'userPrompt') || null,
      transcript,
    });
  }
  return { records, errors };
}

// ============ 通话记录轮次解析 ============

const TURN_LINE_RE = /^(\d+)\s*[\.、]\s*(AI|用户|USER|ASSISTANT|人工)\s*[:：]\s*/i;

function detectFlags(text: string): { flags: TurnFlag[]; waitMs: number | null; cleaned: string } {
  const flags: TurnFlag[] = [];
  let waitMs: number | null = null;

  const waitMatch = text.match(/<WAIT\{(\d+)\}>/i);
  if (waitMatch) {
    flags.push('wait');
    waitMs = Number.parseInt(waitMatch[1], 10);
  }
  if (text.includes('...(被打断)') || text.includes('…(被打断)')) {
    flags.push('interrupted');
  }
  if (text.includes('(用户沉默)')) {
    flags.push('silence');
  }
  // 清理 wait 标记，保留可读文本
  const cleaned = text.replace(/<WAIT\{(\d+)\}>/gi, '').trim();
  return { flags, waitMs, cleaned };
}

/**
 * 解析编号轮次文本为 Turn 列表
 * 形如 "1. AI: xxx\n2. 用户: xxx"，轮次正文允许跨行
 */
export function parseTranscript(transcript: string): Turn[] {
  const turns: Turn[] = [];
  if (!transcript) return turns;

  const lines = transcript.split('\n');
  let current: { index: number; role: TurnRole; body: string[] } | null = null;

  const flush = () => {
    if (!current) return;
    const raw = current.body.join('\n').trim();
    if (raw) {
      const { flags, waitMs, cleaned } = detectFlags(raw);
      turns.push({
        turnIndex: current.index,
        role: current.role,
        text: cleaned,
        flags,
        waitMs,
      });
    }
    current = null;
  };

  for (const line of lines) {
    const m = line.match(TURN_LINE_RE);
    if (m) {
      flush();
      const roleRaw = m[2].toUpperCase();
      const role: TurnRole =
        roleRaw === 'AI' || roleRaw === 'ASSISTANT' ? 'assistant' : 'user';
      current = { index: Number.parseInt(m[1], 10), role, body: [line.slice(m[0].length)] };
    } else if (current) {
      current.body.push(line);
    }
  }
  flush();
  // 按 turnIndex 排序兜底
  turns.sort((a, b) => a.turnIndex - b.turnIndex);
  return turns;
}

/**
 * 生成防重复导入的 sessionKey
 */
export function makeSessionKey(userId: string, callTime: string | null, transcript: string): string {
  if (callTime) return `${userId}__${callTime}`;
  // 无接通时间时用内容摘要
  let hash = 0;
  for (let i = 0; i < transcript.length; i += 1) {
    hash = (hash * 31 + transcript.charCodeAt(i)) | 0;
  }
  return `${userId}__hash${hash}`;
}
