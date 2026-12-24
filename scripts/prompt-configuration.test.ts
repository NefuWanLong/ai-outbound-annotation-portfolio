import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {PROMPTS,promptDefinition,renderPrompt,validatePrompt} from '../lib/prompt-registry';
import {referenceModule} from '../lib/knowledge-preannotation';
import {extractionInstruction,semanticInstruction} from '../lib/prompt-defaults';
// Baseline frozen at the last commit containing the original inline prompts
// before the registry refactor landed. HEAD now contains the refactored code,
// so it can no longer serve as the byte-identical reference point.
const BASELINE='3c499fe';
const original=(path:string)=>execFileSync('git',['show',`${BASELINE}:${path}`],{encoding:'utf8'});
test('all registry defaults validate and keys are unique',()=>{
 assert.equal(new Set(PROMPTS.map(p=>p.key)).size,PROMPTS.length);
 for(const p of PROMPTS)validatePrompt(p,p.defaultContent);
});
test('single-pass interpolation never interprets inserted values',()=>{
 const d=promptDefinition('annotation.user');
 assert.equal(renderPrompt(d,d.defaultContent,{transcript:'{{transcript}} $&'}),'请标注以下对话：\n\n{{transcript}} $&');
});
test('missing/unknown/empty/oversize templates and missing values are rejected',()=>{
 const d=promptDefinition('annotation.user');
 for(const content of ['', ' ', 'x'.repeat(60001),'hello','{{unknown}}','{{ transcript }}','{{transcript','{{}}'])assert.throws(()=>validatePrompt(d,content));
 assert.throws(()=>renderPrompt(d,d.defaultContent,{}));
 assert.throws(()=>promptDefinition('program.persistence'));
});
test('extraction and semantic defaults remain byte-for-byte identical to original model boundary',()=>{
 assert.equal(extractionInstruction,original('lib/knowledge-extraction.ts').match(/const instruction = `([^`]+)`;/)![1]);
 assert.equal(semanticInstruction,original('lib/knowledge-maintenance.ts').match(/system:'([^']+)',prompt/)![1]);
});
test('annotation system/user defaults match original assembly',()=>{
 const old=original('app/api/task-items/[id]/ai-labels/route.ts');
 const system=old.match(/const system = `([\s\S]*?)`;/)![1].replace('${basePrompt}','BASE').replace('${ruleBlock}','RULES');
 const d=promptDefinition('annotation.system');
 assert.equal(renderPrompt(d,d.defaultContent,{basePrompt:'BASE',ruleBlock:'RULES'}),system);
});
test('dynamic reference render matches original module including JSON and newlines',()=>{
 const refs:any=[{entry:{id:'r',case_type:'negative',question:'q',answer:'a'},score:0.9,reason:'reason'}];
 const d=promptDefinition('knowledge.reference');
 assert.equal(referenceModule('规则',refs,values=>renderPrompt(d,d.defaultContent,values)),referenceModule('规则',refs));
});
