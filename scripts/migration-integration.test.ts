import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes,createHash } from 'node:crypto';
import { Client } from 'pg';
import { migrate } from './run-migrations';
import { checkPlan,plan } from './migration-plan.cjs';
import { ledger,verifyHistory } from '../lib/migration-state';
import { assertProductionSchema } from '../lib/production-schema';

test('isolated local PostgreSQL: bootstrap, adopt, upgrade, concurrency, rollback and drift',async t=>{
  if(!process.env.MIGRATION_TEST_URL) return t.skip('set MIGRATION_TEST_URL for a disposable local database');
  const url = new URL(process.env.MIGRATION_TEST_URL);
  assert.equal(url.hostname,'127.0.0.1');
  assert.ok([...url.searchParams.keys()].every(k=>k==='sslmode'));
  const admin = new Client({connectionString:url.href});
  await admin.connect();
  const name='migration_test_'+randomBytes(8).toString('hex');
  const clients:Client[]=[];
  t.after(async()=>{
    for(const c of clients) await c.end();
    await admin.query('DROP DATABASE IF EXISTS '+name);
    await admin.end();
  });
  await admin.query('CREATE DATABASE '+name);
  url.pathname='/'+name;
  for(let i=0;i<2;i++){
    const c=new Client({connectionString:url.href});
    await c.connect();
    clients.push(c);
  }
  const [c,other]=clients;
  await migrate(c,{init:true});
  await assertProductionSchema(c);
  await assert.rejects(migrate(c,{init:true}),/empty project/);
  await c.query('DROP TABLE '+ledger);
  const table='vbe44tzkgsjg_knowledge_annotation_requests';
  await c.query('ALTER TABLE '+table+' DROP COLUMN execution_deadline');
  await assert.rejects(migrate(c),/execution_deadline/);
  assert.equal((await c.query('SELECT to_regclass($1) AS x',[ledger])).rows[0].x,null);
  const files=checkPlan();
  const repair=files.find((f:{file:string})=>f.file.endsWith('_annotation_execution_lifecycle.sql'));
  assert.ok(repair);
  await c.query(repair.sql); // already reviewed and applied separately in this scenario
  await migrate(c);
  const original=await c.query('SELECT * FROM '+ledger);
  assert.deepEqual(await migrate(c),[]);
  assert.deepEqual((await c.query('SELECT * FROM '+ledger)).rows,original.rows);
  const next=(n:number,sql:string)=>({file:'2099010100000'+n+'_test.sql',sql,sha256:createHash('sha256').update(sql).digest('hex')});
  const add=next(1,'ALTER TABLE vbe44tzkgsjg_sessions ADD COLUMN IF NOT EXISTS migtest integer;');
  const upgraded=[...files,add];
  const unsafe=[...upgraded,next(2,'DROP TABLE vbe44tzkgsjg_sessions;')];
  await assert.rejects(migrate(c,{files:unsafe,plan:plan(unsafe)}),/Manual migration/);
  const column="SELECT 1 FROM information_schema.columns WHERE table_name='vbe44tzkgsjg_sessions' AND column_name='migtest'";
  assert.equal((await c.query(column)).rowCount,0);
  const results=await Promise.all([c,other].map(db=>migrate(db,{files:upgraded,plan:plan(upgraded)})));
  assert.equal(results.flat().length,1);
  await verifyHistory(c,plan(upgraded));
  await c.query('ALTER TABLE vbe44tzkgsjg_sessions DROP COLUMN migtest');
  await assert.rejects(verifyHistory(c,plan(upgraded)),/migtest/);
});
