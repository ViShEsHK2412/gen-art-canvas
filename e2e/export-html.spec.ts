import { expect, test } from '@playwright/test';
import { openStarter } from './helpers';

// The web page export plays live (it is not frame-locked; a video is the frame-exact export), so
// this checks that it opens, runs every layer and draws something, without errors.
test('the web page export plays on its own', async ({ page, context }) => {
  await openStarter(page);
  const html = await page.evaluate(() => (window as unknown as { __gac: { exportHtml(w: number, h: number): Promise<string> } }).__gac.exportHtml(512, 512));
  expect(html).toContain('<!doctype html>');
  expect(html).not.toContain('/vendor/'); // libraries are inlined, so the file works offline

  const exported = await context.newPage();
  const errors: string[] = [];
  exported.on('pageerror', e => errors.push(e.message));
  await exported.setContent(html);
  await expect(exported.locator('#stage iframe').first()).toBeAttached();
  await exported.waitForTimeout(1500);
  const shot = await exported.locator('#stage').screenshot();
  expect(shot.length).toBeGreaterThan(2000); // an all-black PNG of the stage is far smaller
  expect(errors).toEqual([]);
});
