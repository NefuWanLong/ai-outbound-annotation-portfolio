/** 展示窗口按实际条目而非轮号计算，不修改完整历史。 */
export function reviewContextWindow<T>(turns: T[], visibleCount = 6): T[] {
  return turns.slice(-Math.max(1, visibleCount));
}
