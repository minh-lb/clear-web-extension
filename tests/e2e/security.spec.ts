import {chromium,expect,test} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from 'node:http';
import type {AddressInfo} from 'node:net';
test('TC-SEC fixture: no app-context external egress and page cannot mutate extension',async()=>{
 const server=createServer((_req,res)=>{res.setHeader('Content-Type','text/html');res.end('<!doctype html><main>Normal fixture</main>');});
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const port=(server.address() as AddressInfo).port;
 const path=resolve('apps/extension/.output/chrome-mv3'),profile=await mkdtemp(join(tmpdir(),'clearweb-sec-'));
 const context=await chromium.launchPersistentContext(profile,{channel:'chromium',headless:true,args:[`--disable-extensions-except=${path}`,`--load-extension=${path}`,'--host-resolver-rules=MAP example.test 127.0.0.1','--no-proxy-server']});
 const external:string[]=[];
 context.on('request',r=>{const u=new URL(r.url());if(['http:','https:'].includes(u.protocol)&&u.hostname!=='example.test')external.push(r.url());});
 try{
   const worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker',{timeout:15000});
   const id=new URL(worker.url()).hostname;
   const ui=await context.newPage();await ui.goto(`chrome-extension://${id}/options.html`);
   const status=await ui.evaluate(()=>chrome.runtime.sendMessage({type:'GET_STATUS'}));
   expect(status.ok).toBe(true);expect(status.value.settings.supplemental.enabled).toBe(false);
   const page=await context.newPage();await page.goto(`http://example.test:${port}/`);
   const attempt=await page.evaluate(async(extensionId)=>{
     try{const api=window.chrome?.runtime;if(!api?.sendMessage)return false;const r=await api.sendMessage(extensionId,{type:'SET_GLOBAL_MODE',mode:'paused',requestId:'attacker',expectedRevision:0});return r?.ok===true;}catch{return false;}
   },id);expect(attempt).toBe(false);
   const after=await ui.evaluate(()=>chrome.runtime.sendMessage({type:'GET_STATUS'}));expect(after.revision).toBe(status.revision);expect(after.value.settings.protectionMode).toBe('enabled');
   expect(external).toEqual([]);
 }finally{await context.close();await rm(profile,{recursive:true,force:true});await new Promise<void>(r=>server.close(()=>r()));}
});
