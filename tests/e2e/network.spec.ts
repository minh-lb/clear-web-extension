import { chromium, expect, test, type Page } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

test('TC-NET/STATE: native DNR fixture, source toggle, guard and exact/suffix top-frame rules',async()=>{
 test.setTimeout(60_000);
 const server=createServer((req,res)=>{
   res.setHeader('Access-Control-Allow-Origin','*');
   res.setHeader('Cache-Control','no-store');
   if(req.url?.startsWith('/page')){res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>fixture</title><p>Benign content</p><div class="ad-slot">Ad fixture</div><div class="quang-cao">VN fixture</div>');}
   else{res.setHeader('Content-Type','application/javascript');res.end('window.fixtureScriptLoaded = true;');}
 });
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
 const port=(server.address() as AddressInfo).port;
 const profile=await mkdtemp(join(tmpdir(),'clearweb-dnr-'));
 const path=resolve('apps/extension/.output/chrome-mv3');
 const launch=()=>chromium.launchPersistentContext(profile,{channel:'chromium',headless:true,args:[
   `--disable-extensions-except=${path}`,`--load-extension=${path}`,'--host-resolver-rules=MAP *.example.test 127.0.0.1, MAP example.test 127.0.0.1, MAP notexample.test 127.0.0.1','--no-proxy-server'
 ]});
 let context:Awaited<ReturnType<typeof launch>>|undefined;
 try{
   context=await launch();
   const worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker',{timeout:15000});
   const id=new URL(worker.url()).hostname;
   const popup=await context.newPage();await popup.goto(`chrome-extension://${id}/options.html`);
   const request=async (target:Page,message:Record<string,unknown>)=>target.evaluate(m=>chrome.runtime.sendMessage(m),message);
   const status=await request(popup,{type:'GET_STATUS'});
   expect(status.ok).toBe(true);expect(status.value.matching).toBe(true);
   expect(status.value.sourceMode).toBe('synthetic-fixture');
   let revision=status.revision;
   const mutate=async (target:Page,m:Record<string,unknown>)=>{
     const result=await request(target,{...m,expectedRevision:revision,requestId:crypto.randomUUID()});
     expect(result.ok,JSON.stringify(result)).toBe(true);revision=result.revision;
   };
   const web=await context.newPage();
   const nav=(host:string)=>web.goto(`http://${host}:${port}/page`);
   const fetchResource=(host:string)=>web.evaluate(async(url)=>{try{await fetch(url);return true;}catch{return false;}},`http://${host}:${port}/asset.js`);
   const allowedScript=(name='legitimate.js')=>web.evaluate(url=>new Promise<boolean>(resolve=>{
     const script=document.createElement('script');script.src=url;script.onload=()=>resolve(true);script.onerror=()=>resolve(false);document.head.append(script);
   }),`http://ads.example.test:${port}/${name}`);
   await nav('example.test');
   expect(await fetchResource('ads.example.test')).toBe(false);
   expect(await fetchResource('notads.example.test')).toBe(true);
   expect(status.value.actual.enabledRulesets).toContain('ads-optional');
   expect(await fetchResource('z-extra.example.test')).toBe(false);
   await mutate(popup,{type:'SET_SOURCE_ENABLED',sourceId:'ads',enabled:false});
   expect(await fetchResource('z-extra.example.test')).toBe(true);
   expect(await fetchResource('ads.example.test')).toBe(true);
   await mutate(popup,{type:'SET_SOURCE_ENABLED',sourceId:'ads',enabled:true});
   expect(await fetchResource('z-extra.example.test')).toBe(false);
   expect(await fetchResource('ads.example.test')).toBe(false);
   expect(await allowedScript()).toBe(true);
   expect(await allowedScript('wildcard.js')).toBe(true);
   expect(await fetchResource('tracker.example.test')).toBe(false);
   await test.step('All eight source selections match native network and cosmetic ownership',async()=>{
     const sources=[['ads','ads.example.test','.ad-slot'],['privacy','tracker.example.test',null],['vn','quangcao.example.test','.quang-cao']] as const;
     for(let mask=0;mask<8;mask++){
       for(const [i,[sourceId]] of sources.entries())await mutate(popup,{type:'SET_SOURCE_ENABLED',sourceId,enabled:Boolean(mask&(1<<i))});
       const current=await request(popup,{type:'GET_STATUS'});
       const expected=sources.flatMap(([id],i)=>mask&(1<<i)?[id+'-core',...(id==='ads'?['ads-optional']:[])]:[]).sort();
       expect(current.value.actual.enabledRulesets).toEqual(expected);
       for(const [i,[,host,selector]] of sources.entries()){
         const active=Boolean(mask&(1<<i));
         expect(await fetchResource(host)).toBe(!active);
         if(selector)await expect(web.locator(selector))[active?'toBeHidden':'toBeVisible']();
       }
       expect(await fetchResource('z-extra.example.test')).toBe(!(mask&1));
       expect(await fetchResource('notads.example.test')).toBe(true);
     }
   });
   await mutate(popup,{type:'SET_SOURCE_ENABLED',sourceId:'privacy',enabled:false});
   expect(await fetchResource('tracker.example.test')).toBe(true);
   expect(await fetchResource('ads.example.test')).toBe(false);
   await mutate(popup,{type:'SET_GLOBAL_MODE',mode:'paused'});
   expect(await fetchResource('ads.example.test')).toBe(true);
   expect(await fetchResource('z-extra.example.test')).toBe(true);
   await mutate(popup,{type:'SET_GLOBAL_MODE',mode:'enabled'});
   expect(await fetchResource('ads.example.test')).toBe(false);
   await mutate(popup,{type:'SET_SITE_ALLOWLIST',hostname:'example.test',value:true,includeSubdomains:false});
   await nav('example.test');expect(await fetchResource('ads.example.test')).toBe(true);
   await nav('sub.example.test');expect(await fetchResource('ads.example.test')).toBe(false);
   await mutate(popup,{type:'SET_SITE_ALLOWLIST',hostname:'example.test',value:true,includeSubdomains:true});
   await nav('sub.example.test');expect(await fetchResource('ads.example.test')).toBe(true);
   await nav('notexample.test');expect(await fetchResource('ads.example.test')).toBe(false);expect(await allowedScript('wildcard.js')).toBe(false);
   await mutate(popup,{type:'SET_SITE_ALLOWLIST',hostname:'example.test',value:false,includeSubdomains:false});
   await nav('example.test');expect(await fetchResource('ads.example.test')).toBe(false);
   await mutate(popup,{type:'SET_GLOBAL_MODE',mode:'paused'});
   await context.close();context=await launch();
   const worker2=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker',{timeout:15000});
   const popup2=await context.newPage();await popup2.goto(`chrome-extension://${new URL(worker2.url()).hostname}/options.html`);
   const after=await request(popup2,{type:'GET_STATUS'});
   expect(after.ok).toBe(true);expect(after.revision).toBe(revision);
   expect(after.value.settings.protectionMode).toBe('paused');expect(after.value.matching).toBe(true);
   const web2=await context.newPage();await web2.goto(`http://example.test:${port}/page`);
   expect(await web2.evaluate(async(url)=>{try{await fetch(url);return true;}catch{return false;}},`http://ads.example.test:${port}/asset.js`)).toBe(true);
 }finally{await context?.close();await rm(profile,{recursive:true,force:true});await new Promise<void>(r=>server.close(()=>r()));}
});
