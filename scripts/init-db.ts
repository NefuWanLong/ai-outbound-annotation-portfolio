// Runtime builds and application startup are read-only. Only explicit CLI commands change a schema.
import { Client } from 'pg';
import { migrate } from './run-migrations';
import { assertProductionSchema, requireProductionTarget } from '../lib/production-schema';
import { verifyHistory } from '../lib/migration-state';
import contract from '../lib/production-schema-contract.json';
import { checkPlan } from './migration-plan.cjs';

async function main() {
  const [command,...args] = process.argv.slice(2);
  if (!['init','check','migrate','release'].includes(command) ||
      args.some(a=>!a.startsWith('--record-reviewed=')) ||
      (args.length && !['migrate','release'].includes(command)))
    throw new Error('Invalid command. Use db:init, db:check, db:migrate or db:migrate:production.');
  checkPlan();
  const production = command === 'release';
  const url = production ? requireProductionTarget(process.env.PUBLISH_DATABASE_URL) : process.env.USER_POSTGRESQL_URL;
  if (!url) throw new Error('Missing USER_POSTGRESQL_URL');
  const target = new URL(url);
  if (target.searchParams.has('host') || target.searchParams.has('hostaddr') ||
      (!production && target.hostname === contract.productionHost))
    throw new Error('Invalid database target');
  const local = ['localhost','127.0.0.1','[::1]'].includes(target.hostname);
  const client = new Client({connectionString:url,connectionTimeoutMillis:10000,
    ssl:local ? false : {rejectUnauthorized:false}});
  try {
    await client.connect();
    if (command==='check') {
      await assertProductionSchema(client);
      await verifyHistory(client);
      console.log('Schema and migration history verified (read only)');
    } else {
      const changes = await migrate(client,{ init:command==='init',
        reviewed:args.map(a=>a.slice('--record-reviewed='.length)) });
      console.log(changes.join('\n') || 'Schema verified; no pending migrations');
    }
  } finally { await client.end().catch(()=>{}); }
}
main().catch(error=>{
  const message = error instanceof Error ? error.message : '';
  const safe = /^(Database incompatible:|Explicit verified main|Manual migration required:|Review receipt|Invalid |Missing |Migration |Unregistered migration:)/;
  console.error(safe.test(message) ? message : 'Database migration stopped; check target, permissions and SQL. Code: '+(error.code ?? 'unknown'));
  process.exitCode = 1;
});
