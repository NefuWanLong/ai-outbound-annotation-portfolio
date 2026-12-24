import { test } from 'node:test';
import assert from 'node:assert/strict';
import { POST } from '../app/api/knowledge/route';
import { createSessionToken, SESSION_COOKIE } from '../lib/auth';
import type { Pool } from 'pg';

test('历史请求默认正例；反例新增和编辑校验原因、规则并保存多选', async () => {
  const old = global.__evalPgPool;
  const writes: unknown[][] = [];
  global.__evalPgPool = { query: async (sql: string, args: unknown[]) => {
    if (sql.startsWith('SELECT role')) return {rows:[{role:'admin'}]};
    if (sql.startsWith('SELECT name')) {
      return { rows: ['规则一', '规则二'].filter(n => (args[0] as string[]).includes(n)).map(name => ({name})) };
    }
    writes.push(args);
    return { rows: [{id: 1}] };
  }} as unknown as Pool;
  const post = (fields: object) => POST(new Request('http://localhost/api/knowledge', {
    method: 'POST', headers: { cookie: `${SESSION_COOKIE}=${createSessionToken('test-user')}` },
    body: JSON.stringify({ action: 'create', question: '问', answer: '答', ...fields })
  }));
  try {
    assert.equal((await post({})).status, 200);
    assert.deepEqual(writes[0].slice(4), ['positive', [], '', '', '[]']);
    for (const history of ['文本', null, [null], [{role:'system', content:'错误'}], [{role:'user', content:' '}], [{role:'ai', content:'长'.repeat(8001)}]]) {
      assert.equal((await post({history})).status, 400);
    }
    for (const action of ['create', 'update']) {
      const data = {action, id: 1, caseType: 'negative', errorReason: '原因', ruleNames: ['规则一', '规则二', '规则一']};
      for (const bad of [{ruleNames: []}, {ruleNames: ['不存在']}, {errorReason: ' '}, {answer: ''}, {question: ''}, {caseType: 'other'}]) {
        assert.equal((await post({...data, ...bad})).status, 400);
      }
      assert.equal((await post(data)).status, 200);
      assert.deepEqual(writes.at(-1)?.slice(4,8), ['negative', ['规则一', '规则二'], '原因', '']);
    }
    for (const action of ['create', 'update']) {
      const data = {action, id: 1, caseType: 'positive', correctReason: ' 符合要求 ', ruleNames: ['规则一', '规则二']};
      assert.equal((await post({...data, ruleNames: ['不存在']})).status, 400);
      assert.equal((await post(data)).status, 200);
      assert.deepEqual(writes.at(-1)?.slice(4,8), ['positive', data.ruleNames, '符合要求', '']);
    }
    assert.equal(writes.length, 5);
    assert.equal(writes.at(-1)?.at(-1), null);
    const history = [{role:'ai', content:'请查找'}, {role:'user', content:'没有'}, {role:'user', content:'还是没有'}];
    for (const action of ['create', 'update']) {
      for (const turns of [history, []]) {
        assert.equal((await post({action, id:1, history:turns})).status, 200);
        assert.deepEqual(JSON.parse(String(writes.at(-1)?.at(-1))), turns);
      }
    }
  } finally { global.__evalPgPool = old; }
});
