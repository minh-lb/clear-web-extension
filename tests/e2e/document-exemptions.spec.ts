import {chromium,expect,test,type Frame,type Page} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {createServer} from 'node:http';
import type {AddressInfo} from 'node:net';

test('TC-DOCUMENT document exception scope, iframe inheritance, CSS and user precedence',async()=>{
 test.setTimeout(60_000);
 const server=createServer((_req,res)=>{
   res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Cache-Control','no-store');
   res.setHeader('Content-Type','text/html');res.end('<!doctype html><main>Keep</main><div class="ad-slot">Ad</div><div class="quang-cao">VN</div>');
 });
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
 const port=(server.address() as AddressInfo).port,profile=await mkdtemp(join(tmpdir(),'clearweb-docs-')),ext=resolve('apps/extension/.output/chrome-mv3');
 const context=await chromium.launchPersistentContext(profile,{channel:'chromium',headless:true,args:[`--disable-extensions-except=${ext}`,`--load-extension=${ext}`,`--host-resolver-rules=MAP *.example.test 127.0.0.1:${port}, MAP example.test 127.0.0.1:${port}`,'--no-proxy-server']});
 try{
   const worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker',{timeout:15000});
   const ui=await context.newPage();await ui.goto(`chrome-extension://${new URL(worker.url()).hostname}/options.html`);
   const send=(m:Record<string,unknown>)=>ui.evaluate(msg=>chrome.runtime.sendMessage(msg),m);
   const initial=await send({type:'GET_STATUS'});expect(initial.value.matching).toBe(true);let revision=initial.revision;
   const mutate=async(m:Record<string,unknown>)=>{const r=await send({...m,requestId:crypto.randomUUID(),expectedRevision:revision});expect(r.ok,JSON.stringify(r)).toBe(true);revision=r.revision;};
   const page=await context.newPage();
   const asset=(target:Page|Frame,host='tracker.example.test')=>target.evaluate(async(url)=>{try{return (await fetch(url)).ok;}catch{return false;}},`http://${host}/asset`);
   const nav=(path:string)=>page.goto('http://example.test'+path);
   await test.step('Path/query and end anchor exempt only matching top documents',async()=>{
     await nav('/plain');expect(await asset(page)).toBe(false);await expect(page.locator('.ad-slot')).toBeHidden();
     await nav('/exempt/?id=abc');expect(await asset(page)).toBe(true);expect(await asset(page,'ads.example.test')).toBe(true);
     await expect(page.locator('.ad-slot')).toBeVisible();await expect(page.locator('.quang-cao')).toBeVisible();
     await nav('/exempt/?other=abc');expect(await asset(page)).toBe(false);await expect(page.locator('.quang-cao')).toBeHidden();
     await nav('/only/');expect(await asset(page)).toBe(true);await expect(page.locator('.ad-slot')).toBeVisible();
     await nav('/only/?extra=1');expect(await asset(page)).toBe(false);await expect(page.locator('.ad-slot')).toBeHidden();
   });
   await test.step('An exempt child does not exempt its parent or sibling',async()=>{
     await nav('/plain');expect(await asset(page)).toBe(false);
     async function frame(parent:Page|Frame,src:string,name:string){
       await parent.evaluate(({src,name})=>new Promise<void>((resolve,reject)=>{const f=document.createElement('iframe');f.name=name;f.onload=()=>resolve();f.onerror=()=>reject(Error('frame'));f.src=src;document.body.append(f);}),{src,name});
       const found=page.frame({name});if(!found)throw Error('no frame');return found;
     }
     const allowed=await frame(page,'http://exempt.example.test/frame','allowed-frame');
     expect(await asset(allowed)).toBe(true);
     const nested=await frame(allowed,'http://sub.example.test/deep','nested-frame');expect(await asset(nested)).toBe(true);
     const sibling=await frame(page,'http://sub.example.test/plain','sibling-frame');expect(await asset(sibling)).toBe(false);
     expect(await asset(page)).toBe(false);
   });
   await test.step('Explicit user block and cosmetic rule override source exemption',async()=>{
     await mutate({type:'ADD_CUSTOM_RULE',draft:{kind:'network',pattern:'||tracker.example.test^',action:'block',resourceTypes:['xmlhttprequest'],initiator:null,confirmGlobal:true}});
     await mutate({type:'ADD_CUSTOM_RULE',draft:{kind:'cosmetic',hostname:'example.test',selector:'.ad-slot'}});
     await nav('/only/');expect(await asset(page)).toBe(false);await expect(page.locator('.ad-slot')).toBeHidden();await expect(page.locator('.quang-cao')).toBeVisible();
     await mutate({type:'SET_GLOBAL_MODE',mode:'paused'});expect(await asset(page)).toBe(true);await expect(page.locator('.ad-slot')).toBeVisible();
     await mutate({type:'SET_GLOBAL_MODE',mode:'enabled'});
   });
   await mutate({type:'SET_SOURCE_ENABLED',sourceId:'ads',enabled:false});
   await nav('/only/');await expect(page.locator('.quang-cao')).toBeHidden();
 }finally{await context.close();await rm(profile,{recursive:true,force:true});await new Promise<void>(r=>server.close(()=>r()));}
});
