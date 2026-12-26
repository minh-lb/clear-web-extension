import { chromium,expect,test } from '@playwright/test';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve,join } from 'node:path';
import {createServer} from 'node:http';
import type {AddressInfo} from 'node:net';
test('TC-P1-007/008 bounded opt-in procedural and packaged isolated scriptlet fixture',async()=>{
 test.setTimeout(60_000);
 const server=createServer((_req,res)=>{res.setHeader('Content-Type','text/html');res.end('<!doctype html><html class="fixture-ad-lock"><body><div id="sponsored" class="fixture-sponsored">Sponsored fixture</div><div id="benign" class="fixture-sponsored">Legitimate text</div><div id="attr" class="fixture-promo" data-ad-status="fixture-ad">Promo</div><div id="critical" class="fixture-sponsored">Sponsored fixture<form><input></form></div><main id="insert"></main></body></html>');});
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
 const port=(server.address() as AddressInfo).port,profile=await mkdtemp(join(tmpdir(),'clearweb-advanced-')),extension=resolve('apps/extension/.output/chrome-mv3');
 const context=await chromium.launchPersistentContext(profile,{channel:'chromium',headless:true,args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`,'--host-resolver-rules=MAP example.test 127.0.0.1, MAP notexample.test 127.0.0.1','--no-proxy-server']});
 try{
   const worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker',{timeout:15000});
   const ui=await context.newPage();await ui.goto(`chrome-extension://${new URL(worker.url()).hostname}/options.html`);
   const send=(m:Record<string,unknown>)=>ui.evaluate(msg=>chrome.runtime.sendMessage(msg),m);
   const initial=await send({type:'GET_STATUS'});let rev=initial.revision;
   const mutate=async(m:Record<string,unknown>)=>{const r=await send({...m,expectedRevision:rev,requestId:crypto.randomUUID()});expect(r.ok,JSON.stringify(r)).toBe(true);rev=r.revision;};
   const page=await context.newPage(),nav=(host:string)=>page.goto(`http://${host}:${port}/`);
   await nav('example.test');
   await expect(page.locator('#sponsored')).toBeVisible();await expect(page.locator('html')).toHaveClass('fixture-ad-lock');
   await mutate({type:'SET_ADVANCED',enabled:true});
   await expect(page.locator('#sponsored')).toBeHidden();await expect(page.locator('#attr')).toBeHidden();await expect(page.locator('#benign')).toBeVisible();await expect(page.locator('#critical input')).toBeVisible();
   await expect(page.locator('html')).not.toHaveClass('fixture-ad-lock');
   await page.locator('#attr').evaluate(el=>el.setAttribute('data-ad-status','legitimate'));await expect(page.locator('#attr')).toBeVisible();
   await page.locator('#insert').evaluate(el=>{const d=document.createElement('div');d.id='dynamic';d.className='fixture-sponsored';d.textContent='  Sponsored fixture ';el.append(d);});await expect(page.locator('#dynamic')).toBeHidden();
   await mutate({type:'SET_GLOBAL_MODE',mode:'paused'});await expect(page.locator('#sponsored')).toBeVisible();await expect(page.locator('html')).toHaveClass('fixture-ad-lock');
   await mutate({type:'SET_GLOBAL_MODE',mode:'enabled'});await nav('example.test');await expect(page.locator('#sponsored')).toBeHidden();await expect(page.locator('html')).not.toHaveClass('fixture-ad-lock');
   await mutate({type:'SET_SITE_ALLOWLIST',hostname:'example.test',value:true,includeSubdomains:false});await expect(page.locator('#sponsored')).toBeVisible();await expect(page.locator('html')).toHaveClass('fixture-ad-lock');
   await mutate({type:'SET_SITE_ALLOWLIST',hostname:'example.test',value:false,includeSubdomains:false});await nav('notexample.test');await expect(page.locator('#sponsored')).toBeVisible();await expect(page.locator('html')).toHaveClass('fixture-ad-lock');
   await nav('example.test');await expect(page.locator('#sponsored')).toBeHidden();
   await page.locator('#insert').evaluate(el=>{const fragment=document.createDocumentFragment();for(let i=0;i<2100;i++)fragment.append(document.createElement('div'));el.append(fragment);});
   await expect(page.locator('#sponsored')).toBeVisible();
   await expect.poll(async()=>(await send({type:'GET_DIAGNOSTICS'})).value.advancedWarningCount).toBeGreaterThan(0);
 }finally{await context.close();await rm(profile,{recursive:true,force:true});await new Promise<void>(r=>server.close(()=>r()));}
});
