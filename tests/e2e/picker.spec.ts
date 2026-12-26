import { chromium,expect,test } from '@playwright/test';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve,join } from 'node:path';
import {createServer} from 'node:http';
import type {AddressInfo} from 'node:net';
test('TC-P1-006 element picker cancel, preview, explicit confirmation and navigation invalidation',async()=>{
 test.setTimeout(60_000);
 const server=createServer((_req,res)=>{res.setHeader('Content-Type','text/html');res.end('<!doctype html><div id="pick-target" style="padding:30px;margin:20px">Selectable fixture</div><form><input id="secret" type="password"></form>');});
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
 const port=(server.address() as AddressInfo).port,profile=await mkdtemp(join(tmpdir(),'clearweb-picker-')),extension=resolve('apps/extension/.output/chrome-mv3');
 const context=await chromium.launchPersistentContext(profile,{channel:'chromium',headless:true,args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`,'--host-resolver-rules=MAP example.test 127.0.0.1','--no-proxy-server']});
 try{
   const worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker',{timeout:15000});
   const options=await context.newPage();await options.goto(`chrome-extension://${new URL(worker.url()).hostname}/options.html`);
   const send=(m:Record<string,unknown>)=>options.evaluate(msg=>chrome.runtime.sendMessage(msg),m);
   const page=await context.newPage();await page.goto(`http://example.test:${port}/page`);
   const tabId=await options.evaluate(async(url)=>(await chrome.tabs.query({})).find(t=>t.url===url)?.id,page.url());
   expect(tabId).toBeDefined();
   const initial=await send({type:'GET_STATUS'});expect(initial.ok).toBe(true);
   const start=async()=>{const r=await send({type:'START_PICKER',tabId});expect(r.ok,JSON.stringify(r)).toBe(true);return r.value.token as string;};
   await start();await page.locator('#pick-target').hover();await expect(page.locator('[data-clearweb-picker]')).toBeVisible();
   await page.keyboard.press('Escape');await expect(page.locator('[data-clearweb-picker]')).toHaveCount(0);
   await expect.poll(async()=>(await send({type:'GET_PICKER',tabId})).value).toBeNull();
   expect((await send({type:'GET_STATUS'})).value.settings.customRules).toHaveLength(0);
   const token=await start();await page.locator('#pick-target').click();
   await expect.poll(async()=>(await send({type:'GET_PICKER',tabId})).value?.candidate?.selector).toBe('#pick-target');
   await expect(page.locator('#pick-target')).toBeVisible();expect((await send({type:'GET_STATUS'})).value.settings.customRules).toHaveLength(0);
   const result=await send({type:'CONFIRM_PICKER',tabId,token,requestId:crypto.randomUUID(),expectedRevision:initial.revision});
   expect(result.ok,JSON.stringify(result)).toBe(true);await expect(page.locator('#pick-target')).toBeHidden();await expect(page.locator('#secret')).toBeVisible();
   expect((await send({type:'GET_PICKER',tabId})).value).toBeNull();
   const token2=await start();await page.reload();
   const stale=await send({type:'CONFIRM_PICKER',tabId,token:token2,requestId:crypto.randomUUID(),expectedRevision:result.revision});
   expect(stale.ok).toBe(false);
 }finally{await context.close();await rm(profile,{recursive:true,force:true});await new Promise<void>(r=>server.close(()=>r()));}
});
