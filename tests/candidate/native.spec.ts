import {chromium,expect,test,type Page} from '@playwright/test';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {createServer} from 'node:http';
import type {AddressInfo} from 'node:net';

test('Pinned local candidate: real native rule groups, quota, blocking, cosmetic and pause',async()=>{
 test.setTimeout(120_000);
 const root=process.env.CLEARWEB_CANDIDATE_DIR;if(!root)throw Error('local candidate directory required');
 const extension=resolve(root,'extension');
 const registry=JSON.parse(await readFile(join(extension,'rules/source-registry.json'),'utf8'));
 expect(registry.mode).toBe('local-candidate');expect(registry.sources.length).toBe(3);
 const coreSum=registry.sources.reduce((n:number,s:{core:number})=>n+s.core,0);
 expect(coreSum).toBeGreaterThan(10000);expect(coreSum).toBeLessThanOrEqual(30000);
 const server=createServer((req,res)=>{
   res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Cache-Control','no-store');
   if(req.url==='/page'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><div id="AC_ad">Fixture ad</div><main>Benign local fixture</main>');}
   else res.end('fixture asset');
 });
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const port=(server.address() as AddressInfo).port;
 const profile=await mkdtemp(join(tmpdir(),'clearweb-real-candidate-'));
 const context=await chromium.launchPersistentContext(profile,{channel:'chromium',headless:true,args:[
   `--disable-extensions-except=${extension}`,`--load-extension=${extension}`,
   `--host-resolver-rules=MAP * 127.0.0.1:${port}`,'--no-proxy-server','--disable-background-networking'
 ]});
 try{
   const worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker',{timeout:30000});
   const ui=await context.newPage();await ui.goto(`chrome-extension://${new URL(worker.url()).hostname}/options.html`);
   const send=(m:Record<string,unknown>)=>ui.evaluate(msg=>chrome.runtime.sendMessage(msg),m);
   const status=async()=>{const s=await send({type:'GET_STATUS'});expect(s.ok).toBe(true);expect(s.value.sourceMode).toBe('local-candidate');return s;};
   const init=await status();let revision=init.revision;
   const coreIds=registry.sources.map((s:{id:string})=>s.id+'-core');
   const allIds=registry.sources.flatMap((s:{id:string;optional:number})=>[s.id+'-core',...(s.optional?[s.id+'-optional']:[])]);
   expect(init.value.actual.enabledRulesets).toEqual(expect.arrayContaining(coreIds));
   expect(init.value.missingExpansion.sort()).toEqual(allIds.filter((id:string)=>!init.value.actual.enabledRulesets.includes(id)).sort());
   // Quota may limit expansion; a partial state is required if any candidate group is absent.
   expect(init.value.matching).toBe(init.value.missingExpansion.length===0);
   const nativeUsed=await ui.evaluate(()=>chrome.declarativeNetRequest.getEnabledRulesets());expect(nativeUsed.sort()).toEqual(init.value.actual.enabledRulesets.sort());
   const quotaBefore=await ui.evaluate(()=>chrome.declarativeNetRequest.getAvailableStaticRuleCount());
   const mutate=async(m:Record<string,unknown>)=>{const r=await send({...m,requestId:crypto.randomUUID(),expectedRevision:revision});expect(r.ok).toBe(true);revision=r.revision;};
   const page=await context.newPage();const nav=(path='/page')=>page.goto('http://clearweb-candidate.test'+path);
   await nav();
   const fetchAsset=(target:Page,hostname:string)=>target.evaluate(async url=>{try{return (await fetch(url)).ok;}catch{return false;}},'http://'+hostname+'/clearweb-controlled-resource');
   // Known pinned-source simple domain rules; resolver maps every name to the local fixture,
   // never accesses the actual listed website. No raw rules or traces are uploaded.
   for(const host of ['ad.doubleclick.net','a8.emeao.jp','apinas.nct.vn'])expect(await fetchAsset(page,host)).toBe(false);
   if(nativeUsed.includes('ads-optional'))expect(await fetchAsset(page,'static.doubleclick.net')).toBe(false);
   if(nativeUsed.includes('privacy-optional'))expect(await fetchAsset(page,'metrics.ally.com')).toBe(false);
   await expect(page.locator('#AC_ad')).toBeHidden();
   await expect(page.getByText('Benign local fixture')).toBeVisible();
   await mutate({type:'SET_GLOBAL_MODE',mode:'paused'});
   for(const host of ['ad.doubleclick.net','a8.emeao.jp','apinas.nct.vn'])expect(await fetchAsset(page,host)).toBe(true);
   await expect(page.locator('#AC_ad')).toBeVisible();
   await mutate({type:'SET_GLOBAL_MODE',mode:'enabled'});await expect(page.locator('#AC_ad')).toBeHidden();
   for(const sourceId of ['ads','privacy','vn'])await mutate({type:'SET_SOURCE_ENABLED',sourceId,enabled:false});
   expect((await status()).value.actual.enabledRulesets).toEqual([]);
   const quotaAfter=await ui.evaluate(()=>chrome.declarativeNetRequest.getAvailableStaticRuleCount());
   const loadedCount=registry.sources.reduce((n:number,s:{id:string;core:number;optional:number})=>n+(nativeUsed.includes(s.id+'-core')?s.core:0)+(nativeUsed.includes(s.id+'-optional')?s.optional:0),0);
   expect(quotaAfter-quotaBefore).toBe(loadedCount);
   for(const host of ['ad.doubleclick.net','a8.emeao.jp','apinas.nct.vn'])expect(await fetchAsset(page,host)).toBe(true);
   await expect(page.locator('#AC_ad')).toBeVisible();
   console.log(JSON.stringify({mode:'local-candidate',browser:context.browser()?.version(),coreRules:coreSum,loadedCount,enabledGroups:nativeUsed.sort(),missingExpansion:init.value.missingExpansion,availableQuotaBefore:quotaBefore,availableQuotaAfter:quotaAfter}));
 }finally{await context.close();await rm(profile,{recursive:true,force:true});await new Promise<void>(r=>server.close(()=>r()));}
});
