import { test } from '@playwright/test';
import { cdp, median, record, throttle, waitForHooks, waitForPictures } from './lib';

// Cold start to first edit: page load until the editor is ready and the starter layer has drawn.
// The median of 3 fresh pages; the first one also writes a trace to perf/results.
for (const rate of [1, 4]) {
  test(`cold start${rate > 1 ? ` at ${rate}× slower CPU` : ''}`, async ({ browser }) => {
    const ms = await median(3, async i => {
      const context = await browser.newContext();
      const page = await context.newPage();
      const s = await cdp(page);
      await throttle(s, rate);
      const trace = rate === 1 && i === 0;
      if (trace) await browser.startTracing(page, { path: 'perf/results/startup-trace.json', screenshots: false });
      await page.goto('/');
      await waitForHooks(page);
      await waitForPictures(page);
      const t = await page.evaluate(() => performance.now());
      if (trace) await browser.stopTracing();
      await context.close();
      return t;
    });
    record(`startup.first-edit${rate > 1 ? `@${rate}x` : ''}`, ms, 'ms', rate === 1 ? 1500 : undefined, 'step 0.25 (lazy panels) and 0.26 (first-load budget)');
  });
}
