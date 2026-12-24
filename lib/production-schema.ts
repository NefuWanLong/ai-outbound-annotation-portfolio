import pg from 'pg';
import { verifyHistory } from './migration-state';
import contract from './production-schema-contract.json';
export interface SchemaReader { query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> }
export async function assertProductionSchema(client: SchemaReader) {
  // Read catalogs only. Never inspect platform migration ledgers or execute DDL.
  const columns = (await client.query("SELECT table_name,column_name,data_type,udt_name,is_nullable,column_default FROM information_schema.columns WHERE table_schema='public' AND table_name=ANY($1::text[])", [contract.tables])).rows;
  const indexes = (await client.query("SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public' AND tablename=ANY($1::text[]) AND EXISTS (SELECT 1 FROM pg_index WHERE indexrelid=to_regclass(format('public.%I',indexname)) AND indisvalid AND indisready)", [contract.tables])).rows;
  const constraints = (await client.query("SELECT conrelid::regclass::text AS table_name,conname,pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE connamespace='public'::regnamespace AND convalidated AND conrelid::regclass::text=ANY($1::text[])", [contract.tables])).rows;
  const triggers = (await client.query(`SELECT tgrelid::regclass::text AS table_name,tgname,pg_get_triggerdef(oid) AS definition
    FROM pg_trigger WHERE NOT tgisinternal AND tgenabled IN ('O','A') AND tgrelid::regclass::text=ANY($1::text[])`, [contract.tables])).rows;
  const missing: string[] = [];
  for (const required of contract.triggers) {
    if (!triggers.some(t=>t.table_name===required.table_name && t.tgname===required.tgname && t.definition===required.definition))
      missing.push('trigger:'+required.tgname);
  }
  for (const required of contract.columns) {
    const actual = columns.find(c=>c.table_name===required.table_name && c.column_name===required.column_name);
    if (!actual || Object.entries(required).some(([k,v])=>actual[k]!==v)) missing.push(`${required.table_name}.${required.column_name}`);
  }
  for (const required of contract.indexes) if (!indexes.some(i=>i.tablename===required.tablename && i.indexname===required.indexname && i.indexdef===required.indexdef)) missing.push(`index:${required.indexname}`);
  for (const required of contract.constraints) if (!constraints.some(c=>c.table_name===required.table_name && c.conname===required.conname && c.definition===required.definition)) missing.push(`constraint:${required.conname}`);
  if (missing.length) throw new Error(`Database incompatible: ${missing.join(', ')}. Apply reviewed migrations to target database before publishing.`);
}
export function requireProductionTarget(url?:string) {
  // Explicit production target, never silently fall back to the preview/dev database.
  const target = url ? new URL(url) : null;
  if (!url || !target || target.hostname!==contract.productionHost || target.searchParams.has('host') || target.searchParams.has('hostaddr') || !['postgres:', 'postgresql:'].includes(target.protocol)) throw new Error('Explicit verified main PUBLISH_DATABASE_URL required; publish blocked');
  return url;
}
export async function checkPublishDatabase(url=process.env.PUBLISH_DATABASE_URL) {
  requireProductionTarget(url);
  const client=new pg.Client({connectionString:url,ssl:{rejectUnauthorized:false},connectionTimeoutMillis:10000,statement_timeout:15000});
  try { await client.connect(); await assertProductionSchema(client); await verifyHistory(client); }
  catch (error) {
    if (error instanceof Error && error.message.startsWith('Database incompatible:')) throw error;
    throw new Error('Target database verification failed; deployment blocked');
  } finally { await client.end().catch(()=>{}); }
}
