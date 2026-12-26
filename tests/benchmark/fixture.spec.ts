import {chromium,expect,test} from '@playwright/test';
import {mkdtemp,rm,writeFile,readdir,stat,readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {tmpdir,cpus,platform,release,totalmem} from 'node:os';
import {createServer} from 'node:http';
import type {AddressInfo} from 'node:net';
type Sample={startupMs:number;navigationMs:number;loadEventMs:number;rendererTaskMs:number|null;rendererHeapBytes:number|null;idleCpuPercent:number|null;rssBytes:number|null;popupDocumentReadyMs:number|null;adsLoaded:number;benignLoaded:number;pagePayloadBytes:number};
const percentile=(values:number[],p:number)=>{const a=[...values].sort((a,b)=>a-b);return a[Math.ceil(p*a.length)-1]??null;};
const readable=(n:number)=>Math.round(n*100)/100;
async function filesSize(root:string):Promise<number>{let bytes=0;for(const file of await readdir(root,{withFileTypes:true})){const p=join(root,file.name);bytes+=file.isDirectory()?await filesSize(p):(await stat(p)).size;}return bytes;}
test('TC-PERF fixture baseline: 30 independent cold profile pairs',async({},info)=>{
 test.setTimeout(300_000);
 const server=createServer((req,res)=>{
   res.setHeader('Cache-Control','no-store');res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Timing-Allow-Origin','*');
   if(req.url==='/page'){
     res.setHeader('Content-Type','text/html');res.end(`<!doctype html><main>Benign content</main><script>window.adCount=0;window.benignCount=0</script><script src="http://ads.example.test:${port}/ad.js"></script><script src="http://ads.example.test:${port}/legitimate.js"></script><script src="http://notads.example.test:${port}/benign.js"></script>`);
   }else {res.setHeader('Content-Type','application/javascript');res.end(req.url==='/ad.js'?'window.adCount++;'+' '.repeat(32768):'window.benignCount++;'+' '.repeat(4096));}
 });
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
 const port=(server.address() as AddressInfo).port;
 const extension=resolve('apps/extension/.output/chrome-mv3');
 const result:{clean:Sample[];extension:Sample[]}={clean:[],extension:[]};
 let browserVersion='unknown';
 async function run(enabled:boolean):Promise<Sample>{
   const profile=await mkdtemp(join(tmpdir(),'clearweb-bench-'));
   const start=performance.now();
   const context=await chromium.launchPersistentContext(profile,{channel:'chromium',headless:true,locale:'en-US',args:['--host-resolver-rules=MAP *.example.test 127.0.0.1, MAP example.test 127.0.0.1','--no-proxy-server',...(enabled?[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`]:[])]});
   const startupMs=performance.now()-start;
   try{
     const browser=context.browser();if(browser)browserVersion=browser.version();
     const page=await context.newPage();if(browserVersion==='unknown')browserVersion=await page.evaluate(()=>navigator.userAgent);const cdp=await context.newCDPSession(page);
     await cdp.send('Performance.enable');
     const t=performance.now();await page.goto(`http://example.test:${port}/page`);const navigationMs=performance.now()-t;
     const perf=await cdp.send('Performance.getMetrics');const metric=(name:string)=>perf.metrics.find(m=>m.name===name)?.value??null;
     const pageData=await page.evaluate(()=>{
       const nav=performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
       const win=window as unknown as {adCount:number;benignCount:number};
       return{loadEventMs:nav.loadEventEnd-nav.startTime,adsLoaded:win.adCount,benignLoaded:win.benignCount,pagePayloadBytes:nav.decodedBodySize+performance.getEntriesByType('resource').reduce((n,e)=>n+(e as PerformanceResourceTiming).decodedBodySize,0)};
     });
     expect(pageData.adsLoaded).toBe(enabled?0:1);expect(pageData.benignLoaded).toBe(2);
     let idleCpuPercent:number|null=null,rssBytes:number|null=null;
     if(browser){
       try{
         const browserCdp=await browser.newBrowserCDPSession();
         const before=await browserCdp.send('SystemInfo.getProcessInfo');
         const idleStart=performance.now();await new Promise(r=>setTimeout(r,1000));
         const after=await browserCdp.send('SystemInfo.getProcessInfo');const elapsed=(performance.now()-idleStart)/1000;
         const map=new Map(before.processInfo.map(p=>[p.id,p.cpuTime]));
         if(before.processInfo.length===after.processInfo.length&&after.processInfo.every(p=>map.has(p.id)))idleCpuPercent=100*after.processInfo.reduce((n,p)=>n+Math.max(0,p.cpuTime-map.get(p.id)!),0)/elapsed;
         let rss=0,valid=true;
         for(const proc of after.processInfo){try{const text=await readFile('/proc/'+proc.id+'/status','utf8'),match=/^VmRSS:\s+(\d+)\s+kB/m.exec(text);if(!match){valid=false;break;}rss+=Number(match[1])*1024;}catch{valid=false;break;}}
         if(valid)rssBytes=rss;
         await browserCdp.detach();
       }catch{/* CDP process metrics may be unavailable; explicitly null */}
     }
     let popupDocumentReadyMs:number|null=null;
     if(enabled){
       const worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker',{timeout:15000});
       const popup=await context.newPage();await popup.setViewportSize({width:360,height:650});
       const s=performance.now();await popup.goto(`chrome-extension://${new URL(worker.url()).hostname}/popup.html`);await expect(popup.getByRole('button',{name:'Pause everywhere'})).toBeVisible();popupDocumentReadyMs=performance.now()-s;
     }
     const task=metric('TaskDuration');
     return{startupMs,navigationMs,...pageData,rendererTaskMs:task===null?null:task*1000,rendererHeapBytes:metric('JSHeapUsedSize'),idleCpuPercent,rssBytes,popupDocumentReadyMs};
   }finally{await context.close();await rm(profile,{recursive:true,force:true});}
 }
 try{
   // Reproducible order, pseudo-randomized within each pair. Each launch gets a fresh profile.
   let seed=715;
   for(let i=0;i<30;i++){
     seed=(1664525*seed+1013904223)>>>0;
     for(const enabled of seed%2?[true,false]:[false,true])result[enabled?'extension':'clean'].push(await run(enabled));
   }
   const stats=Object.fromEntries(Object.entries(result).map(([name,rows])=>[name,Object.fromEntries(Object.keys(rows[0]!).map(key=>{
     const values=rows.map(r=>r[key as keyof Sample]).filter((x):x is number=>typeof x==='number');
     return[key,{n:values.length,p50:percentile(values,.5),p95:percentile(values,.95)}];
   }))]));
   const report={mode:'synthetic-fixture-only',pairs:30,browserVersion,os:platform()+' '+release(),cpu:cpus()[0]?.model,cpuCount:cpus().length,memoryBytes:totalmem(),packageBytes:await filesSize(extension),notes:['Cold independent profiles; one local page per run; popup-document navigation, not browser toolbar timing.','Idle CPU is summed Chrome process CPU-time delta over 1s, one-core percentage; null when unavailable or process IDs changed. RSS sums process VmRSS and may double-count shared memory. Renderer task/heap are page-level, not full extension cost. Resource decoded body sizes may omit cross-origin timing without Timing-Allow-Origin.','No LCP/TBT, other blocker comparison or branded Chrome Stable admission from this fixture. No real-site blocking/recall claim.'],stats,raw:result};
   await writeFile(info.outputPath('benchmark.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({browserVersion,pairs:30,packageBytes:report.packageBytes,stats},null,2));
 }finally{await new Promise<void>(r=>server.close(()=>r()));}
});
