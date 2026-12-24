import { NextResponse } from 'next/server';
import { generateText } from 'ai';
import { execute, TABLES } from '@/lib/db';
import { getSavedModel, saveModel, resolveGateway } from '@/lib/ai-model';
import { acquireGatewaySlot } from '@/lib/gateway-rate-limit';
import { buildChildEnv } from '@/lib/agent-runtime/create-agent';
import { isLocalMockMode, mockCurrentModel, mockModels } from '@/lib/mock-data';

export const runtime = 'nodejs';
export const maxDuration = 120;

async function gatewayOrThrow() {
  const gw = await resolveGateway();
  if (!gw) {
    throw new Error(
      'AI 网关尚未配置。请在「标注规则」页右上角点「网关配置」按钮，填写网关地址与 API Key（保存时自动验证连通性，立即生效）。'
    );
  }
  return gw;
}

// ============ GET：可用模型列表 + 当前选中 ============

export async function GET() {
  if (isLocalMockMode()) return NextResponse.json({ success: true, models: mockModels, current: mockCurrentModel });
  try {
    const { baseUrl, apiKey } = await gatewayOrThrow();
    // 模型列表也打网关端点，占窗口名额（与模型调用共享 60s 限流窗口）
    await acquireGatewaySlot();
    // 公司网关要求 Bearer，Anthropic 网关认 x-api-key：两者都带（与保存时的探测一致）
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
        { success: false, error: `模型列表获取失败（HTTP ${res.status}）` },
        { status: 502 }
      );
    }
    const data = (await res.json()) as {
      data?: { id: string; owned_by?: string; context_window?: number; max_output_tokens?: number }[];
    };
    const models = (data.data ?? [])
      .map((m) => ({
        id: m.id,
        owner: m.owned_by ?? '',
        contextWindow: m.context_window ?? null,
        maxOutputTokens: m.max_output_tokens ?? null,
      }))
      .sort((a, b) => a.id.localeCompare(b.id));
    const current = await getSavedModel();
    return NextResponse.json({ success: true, models, current });
  } catch (err) {
    console.error('[ai-models GET]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '获取失败' },
      { status: 500 }
    );
  }
}

// ============ PUT：保存选中的模型 ============

export async function PUT(request: Request) {
  if (isLocalMockMode()) {
    const body = await request.json().catch(() => ({})) as { model?: string };
    const model = (body.model ?? '').trim();
    if (!model) return NextResponse.json({ success: false, error: '模型 ID 不能为空' }, { status: 400 });
    return NextResponse.json({ success: true, model });
  }
  try {
    const body = (await request.json()) as { model?: string };
    const model = (body.model ?? '').trim();
    if (!model) {
      return NextResponse.json({ success: false, error: '模型 ID 不能为空' }, { status: 400 });
    }
    await saveModel(model);
    return NextResponse.json({ success: true, model });
  } catch (err) {
    console.error('[ai-models PUT]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '保存失败' },
      { status: 500 }
    );
  }
}

// ============ POST：连通性测试（用指定或已保存的模型发一条最小请求） ============

export async function POST(request: Request) {
  if (isLocalMockMode()) {
    const body = await request.json().catch(() => ({})) as { model?: string };
    return NextResponse.json({ success: true, model: body.model ?? mockCurrentModel, reply: '正常', elapsedMs: 420 });
  }
  try {
    const body = (await request.json().catch(() => ({}))) as { model?: string };
    const saved = await getSavedModel();
    const model = (body.model ?? saved ?? '').trim();
    if (!model) {
      return NextResponse.json({ success: false, error: '未指定模型且尚未保存选择' }, { status: 400 });
    }

    const { createClaudeCode } = await import('ai-sdk-provider-claude-code');
    // 与 buildAgent 完全一致：复用共享的子进程环境构造
    // （AUTH_TOKEN-only 认证 + 网关 host 进 NO_PROXY，避免请求被公司代理拦截）
    const provider = createClaudeCode({
      defaultSettings: {
        // 不传 cli.js 路径：agent-sdk 0.3.x CLI 是平台原生二进制，
        // SDK 默认按 platform/arch 自动定位（硬编码 /app/.../cli.js 线上不存在）
        pathToClaudeCodeExecutable: process.env.CLAUDE_CODE_EXECUTABLE || undefined,
        env: await buildChildEnv(),
      },
    });
    const started = Date.now();
    // 连通测试也占网关窗口名额（与预标注/优化共享，测试发起前若窗口满会稍等）
    await acquireGatewaySlot();
    const result = await generateText({
      model: provider(model),
      prompt: '请只回复两个字：正常',
    });
    const elapsed = Date.now() - started;
    return NextResponse.json({
      success: true,
      model,
      reply: result.text.slice(0, 50),
      elapsedMs: elapsed,
    });
  } catch (err) {
    console.error('[ai-models POST]', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : '测试失败' },
      { status: 500 }
    );
  }
}
