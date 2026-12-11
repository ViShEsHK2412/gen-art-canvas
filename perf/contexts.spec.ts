import { test } from '@playwright/test';
import { loadDoc, record, waitForHooks, waitForPictures } from './lib';

// The L document (50 layers, 2 PixiJS) must stay within 4 live WebGL contexts: each PixiJS layer's
// worker owns one, plus the viewport. A breach is recorded for Phase 1, not failed here.
test('live WebGL contexts with the L document', async ({ page }) => {
  await page.goto('/');
  await waitForHooks(page);
  await page.evaluate(d => window.__gac.openProject(d), loadDoc('l'));
  await waitForPictures(page, 240_000);
  const pixi = await page.evaluate(() => {
    const g = window.__gac;
    const st = g.snapshot().statuses;
    return g.store
      .getState()
      .layers.filter(l => /PIXI/.test(l.runnable))
      .map(l => `${l.name}: ${st[l.id]?.kind}`);
  });
  console.log(`[perf] PixiJS layers in L: ${pixi.join(', ')}`);
  const live = await page.evaluate(() => ({ peak: window.__gac.perf.contexts.peak(), all: window.__gac.perf.contexts.live(), viewport: window.__gac.perf.contexts.live('viewport'), pixi: window.__gac.perf.contexts.live('pixi-layer') }));
  console.log(`[perf] WebGL contexts with L: ${live.all} live now, ${live.peak} at most (viewport ${live.viewport}, PixiJS layers ${live.pixi})${live.peak > 4 ? ' — over 4: recorded as a Phase 1 item' : ''}`);
  record('contexts.l.peak', live.peak, 'count');
});
