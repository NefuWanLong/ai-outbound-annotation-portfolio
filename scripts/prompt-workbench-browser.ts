// Offline fixture: real React component + real API handlers + disposable PGlite, never production.
import {createServer} from 'node:http';
import {readFileSync,readdirSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {GET,POST} from '../app/api/prompt-configuration/route';
import {createSessionToken} from '../lib/auth';
const {PGlite}=require('/app/node_modules/@electric-sql/pglite');
const {chromium}=require('/app/node_modules/playwright');
const esbuildPath=readdirSync(resolve('node_modules/.pnpm')).find(p=>p.startsWith('esbuild@'))!;
const {buildSync}=require(resolve('node_modules/.pnpm',esbuildPath,'node_modules/esbuild'));
async function main(){
 const db=new PGlite();
 await db.exec("CREATE ROLE anon;CREATE ROLE authenticated;CREATE TABLE vbe44tzkgsjg_custom_tags(id serial PRIMARY KEY,name text,prompt text);CREATE TABLE vbe44tzkgsjg_members(name text,role text);INSERT INTO vbe44tzkgsjg_members VALUES('browser-fixture','admin');");
 await db.exec(readFileSync(resolve('supabase/migrations/20261218000000_prompt_configuration.sql'),'utf8'));
 const client={query:(sql:string,args:unknown[]=[])=>db.query(sql,args),release:()=>{}};global.__evalPgPool={...client,connect:async()=>client} as any;
 process.env.AUTH_SECRET='offline-browser-fixture-only';
 const cookie=`eval_anno_session=${createSessionToken('browser-fixture')}`;
 const bundle=buildSync({stdin:{contents:"import React from 'react';import {createRoot} from 'react-dom/client';import Workbench from './app/admin/rules/PromptWorkbench';createRoot(document.getElementById('root')).render(<Workbench/>);",resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,jsx:'automatic',platform:'browser'}).outputFiles[0].text;
 const cssDir=resolve('.next-prompt-workbench-verify/static/css');
 const css=readdirSync(cssDir).filter(f=>f.endsWith('.css')).map(f=>readFileSync(resolve(cssDir,f),'utf8')).join('\n');
 const server=createServer(async(req,res)=>{try{
  if(req.url?.startsWith('/api/prompt-configuration')){let body='';for await(const chunk of req)body+=chunk;const request=new Request(`http://fixture.invalid${req.url}`,{method:req.method,headers:{cookie,'Content-Type':'application/json'},...(req.method==='POST'?{body}:{})});const response=await(req.method==='POST'?POST:GET)(request);console.log('fixture API',req.method,req.url,response.status,body);res.writeHead(response.status,{'Content-Type':'application/json'});res.end(await response.text());}
  else if(req.url==='/bundle.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle);}
  else {res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset="utf-8"><title>OFFLINE FIXTURE — not production</title><style>'+css+'</style><style>body{font-family:Arial,sans-serif;margin:16px;font-size:14px;line-height:24px}p{min-height:24px}*{box-sizing:border-box}textarea{max-width:100%;width:100%;height:260px}pre{white-space:pre-wrap;overflow-wrap:anywhere;line-height:24px;min-height:24px}button{padding:8px;margin:3px}aside{min-width:0}section{max-width:1400px;margin:auto}</style><h1>OFFLINE FIXTURE — 非生产</h1><div id="root"></div><script src="/bundle.js"></script>');}
 }catch{res.statusCode=500;res.end('fixture failure');}});
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const port=(server.address() as any).port;
 const browser=await chromium.launch({args:['--no-sandbox']});
 try{
 const page=await browser.newPage();page.on('pageerror',(e:Error)=>console.log('browser error',e.message));page.on('console',(m:any)=>console.log('browser console',m.text()));await page.goto(`http://127.0.0.1:${port}`);
 for(const title of ['知识提取','Prompt优化','AI预标注']){await page.getByRole('tab',{name:title,exact:true}).click();await page.waitForFunction((t:string)=>{const el=[...document.querySelectorAll('[role="tab"]')].find(x=>x.textContent===t);return el?.getAttribute('aria-selected')==='true';},title);console.log('tab ok',title);}
 await page.getByRole('button',{name:/任务与规则包装/}).click();
 await page.getByRole('tab',{name:'预标注User模板',exact:true}).click();
 async function fillPrompt(text:string){const input=page.getByLabel('Prompt内容');await input.evaluate((el:HTMLTextAreaElement,value:string)=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));},text);}
 await fillPrompt('missing variable');await page.getByRole('button',{name:'示例预览',exact:true}).click();await page.getByRole('status').filter({hasText:'缺少必要变量'}).waitFor().catch(async(e:Error)=>{console.log(await page.evaluate(()=>({body:document.body.outerHTML.slice(-2000),style:getComputedStyle(document.body).cssText,display:getComputedStyle(document.body).display,rect:document.body.getBoundingClientRect().toJSON()})));throw e;});
 await fillPrompt('fixture {{transcript}}');await page.getByRole('button',{name:'保存修改',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'确认',exact:true}).click();await page.getByText('已创建新版本',{exact:true}).waitFor();
 await page.getByRole('button',{name:'示例预览',exact:true}).click();await page.getByText(/fixture 【示例变量：transcript】/).waitFor();
 await page.getByRole('button',{name:'恢复默认',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'确认',exact:true}).click();await page.waitForFunction(()=>document.querySelector('textarea')?.value.startsWith('请标注以下对话'));
 await page.getByRole('button',{name:'历史版本',exact:true}).click();await page.getByRole('button',{name:'回滚为新版本',exact:true}).first().waitFor();await page.getByRole('button',{name:'回滚为新版本',exact:true}).last().click();await page.getByRole('dialog').getByRole('button',{name:'确认',exact:true}).click();await page.waitForFunction(()=>document.querySelector('textarea')?.value==='fixture {{transcript}}',null,{timeout:5000}).catch(async(e:Error)=>{console.log('rollback DOM',await page.locator('textarea').inputValue());throw e;});
 console.log('fixture rollback complete');
 const measurements=[];for(const width of [1440,1024,768,390]){const responsivePage=await browser.newPage({viewport:{width,height:1000}});responsivePage.on('pageerror',(e:Error)=>console.log('pageerror@'+width,e.message));await responsivePage.goto(`http://127.0.0.1:${port}`);await responsivePage.waitForFunction(()=>document.querySelector('textarea')!=null,null,{timeout:8000}).catch(async()=>{console.log('diag@'+width,await responsivePage.evaluate(()=>({tabs:document.querySelectorAll('[role=tab]').length,status:[...document.querySelectorAll('[role=status]')].map(e=>e.textContent),navBtns:document.querySelectorAll('nav button').length,bodyLen:document.body.innerHTML.length})));throw new Error('textarea not ready at '+width);});await responsivePage.getByRole('button',{name:/任务与规则包装/}).dispatchEvent('click');await responsivePage.waitForTimeout(600);console.log('subtabs@'+width,await responsivePage.evaluate(()=>({dialogs:document.querySelectorAll('[role=dialog]').length,status:[...document.querySelectorAll('[role=status]')].map(e=>e.textContent),tabs:[...document.querySelectorAll('[role=tab]')].map(e=>e.textContent),selectedNode:document.querySelector('nav button.border-purple-300')?.textContent?.slice(0,10)})));await responsivePage.getByRole('tab',{name:'预标注User模板',exact:true}).dispatchEvent('click');console.log('geometry start',width);const geometry=await responsivePage.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth,columns:getComputedStyle(document.querySelector('.grid')!).gridTemplateColumns}));console.log('geometry end',width,geometry);assert.equal(geometry.overflow,false);assert.equal(geometry.columns.split(' ').length,width>=1280?2:1);measurements.push({width,...geometry});await responsivePage.close();}
 console.log(JSON.stringify({fixture:'real component + API + disposable offline PostgreSQL; not production',checks:['3 tabs','variable validation','save','sample preview','restore default','history','rollback'],measurements}));
 }finally{await browser.close();server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));delete global.__evalPgPool;await db.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
