// AI 网关共享限流器：60 秒滑动窗口
//
// 背景：公司网关 model.zhenguanyu.com 自 2026-12 起收紧为 60 秒滑动窗口限额——
// 个人 key 全局 45/min、GLM/GPT 系 30/min；团队 key 全局 60/min、GLM/GPT 系 30/min。
// 项目内所有模型调用（AI 预标注 / Prompt 优化 / 连通测试）共用同一网关与 key，
// 必须全局限流，而不是每条链路各自为政。
//
// 设计：
// - 滑动窗口：记录窗口内每次调用的时刻，acquire 时清理过期时间戳，
//   窗口内次数 >= 上限则等待到最早的过期点（保证严格不超限）。
// - acquire 在「发起调用之前」await，所以不需要 429 重试——不会撞限。
// - 进程内单例：Next.js dev/prod 都在单进程内处理这些请求（模块级 Map 天然共享）。
//   多实例部署时此限流只保护单实例，但本项目部署形态为单 Pod 单进程，够用。
// - 上限可通过环境变量 GATEWAY_RPM_LIMIT 覆盖；默认 24/min：
//   取团队 key 全局 60 的 40% 安全余量，同时低于最严的分模型档（30），
//   短任务扎堆时最坏也只是排队等待，不会收到 429。

import { setTimeout as delay } from 'node:timers/promises';

const DEFAULT_WINDOW_MS = 60_000;
// 窗口时长可用 GATEWAY_WINDOW_MS 覆盖（下限 1s，主要用于测试；生产保持默认 60s）
const parsedWindow = Number.parseInt(process.env.GATEWAY_WINDOW_MS ?? '', 10);
const WINDOW_MS =
  Number.isFinite(parsedWindow) && parsedWindow >= 1000
    ? parsedWindow
    : DEFAULT_WINDOW_MS;

// 默认 24：低于新限额中最严的分模型档 30/min，且远低于全局 45/60；
// 模型切换（比如全换 GLM/GPT 系）也无需改代码。
const DEFAULT_RPM_LIMIT = 24;

interface GatewayRateLimiter {
  /** 在发起一次网关调用之前调用；窗口已满时等待到有空位（不抛错、不失败） */
  acquire(signal?: AbortSignal): Promise<void>;
  /** 当前窗口内已用的调用次数与上限（观测用） */
  snapshot(): { used: number; limit: number };
}

const globalStore = globalThis as unknown as {
  __gatewayRateLimiter?: GatewayRateLimiter;
};

function getLimiter(): GatewayRateLimiter {
  if (globalStore.__gatewayRateLimiter) return globalStore.__gatewayRateLimiter;

  const parsed = Number.parseInt(process.env.GATEWAY_RPM_LIMIT ?? '', 10);
  const limit =
    Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_RPM_LIMIT;
  /** 窗口内的调用时刻（毫秒时间戳），FIFO 清理 */
  const timestamps: number[] = [];

  const limiter: GatewayRateLimiter = {
    async acquire(signal?: AbortSignal): Promise<void> {
      // 循环直到拿到空位：理论上最多等一个窗口周期
      for (;;) {
        signal?.throwIfAborted();
        const now = Date.now();
        // 清理滑出 60s 窗口的旧时间戳
        while (timestamps.length > 0 && timestamps[0] <= now - WINDOW_MS) {
          timestamps.shift();
        }
        if (timestamps.length < limit) {
          timestamps.push(now);
          return;
        }
        // 窗口满：等到最早的那条记录滑出窗口（+50ms 余量防时钟毛刺）
        const waitMs = timestamps[0] + WINDOW_MS - now + 50;
        if (waitMs > 50) {
          console.warn(
            `[gateway-rate-limit] 窗口已满（${limit}/${limit} per ${WINDOW_MS / 1000}s），排队等待 ${Math.round(waitMs)}ms`
          );
        }
        await delay(Math.max(waitMs, 50), undefined, {signal});
      }
    },
    snapshot() {
      const now = Date.now();
      while (timestamps.length > 0 && timestamps[0] <= now - WINDOW_MS) {
        timestamps.shift();
      }
      return { used: timestamps.length, limit };
    },
  };

  globalStore.__gatewayRateLimiter = limiter;
  return limiter;
}

/** 发起网关模型调用前必须 await（共享 60s 滑动窗口） */
export async function acquireGatewaySlot(signal?: AbortSignal): Promise<void> {
  await getLimiter().acquire(signal);
}

/** 观测当前窗口占用（日志/调试用） */
export function gatewayRateSnapshot(): { used: number; limit: number } {
  return getLimiter().snapshot();
}
