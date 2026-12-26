import { chromium, expect, test } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
test('TC-BUILD-002 unpacked MV3 service worker, popup and options load', async () => {
  const extension = resolve('apps/extension/.output/chrome-mv3');
  const profile = await mkdtemp(join(tmpdir(), 'clearweb-profile-'));
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium', headless: true, args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  try {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker', {timeout: 15000});
    const id = new URL(worker.url()).hostname;
    const page = await context.newPage();
    for (const uri of ['popup.html','options.html']) {
      await page.goto(`chrome-extension://${id}/${uri}`);
      await expect(page.getByRole('heading', {name:'Clear Web'})).toBeVisible();
      await expect(page.getByText('Synthetic fixture filtering only; no production lists.')).toBeVisible();
    }
  } finally { await context.close(); await rm(profile,{recursive:true,force:true}); }
});
