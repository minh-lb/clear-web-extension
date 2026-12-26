import { chromium, expect, test } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
test('TC-UI: popup, editable options, locale, privacy summary and persistence',async({},testInfo)=>{
 test.setTimeout(60_000);
 const path=resolve('apps/extension/.output/chrome-mv3');
 const profile=await mkdtemp(join(tmpdir(),'clearweb-ui-'));
 const context=await chromium.launchPersistentContext(profile,{
   channel:'chromium',headless:true,locale:'en-US',acceptDownloads:true,
   args:[`--disable-extensions-except=${path}`,`--load-extension=${path}`]
 });
 try{
   const worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker',{timeout:15000});
   const id=new URL(worker.url()).hostname;
   const popup=await context.newPage();await popup.setViewportSize({width:360,height:650});await popup.goto(`chrome-extension://${id}/popup.html`);
   await expect(popup.getByRole('button',{name:'Pause everywhere'})).toBeVisible();
   await expect(popup.getByText('Unsupported site',{exact:true}).first()).toBeVisible();
   await popup.screenshot({path:testInfo.outputPath('popup-en.png')});
   await popup.getByRole('button',{name:'Pause everywhere'}).click();
   await expect(popup.getByRole('button',{name:'Resume protection'})).toBeEnabled();
   await popup.getByRole('button',{name:'Resume protection'}).click();
   await expect(popup.getByRole('button',{name:'Pause everywhere'})).toBeEnabled();
   const options=await context.newPage();await options.setViewportSize({width:900,height:850});await options.goto(`chrome-extension://${id}/options.html`);
   await expect(options.getByRole('heading',{name:'General'})).toBeVisible();
   const source=options.getByRole('switch',{name:'Tracker rules fixture'});
   await expect(source).toBeChecked();await source.uncheck();await expect(source).not.toBeChecked();await expect(source).toBeEnabled();
   await options.getByLabel('Hostname',{exact:true}).fill('example.test');
   await options.getByRole('checkbox',{name:'Include subdomains',exact:true}).check();
   await options.getByRole('button',{name:'Add exception'}).click();
   await expect(options.getByRole('button',{name:'Remove example.test'})).toBeVisible();
   await options.getByLabel('Search exceptions').fill('nomatch');await expect(options.getByRole('button',{name:'Remove example.test'})).toHaveCount(0);
   await options.getByLabel('Search exceptions').clear();await expect(options.getByRole('button',{name:'Remove example.test'})).toBeVisible();
   await options.getByRole('checkbox',{name:'Include subdomains example.test'}).uncheck();
   await expect(options.getByRole('checkbox',{name:'Include subdomains example.test'})).not.toBeChecked();
   await options.getByLabel('Hostname',{exact:true}).fill('https://invalid.test');
   await options.getByRole('button',{name:'Add exception'}).click();
   await expect(options.getByRole('alert')).toContainText('valid DNS hostname');
   await options.getByRole('button',{name:'Retry'}).click();
   await expect(options.getByRole('alert')).toHaveCount(0);
   await options.getByLabel('Language',{exact:true}).selectOption('vi');
   await expect(options.getByRole('heading',{name:'Chung',exact:true})).toBeVisible();
   await options.reload();
   await expect(options.getByRole('heading',{name:'Chung',exact:true})).toBeVisible();
   await expect(options.getByRole('switch',{name:'Bộ lọc theo dõi thử nghiệm'})).not.toBeChecked();
   await expect(options.getByRole('button',{name:'Xóa example.test'})).toBeVisible();
   await options.screenshot({path:testInfo.outputPath('options-vi.png'),fullPage:true});
   await options.emulateMedia({colorScheme:'dark'});
   await options.screenshot({path:testInfo.outputPath('options-vi-dark.png'),fullPage:true});
   const download=options.waitForEvent('download');await options.getByRole('button',{name:'Xuất tóm tắt cục bộ'}).click();
   const file=await download;expect(file.suggestedFilename()).toBe('clear-web-diagnostics.json');
   await options.getByRole('button',{name:'Xóa example.test'}).click();
   await expect(options.getByRole('button',{name:'Xóa example.test'})).toHaveCount(0);
   await expect(options.getByText('Chưa có ngoại lệ')).toBeVisible();
 }finally{await context.close();await rm(profile,{recursive:true,force:true});}
});
