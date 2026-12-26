import { chromium,expect,test } from '@playwright/test';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve,join } from 'node:path';
import {createServer} from 'node:http';
import type {AddressInfo} from 'node:net';
test('TC-P1-001/003 opt-in HTTPS fixture refresh changes independent dynamic rules',async()=>{
 test.setTimeout(90_000);
 const server=createServer((_req,res)=>{res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Cache-Control','no-store');res.end('fixture');});
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
 const port=(server.address() as AddressInfo).port,profile=await mkdtemp(join(tmpdir(),'clearweb-supplemental-')),extension=resolve('apps/extension/.output/chrome-mv3');
 const context=await chromium.launchPersistentContext(profile,{channel:'chromium',headless:true,args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`,'--host-resolver-rules=MAP example.test 127.0.0.1, MAP supplemental.example.test 127.0.0.1','--no-proxy-server']});
 try{
   const worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker',{timeout:15000});const ui=await context.newPage();await ui.goto(`chrome-extension://${new URL(worker.url()).hostname}/options.html`);
   const send=(m:Record<string,unknown>)=>ui.evaluate(msg=>chrome.runtime.sendMessage(msg),m);
   const init=await send({type:'GET_STATUS'});let rev=init.revision;
   expect(init.value.settings.supplemental.enabled).toBe(false);
   const mutate=async(m:Record<string,unknown>)=>{const r=await send({...m,expectedRevision:rev,requestId:crypto.randomUUID()});expect(r.ok,JSON.stringify(r)).toBe(true);rev=r.revision;return r.value;};
   const refused=await send({type:'REFRESH_SUPPLEMENTAL',expectedRevision:rev,requestId:crypto.randomUUID()});expect(refused.ok).toBe(false);
   const page=await context.newPage();await page.goto(`http://example.test:${port}/`);
   const asset=()=>page.evaluate(async(url)=>{try{await fetch(url);return true;}catch{return false;}},`http://supplemental.example.test:${port}/test`);
   expect(await asset()).toBe(true);
   await mutate({type:'SET_SUPPLEMENTAL_ENABLED',enabled:true});
   const downloaded=await mutate({type:'REFRESH_SUPPLEMENTAL'});expect(downloaded.supplemental.status).toBe('ready');expect(downloaded.supplemental.rules.length).toBeGreaterThan(0);
   expect(await asset()).toBe(false);
   await mutate({type:'SET_GLOBAL_MODE',mode:'paused'});expect(await asset()).toBe(true);
   await mutate({type:'SET_GLOBAL_MODE',mode:'enabled'});expect(await asset()).toBe(false);
   await mutate({type:'SET_SUPPLEMENTAL_ENABLED',enabled:false});expect(await asset()).toBe(true);
   const final=await send({type:'GET_STATUS'});expect(final.value.actual.enabledRulesets).toEqual(['ads-core','ads-optional','privacy-core','vn-core']);expect(final.value.settings.supplemental.rules.length).toBeGreaterThan(0);
 }finally{await context.close();await rm(profile,{recursive:true,force:true});await new Promise<void>(r=>server.close(()=>r()));}
});
