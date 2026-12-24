import {test} from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import KnowledgeExtraction from '../app/_components/knowledge-extraction';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {extractionDisplay as display, type DisplayRecord} from '../app/_components/extraction-display';
test('真实组件默认收起全部规则，保留新轮与断点回调及结果来源',()=>{
 const html=renderToStaticMarkup(React.createElement(KnowledgeExtraction,{taskId:1}));
 assert.equal((html.match(/<details/g)||[]).length,6);assert.doesNotMatch(html,/<details[^>]*\sopen/);
 for(const text of ['正例来源','反例来源','分批提取','分类归并','智能去重','自动入库','42000','80000','共享归并阶段','overflow-x-auto'])assert.ok(html.includes(text),text);
 const source=readFileSync(new URL('../app/_components/knowledge-extraction.tsx',import.meta.url),'utf8');
 assert.match(source,/act\('start'\)/);assert.match(source,/act\('retry',record.id\)/);assert.match(source,/ingest\(record.id\)/);assert.match(source,/展开全部原始来源/);
});
const base:DisplayRecord={status:'pending',completedBatches:0,batchCount:3};
test('初始与部分批次仅使用真实计数',()=>{assert.equal(display(null,false,'',null).batch,'waiting');const d=display({...base,completedBatches:1},false,'',null);assert.equal(d.batchText,'1/3 批次');assert.equal(d.merge,'waiting');});
test('共享归并无计数不猜，有计数仅处理步数',()=>{const r={...base,completedBatches:3};assert.equal(display(r,false,'',null).mergeText,'处理中（暂无独立进度）');assert.equal(display({...r,mergeProgress:{completed:2,total:8}},false,'',null).mergeText,'2/8 处理步数');});
test('失败定位批次或共享归并，网络失败不冒充业务失败',()=>{assert.equal(display({...base,status:'failed'},false,'',null).batch,'failed');assert.equal(display({...base,status:'failed',completedBatches:3},false,'',null).merge,'failed');assert.notEqual(display(base,false,'network',null).batch,'failed');});
test('入库处理中失败与历史完成保留提炼成功',()=>{const r={...base,status:'completed',completedBatches:3};assert.equal(display(r,true,'',null).ingestion,'active');const failed=display({...r,ingestionStatus:'failed'},false,'error',null);assert.equal(failed.ingestion,'failed');assert.equal(failed.merge,'completed');assert.equal(display({...r,ingestionStatus:'completed'},false,'',[]).ingestion,'completed');assert.equal(display(r,false,'network',null).ingestion,'waiting');assert.equal(display(r,false,'',[{outcome:'failed'}]).resultCount,1);});
