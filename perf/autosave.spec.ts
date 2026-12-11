import { test } from '@playwright/test';
import { cdp, loadDoc, record, throttle, waitForHooks, waitForPictures } from './lib';

// Autosave runs 800 ms after an edit; its main-thread part (serialising the project) must stay small.
for (const rate of [1, 4]) {
  test(`autosave of M${rate > 1 ? ` at ${rate}× slower CPU` : ''}`, async ({ page }) => {
    await page.goto('/');
    await waitForHooks(page);
    await page.evaluate(d => window.__gac.openProject(d), loadDoc('m'));
    await waitForPictures(page);
    const s = await cdp(page);
    await throttle(s, rate);
    for (let i = 0; i < 5; i++) {
      await page.evaluate(i => {
        const g = window.__gac;
        const id = g.store.getState().layers[0]!.id;
        g.store.dispatch({ type: 'set', id, patch: { opacity: 0.5 + i * 0.1 } });
      }, i);
      await page.waitForTimeout(1200);
    }
    const p95 = await page.evaluate(() => window.__gac.perf.autosaveMs.percentile(95));
    record(`autosave.m.main-thread${rate > 1 ? `@${rate}x` : ''}`, p95, 'ms', rate === 1 ? 5 : undefined);
  });
}
