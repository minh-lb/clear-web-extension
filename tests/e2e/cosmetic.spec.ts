import { chromium, expect, test } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

test('TC-COS-001/002/003: gated style, source changes, SPA and site pause',async()=>{
 test.setTimeout(60_000);
 const server=createServer((_req,res)=>{res.setHeader('Content-Type','text/html');res.end('<!doctype html><main>Keep</main><div class="ad-slot">Ad fixture</div><div class="quang-cao">VN fixture</div><div class="guard-generic">Generic</div><div class="guard-specific">Specific</div><form id="legitimate"><input></form>');});
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
 const port=(server.address() as AddressInfo).port;
 const profile=await mkdtemp(join(tmpdir(),'clearweb-css-'));
 const extension=resolve('apps/extension/.output/chrome-mv3');
 const context=await chromium.launchPersistentContext(profile,{channel:'chromium',headless:true,args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`,'--host-resolver-rules=MAP *.example.test 127.0.0.1, MAP example.test 127.0.0.1, MAP notexample.test 127.0.0.1','--no-proxy-server']});
 try{
   const worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker',{timeout:15000});
   const ui=await context.newPage();await ui.goto(`chrome-extension://${new URL(worker.url()).hostname}/options.html`);
   const send=(m:Record<string,unknown>)=>ui.evaluate(msg=>chrome.runtime.sendMessage(msg),m);
   const status=await send({type:'GET_STATUS'});expect(status.ok).toBe(true);
   let revision=status.revision;
   async function mutate(m:Record<string,unknown>){const r=await send({...m,requestId:crypto.randomUUID(),expectedRevision:revision});expect(r.ok,JSON.stringify(r)).toBe(true);revision=r.revision;}
   const page=await context.newPage(), nav=(host:string)=>page.goto(`http://${host}:${port}/`);
   await nav('example.test');
   await expect(page.locator('.ad-slot')).toBeHidden();await expect(page.locator('.quang-cao')).toBeHidden();
   await expect(page.getByText('Keep')).toBeVisible();await expect(page.locator('#legitimate input')).toBeVisible();
   await page.evaluate(()=>{history.pushState({},'','/spa');const d=document.createElement('div');d.id='spa-ad';d.className='ad-slot';d.textContent='Inserted';document.body.append(d);});
   await expect(page.locator('#spa-ad')).toBeHidden();await expect(page.locator('style[data-clearweb-owned]')).toHaveCount(1);
   await mutate({type:'SET_SOURCE_ENABLED',sourceId:'ads',enabled:false});
   await expect(page.locator('.ad-slot').first()).toBeVisible();await expect(page.locator('.quang-cao')).toBeHidden();
   await mutate({type:'SET_SOURCE_ENABLED',sourceId:'ads',enabled:true});
   await expect(page.locator('.ad-slot').first()).toBeHidden();
   await mutate({type:'SET_GLOBAL_MODE',mode:'paused'});
   await expect(page.locator('.ad-slot').first()).toBeVisible();await expect(page.locator('style[data-clearweb-owned]')).toHaveCount(0);
   await mutate({type:'SET_GLOBAL_MODE',mode:'enabled'});
   await expect(page.locator('.ad-slot').first()).toBeHidden();
   await mutate({type:'SET_SITE_ALLOWLIST',hostname:'example.test',value:true,includeSubdomains:false});
   await expect(page.locator('.ad-slot').first()).toBeVisible();await nav('example.test');await expect(page.locator('.quang-cao')).toBeVisible();
   await mutate({type:'SET_SITE_ALLOWLIST',hostname:'example.test',value:false,includeSubdomains:false});
   await expect(page.locator('.ad-slot')).toBeHidden();await nav('notexample.test');
   await expect(page.locator('.ad-slot')).toBeVisible();await expect(page.locator('.quang-cao')).toBeVisible();
   await nav('guard.example.test');await expect(page.locator('.guard-generic')).toBeVisible();await expect(page.locator('.guard-specific')).toBeHidden();
   await nav('guarded.example.test');await expect(page.locator('.guard-generic')).toBeVisible();
   await mutate({type:'SET_SOURCE_ENABLED',sourceId:'vn',enabled:false});await expect(page.locator('.guard-generic')).toBeHidden();
 }finally{await context.close();await rm(profile,{recursive:true,force:true});await new Promise<void>(r=>server.close(()=>r()));}
});
