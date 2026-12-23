import { test } from '@playwright/test';
import { loadDoc, median, note, record, waitForHooks, waitForPictures } from './lib';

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
  // Judged on the real GPU (854 ms at 1.20, budget 1 s). Under SwiftShader M's twelve sketches boot and
  // draw in software, 4.5–10 s from run to run on this machine: noted only.
  if (process.env.PERF_GPU === '1') record('open-project.m.first-picture', ms, 'ms', 1000);
  else note('open-project.m.first-picture', ms, 'ms');
});
