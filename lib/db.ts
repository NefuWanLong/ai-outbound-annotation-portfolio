import pg from 'pg';

// 服务端直连 Postgres（postgres 超管连接串，bypass RLS）
// 仅在 Node.js 服务端使用（API Routes / Server Actions）
declare global {
  // eslint-disable-next-line no-var
  var __evalPgPool: pg.Pool | undefined;
}

function getConnectionUrl(): string {
  const url = process.env.USER_POSTGRESQL_URL;
  if (!url) {
    throw new Error('USER_POSTGRESQL_URL 未配置');
  }
  return url;
}

function getPool(): pg.Pool {
  if (!global.__evalPgPool) {
    global.__evalPgPool = new pg.Pool({
      connectionString: getConnectionUrl(),
      max: 5,
      idleTimeoutMillis: 30_000,
      ssl: { rejectUnauthorized: false },
    });
  }
  return global.__evalPgPool;
}

export async function query<T extends pg.QueryResultRow = pg.QueryResultRow>(
  sql: string,
  params: unknown[] = []
): Promise<T[]> {
  const result = await getPool().query(sql, params);
  return result.rows as T[];
}

export async function queryOne<T extends pg.QueryResultRow = pg.QueryResultRow>(
  sql: string,
  params: unknown[] = []
): Promise<T | null> {
  const rows = await query<T>(sql, params);
  return rows[0] ?? null;
}

export async function execute(sql: string, params: unknown[] = []): Promise<pg.QueryResult> {
  return getPool().query(sql, params);
}

// 取独立连接用于事务（调用方负责 BEGIN/COMMIT/ROLLBACK 与 release）
export async function getClient(): Promise<pg.PoolClient> {
  return getPool().connect();
}

export const TABLES = {
  members: 'vbe44tzkgsjg_members',
  sessions: 'vbe44tzkgsjg_sessions',
  turns: 'vbe44tzkgsjg_turns',
  tasks: 'vbe44tzkgsjg_tasks',
  taskItems: 'vbe44tzkgsjg_task_items',
  labels: 'vbe44tzkgsjg_labels',
  labelReviews: 'vbe44tzkgsjg_label_reviews',
  customTags: 'vbe44tzkgsjg_custom_tags',
  aiLabels: 'vbe44tzkgsjg_ai_labels',
  settings: 'vbe44tzkgsjg_settings',
  evalsets: 'vbe44tzkgsjg_evalsets',
  evalsetItems: 'vbe44tzkgsjg_evalset_items',
  promptOptimizations: 'vbe44tzkgsjg_prompt_optimizations',
  knowledgeEntries: 'vbe44tzkgsjg_knowledge_entries',
} as const;
