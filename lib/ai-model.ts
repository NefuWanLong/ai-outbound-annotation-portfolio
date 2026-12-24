// AI 标注模型全局设置（存 settings 表，规则页可切换）
import { queryOne, execute, TABLES } from '@/lib/db';

const SETTING_KEY = 'ai_annotation_model';
// AI 网关配置（规则页「网关配置」按钮写入；优先级高于平台环境变量）
export const GATEWAY_SETTING_KEY = 'ai_gateway_config';

export interface GatewayConfig {
  baseUrl: string;
  apiKey: string;
  updatedAt?: string;
  updatedBy?: string;
}

/** 读取 DB 中已保存的 AI 网关配置（未配置返回 null） */
export async function getGatewayConfig(): Promise<GatewayConfig | null> {
  const row = await queryOne<{ value: string }>(
    `SELECT value FROM ${TABLES.settings} WHERE key = $1`,
    [GATEWAY_SETTING_KEY]
  );
  if (!row) return null;
  try {
    const parsed = JSON.parse(row.value) as GatewayConfig;
    if (!parsed?.baseUrl || !parsed?.apiKey) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * 解析生效的网关配置：页面配置（DB）优先，回退平台环境变量。
 * 两处都没有时返回 null（调用方负责报错提示）。
 */
export async function resolveGateway(): Promise<GatewayConfig | null> {
  const fromDb = await getGatewayConfig();
  if (fromDb) return fromDb;
  const envUrl = process.env.ANTHROPIC_BASE_URL;
  const envKey = process.env.ANTHROPIC_API_KEY;
  if (envUrl && envKey) return { baseUrl: envUrl, apiKey: envKey };
  return null;
}

/** 保存 AI 网关配置（upsert）。baseUrl 去尾部斜杠 */
export async function saveGatewayConfig(
  baseUrl: string,
  apiKey: string,
  updatedBy?: string
): Promise<void> {
  const value = JSON.stringify({
    baseUrl: baseUrl.replace(/\/+$/, ''),
    apiKey,
    updatedAt: new Date().toISOString(),
    updatedBy,
  } satisfies GatewayConfig);
  await execute(
    `INSERT INTO ${TABLES.settings} (key, value, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [GATEWAY_SETTING_KEY, value]
  );
}

/** 清除页面配置（回退到平台环境变量） */
export async function clearGatewayConfig(): Promise<void> {
  await execute(`DELETE FROM ${TABLES.settings} WHERE key = $1`, [GATEWAY_SETTING_KEY]);
}

/** 读取 DB 中已保存的 AI 标注模型（为空时调用方回退 agents/*.json 的 modelId 别名） */
export async function getSavedModel(): Promise<string | null> {
  const row = await queryOne<{ value: string }>(
    `SELECT value FROM ${TABLES.settings} WHERE key = $1`,
    [SETTING_KEY]
  );
  return row?.value ?? null;
}

/** 保存 AI 标注模型（upsert） */
export async function saveModel(model: string): Promise<void> {
  const { execute, TABLES: T } = await import('@/lib/db');
  await execute(
    `INSERT INTO ${T.settings} (key, value, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [SETTING_KEY, model]
  );
}
