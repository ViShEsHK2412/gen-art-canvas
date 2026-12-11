import { test } from '@playwright/test';
import { loadDoc, median, record, waitForHooks, waitForPictures } from './lib';

// Opening the M document (12 layers, 2 of them PixiJS, 3 masked) until every layer has drawn. Each run
// uses a fresh page: reopening the same project in one page reuses its running workers.
test('open the M document', async ({ browser }) => {
  const doc = loadDoc('m');
  const ms = await median(3, async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto('/');
    await waitForHooks(page);
    await waitForPictures(page);
    const t0 = await page.evaluate(async d => {
      const t = performance.now();
      await window.__gac.openProject(d);
      return t;
    }, doc);
    await waitForPictures(page);
    const t = (await page.evaluate(() => performance.now())) - t0;
    await context.close();
    return t;
  });
  record('open-project.m.first-picture', ms, 'ms', 1000, 'Phase 1 (picture cache, staggered start)');
});
