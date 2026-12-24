// Offline build gate: derive the contract from a clean, in-memory Postgres, never a live DB.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, writeFileSync } from 'node:fs';
import contract from '../lib/production-schema-contract.json';
import { assertProductionSchema } from '../lib/production-schema';
import { checkPlan,discover,plan } from './migration-plan.cjs';

async function main() {
  const register = process.argv.includes('--register');
  const db = new PGlite();
  try {
    await db.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
    await db.exec(readFileSync('supabase/full-schema.sql','utf8'));
    // Safe, incremental additions need not be duplicated in the base SQL.
    for (const {addition} of plan(discover()).slice(1)) {
      if (!addition) continue;
      const {table,column,type} = addition;
      await db.exec(`ALTER TABLE public."${table}" ADD COLUMN IF NOT EXISTS "${column}" ${type}`);
    }
    const tables = (await db.query<{tablename:string}>(`
      SELECT tablename FROM pg_tables WHERE schemaname='public'
      AND starts_with(tablename,'vbe44tzkgsjg_') ORDER BY tablename`)).rows.map(t=>t.tablename);
    const snapshot = {
      triggers:(await db.query<Record<string,unknown>>(`SELECT tgrelid::regclass::text AS table_name,tgname,pg_get_triggerdef(oid) AS definition
        FROM pg_trigger WHERE NOT tgisinternal AND tgenabled IN ('O','A') AND tgrelid::regclass::text=ANY($1::text[])
        ORDER BY table_name,tgname`,[tables])).rows,
      tables,
      columns:(await db.query<Record<string,unknown>>(`SELECT table_name,column_name,data_type,udt_name,is_nullable,column_default
        FROM information_schema.columns WHERE table_schema='public' AND table_name=ANY($1::text[])
        ORDER BY table_name,ordinal_position`,[tables])).rows,
      indexes:(await db.query<Record<string,unknown>>(`SELECT tablename,indexname,indexdef FROM pg_indexes
        WHERE schemaname='public' AND tablename=ANY($1::text[]) ORDER BY tablename,indexname`,[tables])).rows,
      constraints:(await db.query<Record<string,unknown>>(`SELECT conrelid::regclass::text AS table_name,conname,contype,pg_get_constraintdef(oid) AS definition
        FROM pg_constraint WHERE connamespace='public'::regnamespace AND conrelid::regclass::text=ANY($1::text[])
        AND contype IN ('p','f','u','c','x') ORDER BY table_name,conname`,[tables])).rows,
    };
    // Preserve existing order to avoid churning the entire contract for one new field.
    const ordered = <T>(items:T[], existing:T[], key:(row:T)=>string) => {
      const order = new Map(existing.map((r,i)=>[key(r),i]));
      items.sort((a,b)=>(order.get(key(a))??Infinity)-(order.get(key(b))??Infinity));
    };
    ordered(tables,contract.tables,t=>t);
    ordered(snapshot.columns,contract.columns,r=>String(r.table_name)+'.'+r.column_name);
    ordered(snapshot.indexes,contract.indexes,r=>String(r.indexname));
    ordered(snapshot.constraints,contract.constraints,r=>String(r.table_name)+'.'+r.conname);
    if(register) {
      checkPlan(true);
      writeFileSync('lib/production-schema-contract.json', JSON.stringify({productionHost:contract.productionHost,...snapshot},null,1)+'\n');
      console.log('Review and commit the generated migration lock and schema contract.');
    } else {
      checkPlan();
      await assertProductionSchema(db);
      for (const key of ['tables','columns','indexes','constraints','triggers'] as const) {
        if (snapshot[key].length!==contract[key].length)
          throw new Error('Unregistered '+key+' in full-schema.sql; run pnpm db:register');
      }
      console.log('Fresh database verified against schema contract:',tables.length,'tables');
    }
  } finally { await db.close(); }
}
main().catch(error=>{ console.error(error.message); process.exitCode=1; });
