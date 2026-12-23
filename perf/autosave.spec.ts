import { test } from '@playwright/test';
import { cdp, loadDoc, record, throttle, waitForHooks, waitForPictures } from './lib';

// Autosave (1.20) runs in the project worker 1 s after an edit: the page only sends the patches it
// sends each frame anyway, then the project's name. Its main-thread part must stay within 5 ms, on L too.
for (const [doc, rate] of [['m', 1], ['m', 4], ['l', 1]] as const) {
  test(`autosave of ${doc.toUpperCase()}${rate > 1 ? ` at ${rate}× slower CPU` : ''}`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.goto('/');
    await waitForHooks(page);
    await page.evaluate(d => window.__gac.openProject(d), loadDoc(doc));
    await waitForPictures(page);
    const s = await cdp(page);
    await throttle(s, rate);
    for (let i = 0; i < 5; i++) {
      await page.evaluate(i => {
        const g = window.__gac;
        const id = g.store.getState().layers[0]!.id;
        g.store.dispatch({ type: 'set', id, patch: { opacity: 0.5 + i * 0.1 } });
      }, i);
      await page.waitForTimeout(1500);
    }
    const p95 = await page.evaluate(() => window.__gac.perf.autosaveMs.percentile(95));
    const saves = await page.evaluate(() => window.__gac.perf.autosaveMs.length);
    if (saves < 5) throw new Error(`only ${saves} autosaves ran`);
    record(`autosave.${doc}.main-thread${rate > 1 ? `@${rate}x` : ''}`, p95, 'ms', rate === 1 ? 5 : undefined);
  });
}
