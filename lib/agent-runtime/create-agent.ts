// Agent 创建器：基于 agents/*.json 配置创建 Claude Code provider
import { createClaudeCode } from 'ai-sdk-provider-claude-code';
import { existsSync } from 'fs';
import { resolveGateway } from '@/lib/ai-model';
import type { AgentConfig } from './types';

/**
 * 解析 claude CLI 路径。
 * agent-sdk 0.3.x 起 CLI 是平台原生二进制（optionalDependencies，如
 * @anthropic-ai/claude-agent-sdk-linux-x64），未传 pathToClaudeCodeExecutable
 * 时 SDK 会按 platform/arch 自动定位——这是部署环境唯一可靠的形态，
 * 旧版硬编码的 /app/.../cli.js 只在 dev 容器碰巧存在，线上会报 Cannot find module。
 * 仅当显式设置了 CLAUDE_CODE_EXECUTABLE 时才覆盖。
 */
function resolveCliPath(): string | undefined {
  const override = process.env.CLAUDE_CODE_EXECUTABLE;
  // 仅信任「真实存在」的覆盖值：平台更新可能残留指向旧版 cli.js 的变量
  // （旧路径已不存在时若照传，SDK 会以 Cannot find module 启动失败）
  if (override && existsSync(override)) return override;
  return undefined;
}

/**
 * 构造 CLI 子进程环境（AI 链路统一使用，勿在别处重复构造）：
 * 1. 进程环境里的 ANTHROPIC_/CLAUDE_ 前缀键；
 * 2. 网关凭证只注入 ANTHROPIC_AUTH_TOKEN（Authorization: Bearer）。
 *    不能设 ANTHROPIC_API_KEY：CLI 对它有本地格式校验（sk-ant- 前缀等）+
 *    首次使用审批机制，网关自定义 key 会在请求发出前被本地拒绝
 *    （报 Invalid API key，请求根本不会发往网关）。
 * 3. 把网关 host 加入 NO_PROXY：provider 会透传 HTTP(S)_PROXY 给 CLI 子进程，
 *    而 CLI（bun 运行时）遵循代理变量——不加白名单时发往网关的请求会被
 *    公司代理拦截（Squid 503 "The requested URL could not be retrieved"）。
 */
export async function buildChildEnv(): Promise<Record<string, string>> {
  const base = Object.fromEntries(
    Object.entries(process.env).filter(
      ([k, v]) => /^(ANTHROPIC|CLAUDE)_/.test(k) && typeof v === 'string'
    ) as [string, string][]
  );
  const gw = await resolveGateway();
  if (gw) {
    base.ANTHROPIC_BASE_URL = gw.baseUrl;
    base.ANTHROPIC_AUTH_TOKEN = gw.apiKey;
    // 避免进程环境残留的 ANTHROPIC_API_KEY 抢占认证路径
    delete base.ANTHROPIC_API_KEY;

    // 网关 host 进代理白名单（含 localhost 变体，幂等追加）
    let gatewayHost = '';
    try {
      gatewayHost = new URL(gw.baseUrl).host; // 含端口，如 model.zhenguanyu.com
    } catch {
      gatewayHost = '';
    }
    const entries = [
      gatewayHost,
      new URL(gw.baseUrl).hostname,
      '127.0.0.1',
      'localhost',
    ].filter(Boolean);
    const existing = [base.NO_PROXY, base.no_proxy].filter(Boolean).join(',');
    const merged = Array.from(
      new Set(
        existing
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .concat(entries)
      )
    ).join(',');
    base.NO_PROXY = merged;
    base.no_proxy = merged;
  }
  return base;
}

export async function buildAgent(config: AgentConfig) {
  const provider = createClaudeCode({
    defaultSettings: {
      pathToClaudeCodeExecutable: resolveCliPath(),
      // provider 在 settings.env 基础上合并 HOME/PATH/HTTP(S)_PROXY 等基础键
      env: await buildChildEnv(),
    },
  });
  const systemPrompt = config.prompt;
  return { provider, systemPrompt };
}
