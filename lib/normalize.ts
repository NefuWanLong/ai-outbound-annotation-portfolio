/**
 * 运行时归一化 problem_types（jsonb 列）：
 * 历史脏数据或非法请求体可能把字符串标量写进 jsonb（jsonb_typeof = 'string'），
 * 前端对所有消费方假定数组并调用 .map，这里统一兜底为数组。
 * - 数组：过滤掉非字符串项
 * - 字符串：按常见分隔符（逗号/顿号/分号/空白）拆分
 * - 其他（null / 数字 / 对象等）：空数组
 */
export function normalizeProblemTypes(input: unknown): string[] {
  if (Array.isArray(input)) {
    return input.filter((t): t is string => typeof t === 'string' && t.trim() !== '');
  }
  if (typeof input === 'string') {
    return input
      .split(/[,、;；\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}
