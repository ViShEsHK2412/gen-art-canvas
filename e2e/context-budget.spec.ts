// At most 4 live WebGL contexts (1.22, DECISION 1.E): doc M (two PixiJS layers) shown, plus an export
// of it running. While the export runs, the preview's PixiJS layers lend it their contexts.
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import './gac';

test('doc M with an export running stays within 4 WebGL contexts; the preview takes its layers back after', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.openProject && !!window.__gac.exportFile && !!window.__gac.camera);
  await page.evaluate(d => window.__gac.openProject(d), JSON.parse(readFileSync('tests/fixtures/reference-docs/m.json', 'utf8')));
  // The canvas and M's two PixiJS layers.
  await expect.poll(() => page.evaluate(() => window.__gac.perf.contexts.live()), { timeout: 60_000 }).toBe(3);

  const peak = await page.evaluate(async () => {
    const g = window.__gac;
    let most = g.perf.contexts.live();
    const timer = setInterval(() => (most = Math.max(most, g.perf.contexts.live())), 5);
    try {
      // Half a second of video at a quarter of M's size: every layer runs, PixiJS ones included.
      await g.exportFile('mp4', { width: 480, height: 270, artboard: { width: 1920, height: 1080 }, from: 0, to: 14, fps: 30 });
    } finally {
      clearInterval(timer);
    }
    return Math.max(most, g.perf.contexts.live());
  });
  console.log(`[context-budget] most contexts during the export: ${peak}`);
  expect(peak).toBeLessThanOrEqual(4);
  // The export's contexts are given back and the preview's PixiJS layers run again.
  await expect.poll(() => page.evaluate(() => window.__gac.perf.contexts.live('pixi-layer')), { timeout: 30_000 }).toBe(2);
  expect(await page.evaluate(() => window.__gac.perf.contexts.live())).toBe(3);
});
