import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PROMPTS,promptDefinition,renderPrompt} from '../lib/prompt-registry';
import {buildRequestPreview,plainPreview} from '../lib/prompt-request-preview';
const saved=PROMPTS.map(p=>({key:p.key,content:p.defaultContent,version:7}));
const render=(key:string,values:Record<string,string>={})=>renderPrompt(promptDefinition(key),saved.find(p=>p.key===key)!.content,values);
const rules=[{name:'已保存规则',description:'描述',prompt:'权威判定要点'}];
test('default preview needs no conversation, uses saved rules and exposes every request separately',()=>{
 const p=buildRequestPreview(saved,rules,render);
 assert.equal(p.modelCallsMade,0);
 assert.deepEqual(p.calls.map(c=>c.id),['annotation','ranking','extraction','merge','semantic','optimization']);
 assert.match(p.calls[0].messages[0].text,/权威判定要点/);
 assert.match(p.calls[0].messages[1].text,/动态占位：待标注对话/);
 assert.match(p.calls[0].messages[0].text,/经评分、阈值及预算筛选/);
 for(const c of p.calls){assert.deepEqual(c.messages.map(m=>m.role),['system','user']);assert.ok(c.messages[0].sources.some(s=>s.kind==='prompt'));}
 assert.ok(!JSON.stringify(p).includes('"score":'));
});
test('caller templates preserve actual payload keys without invented evidence',()=>{
 const p=buildRequestPreview(saved,rules,render);
 for(const [id,keys] of [['merge',['phase','scope','groups']],['semantic',['incoming','candidates']],['optimization',['rule','evidence','contexts']]] as const){
 const payload=JSON.parse(p.calls.find(c=>c.id===id)!.messages[1].text);
 assert.deepEqual(Object.keys(payload),keys);
 }
 assert.equal(p.calls.find(c=>c.id==='merge')!.messages[0].text,render('knowledge.extract.system'));
});
test('advanced ranking requests pass through exactly and plain copy excludes metadata',()=>{
 const p=buildRequestPreview(saved,rules,render,'真实对话',['真实批次1','真实批次2']);
 assert.equal(p.calls.filter(c=>c.id.startsWith('ranking')).length,2);
 assert.equal(p.calls[1].messages[1].text,'真实批次1');
 assert.equal(plainPreview(p.calls[1]),render('knowledge.rank.system')+'\n\n真实批次1');
 assert.ok(!plainPreview(p.calls[1]).includes('· v7'));
 assert.equal(buildRequestPreview(saved,[],render,'对话',[]).calls.some(c=>c.id.startsWith('ranking')),false);
});
