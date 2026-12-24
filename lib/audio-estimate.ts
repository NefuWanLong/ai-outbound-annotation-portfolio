import type { Turn } from '@/lib/types';

/**
 * 无锚点时的音频位置估算：按「内容量 + 停顿」加权。
 * 语速近似恒定时，各轮时间占比 ≈ 内容量占比；按轮次序号均分会在
 * 长短句分布不均的会话里严重错位（如开场短句多时，点第 3 轮实际跳到第 5 轮附近）。
 */
const CHARS_PER_SEC = 4.5; // 中文口语约 4~5 字/秒
const MIN_TURN_SEC = 1.5; // 每轮至少占用（接口延迟 / 换手间隙）

function turnWeight(t: Turn): number {
  const text = t.text ?? '';
  let w = Math.max(text.length / CHARS_PER_SEC, MIN_TURN_SEC);
  if (text.includes('用户沉默')) w += 4; // 静默标记实际含数秒等待
  if (text.includes('被打断')) w += 1;
  if (t.waitMs) w += Math.min(t.waitMs / 1000, 10);
  return w;
}

/** turnIndex 之前各轮的内容量累计 */
function weightedAccBefore(turnIndex: number, turns: Turn[]): number {
  let acc = 0;
  for (const t of turns) {
    if (t.turnIndex >= turnIndex) break;
    acc += turnWeight(t);
  }
  return acc;
}

function weightedTotal(turns: Turn[]): number {
  let s = 0;
  for (const t of turns) s += turnWeight(t);
  return s || 1;
}

/**
 * 估算指定轮次在音频中的秒数：
 * - 有校准锚点 → 直接返回锚点
 * - 无锚点 → 在最近两个已校准锚点间按内容量占比内插；无锚点时按全音频内容量占比估算
 * - 无法估算（无时长）→ 返回 null
 */
export function estimateTurnSecond(
  turnIndex: number,
  turns: Turn[],
  anchors: { [turnIndex: number]: number | null },
  duration: number
): number | null {
  const anchorSec = anchors[turnIndex];
  if (typeof anchorSec === 'number' && Number.isFinite(anchorSec)) {
    return anchorSec;
  }
  if (!(duration > 0)) return null;

  const sortedAnchors = Object.entries(anchors)
    .map(([ti, sec]) => ({ ti: Number(ti), sec: sec as number | null }))
    .filter((a) => typeof a.sec === 'number')
    .sort((a, b) => a.ti - b.ti);

  let prev: { ti: number; sec: number } | null = null;
  let next: { ti: number; sec: number } | null = null;
  for (const a of sortedAnchors) {
    if (a.ti < turnIndex) prev = { ti: a.ti, sec: a.sec as number };
    else if (a.ti > turnIndex) {
      next = { ti: a.ti, sec: a.sec as number };
      break;
    }
  }

  // 区间内插：turnIndex 落在两个已校准锚点之间时，按内容量占比在锚点区间内取点
  if (prev && next && next.ti > prev.ti) {
    const spanW = weightedAccBefore(next.ti, turns) - weightedAccBefore(prev.ti, turns);
    const ratio =
      spanW > 0
        ? (weightedAccBefore(turnIndex, turns) - weightedAccBefore(prev.ti, turns)) / spanW
        : 0;
    return prev.sec + ratio * (next.sec - prev.sec);
  }

  // 无前锚点：从 0 起算；有后锚点则在该轮之前内容量 / 总内容量 与后锚点间取小
  const accBefore = weightedAccBefore(turnIndex, turns);
  const total = weightedTotal(turns);
  let est = (accBefore / total) * duration;
  if (next) est = Math.min(est, next.sec);
  return est;
}
