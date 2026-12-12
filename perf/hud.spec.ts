import { expect, test } from '@playwright/test';
import { record, waitForHooks } from './lib';

// The HUD's refresh (gathering its facts and writing the text) during playback.
test('HUD cost per refresh during playback', async ({ page }) => {
  await page.goto('/');
  await waitForHooks(page);
  await page.keyboard.press('Alt+KeyH');
  await expect(page.locator('.hud')).toBeVisible();
  await page.evaluate(() => window.__gac.transport.play());
  // Past the first refresh, which builds the list; then 10 s: 40 refreshes.
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__gac.hudCost.clear());
  await page.waitForTimeout(10_000);
  const p95 = await page.evaluate(() => window.__gac.hudCost.percentile(95));
  // It refreshes 4 times a second: at 60 fps, one refresh every 15 frames.
  record('hud.refresh.p95', p95, 'ms');
  record('hud.perFrame', (p95 * 4) / 60, 'ms', 0.5);
});
