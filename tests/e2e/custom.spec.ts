import { chromium, expect, test } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
test('TC-P1-004/005 custom network precedence and exact-host cosmetic rules',async()=>{
 test.setTimeout(60_000);
 const server=createServer((req,res)=>{res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Cache-Control','no-store');if(req.url==='/page'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><div id="custom">Custom fixture</div><p>Keep</p>');}else res.end('asset');});
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
 const port=(server.address() as AddressInfo).port;
 const extension=resolve('apps/extension/.output/chrome-mv3');const profile=await mkdtemp(join(tmpdir(),'clearweb-custom-'));
 const context=await chromium.launchPersistentContext(profile,{channel:'chromium',headless:true,args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`,'--host-resolver-rules=MAP example.test 127.0.0.1, MAP custom.example.test 127.0.0.1, MAP sub.example.test 127.0.0.1','--no-proxy-server']});
 try{
   const worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker',{timeout:15000});const ui=await context.newPage();await ui.goto(`chrome-extension://${new URL(worker.url()).hostname}/options.html`);
   const send=(m:Record<string,unknown>)=>ui.evaluate(x=>chrome.runtime.sendMessage(x),m);
   const status=await send({type:'GET_STATUS'});let revision=status.revision;
   const mutate=async(m:Record<string,unknown>)=>{const r=await send({...m,requestId:crypto.randomUUID(),expectedRevision:revision});expect(r.ok,JSON.stringify(r)).toBe(true);revision=r.revision;return r.value;};
   const page=await context.newPage();await page.goto(`http://example.test:${port}/page`);
   const fetchAsset=()=>page.evaluate(async(url)=>{try{await fetch(url);return true;}catch{return false;}},`http://custom.example.test:${port}/asset`);
   expect(await fetchAsset()).toBe(true);
   const draft={kind:'network',action:'block',pattern:'||custom.example.test^',initiator:null,confirmGlobal:true,resourceTypes:['xmlhttprequest']};
   const validation=await send({type:'VALIDATE_CUSTOM_RULE',draft:{...draft,confirmGlobal:false}});expect(validation.ok).toBe(false);
   const block=await mutate({type:'ADD_CUSTOM_RULE',draft});expect(await fetchAsset()).toBe(false);
   const allow=await mutate({type:'ADD_CUSTOM_RULE',draft:{...draft,action:'allow'}});expect(await fetchAsset()).toBe(true);
   await mutate({type:'REMOVE_CUSTOM_RULE',id:allow.customRules.find((r:{kind:string;action:string})=>r.kind==='network'&&r.action==='allow').id});expect(await fetchAsset()).toBe(false);
   await mutate({type:'SET_GLOBAL_MODE',mode:'paused'});expect(await fetchAsset()).toBe(true);
   await mutate({type:'SET_GLOBAL_MODE',mode:'enabled'});expect(await fetchAsset()).toBe(false);
   await mutate({type:'REMOVE_CUSTOM_RULE',id:block.customRules[0].id});expect(await fetchAsset()).toBe(true);
   const css=await mutate({type:'ADD_CUSTOM_RULE',draft:{kind:'cosmetic',hostname:'example.test',selector:'#custom'}});
   await expect(page.locator('#custom')).toBeHidden();await expect(page.getByText('Keep')).toBeVisible();
   await page.goto(`http://sub.example.test:${port}/page`);await expect(page.locator('#custom')).toBeVisible();
   await page.goto(`http://example.test:${port}/page`);await expect(page.locator('#custom')).toBeHidden();
   await mutate({type:'REMOVE_CUSTOM_RULE',id:css.customRules[0].id});await expect(page.locator('#custom')).toBeVisible();
 }finally{await context.close();await rm(profile,{recursive:true,force:true});await new Promise<void>(r=>server.close(()=>r()));}
});
