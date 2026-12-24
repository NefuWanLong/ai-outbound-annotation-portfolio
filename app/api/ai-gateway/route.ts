// AI 网关配置：规则页「网关配置」按钮的读写接口
// 配置存 settings 表（DB 优先于平台环境变量），保存时即时验证网关连通性
import { NextResponse } from 'next/server';
import {
  getGatewayConfig,
  saveGatewayConfig,
  clearGatewayConfig,
} from '@/lib/ai-model';
import { sessionLdapFromRequest } from '@/lib/auth';
import { acquireGatewaySlot } from '@/lib/gateway-rate-limit';

export const runtime = 'nodejs';

function maskKey(key: string): string {
  if (key.length <= 8) return '********';
  return `${key.slice(0, 4)}****${key.slice(-4)}`;
}

/** 状态来源：db（页面配置）/ env（平台环境变量）/ none（未配置） */
export async function GET(request: Request) {
  try {
    const cfg = await getGatewayConfig();
    if (cfg) {
      return NextResponse.json({
        success: true,
        source: 'db',
        baseUrl: cfg.baseUrl,
        apiKeyMasked: maskKey(cfg.apiKey),
        updatedAt: cfg.updatedAt ?? null,
        updatedBy: cfg.updatedBy ?? null,
      });
    }
    const envUrl = process.env.ANTHROPIC_BASE_URL;
    const envKey = process.env.ANTHROPIC_API_KEY;
    if (envUrl && envKey) {
      return NextResponse.json({
        success: true,
        source: 'env',
        baseUrl: envUrl,
        apiKeyMasked: maskKey(envKey),
        updatedAt: null,
        updatedBy: null,
      });
    }
    return NextResponse.json({ success: true, source: 'none' });
  } catch (err) {
    console.error('[ai-gateway GET]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '读取失败' },
      { status: 500 }
    );
  }
}

/**
 * 规范化网关地址：去尾斜杠，并去掉结尾的 /v1（探测与调用统一拼 /v1/models，
 * 避免用户按「OpenAI 风格 base」输入 https://gw/v1 时出现 /v1/v1/models）。
 */
function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '').replace(/\/v1$/i, '');
}

/** 保存配置并即时验证连通性（请求 ${baseUrl}/v1/models） */
export async function PUT(request: Request) {
  const ldap = sessionLdapFromRequest(request);
  try {
    const body = (await request.json()) as { baseUrl?: string; apiKey?: string };
    const baseUrl = normalizeBaseUrl(body.baseUrl ?? '');
    const apiKey = (body.apiKey ?? '').trim();
    if (!baseUrl || !apiKey) {
      return NextResponse.json(
        { success: false, error: '网关地址和 API Key 均不能为空' },
        { status: 400 }
      );
    }
    if (!/^https?:\/\//.test(baseUrl)) {
      return NextResponse.json(
        { success: false, error: '网关地址需以 http(s):// 开头' },
        { status: 400 }
      );
    }

    // 先验证再入库：不把无效配置写进 DB。
    // 公司网关（model.zhenguanyu.com）要求 Bearer 认证，Anthropic 网关认 x-api-key：两者都带。
    // 连通探测也占共享限流窗口名额（避免与批量预标注并发时挤占 RPM）
    await acquireGatewaySlot();
    const res = await fetch(`${baseUrl}/v1/models`, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      return NextResponse.json(
        {
          success: false,
          error: `网关连通失败（HTTP ${res.status}），配置未保存。请检查地址与 Key`,
        },
        { status: 502 }
      );
    }
    const data = (await res.json().catch(() => null)) as { data?: unknown[] } | null;
    const modelCount = Array.isArray(data?.data) ? data!.data!.length : null;

    await saveGatewayConfig(baseUrl, apiKey, ldap ?? undefined);
    console.log(`[ai-gateway] saved by ${ldap ?? 'unknown'} -> ${baseUrl}`);
    return NextResponse.json({
      success: true,
      modelCount,
      message: modelCount === null ? '已保存（网关返回格式异常，模型列表可能为空）' : undefined,
    });
  } catch (err) {
    console.error('[ai-gateway PUT]', err);
    const msg =
      err instanceof Error && err.name === 'TimeoutError'
        ? '网关连接超时（20s），配置未保存'
        : err instanceof Error
          ? `网关连接失败：${err.message}（配置未保存）`
          : '保存失败';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

/** 清除页面配置，回退到平台环境变量 */
export async function DELETE(request: Request) {
  try {
    const ldap = sessionLdapFromRequest(request);
    await clearGatewayConfig();
    console.log(`[ai-gateway] cleared by ${ldap ?? 'unknown'}`);
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[ai-gateway DELETE]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '清除失败' },
      { status: 500 }
    );
  }
}
