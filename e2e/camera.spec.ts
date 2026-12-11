import { expect, test } from '@playwright/test';
import './gac';
import { openStarter } from './helpers';

const canvasBox = async (page: import('@playwright/test').Page) => (await page.locator('canvas').first().boundingBox())!;

// V2: zooming with Ctrl+wheel keeps the point under the cursor where it was.
test('20 Ctrl+wheel steps keep the point under the cursor', async ({ page }) => {
  await openStarter(page);
  const box = await canvasBox(page);
  // Whole pixels: the browser reports the mouse in whole pixels.
  const px = Math.round(box.x + box.width * 0.37), py = Math.round(box.y + box.height * 0.61);
  const local = [px - box.x, py - box.y] as const;
  const world0 = await page.evaluate(([x, y]) => {
    const t = window.__gac.camera.get();
    return [(x - t.x) / t.k, (y - t.y) / t.k];
  }, local);
  await page.mouse.move(px, py);
  await page.keyboard.down('Control');
  for (let i = 0; i < 20; i++) {
    await page.mouse.wheel(0, i < 12 ? -100 : 100);
    await page.waitForTimeout(150);
  }
  await page.keyboard.up('Control');
  const drift = await page.evaluate(([x, y, wx, wy]) => {
    const t = window.__gac.camera.get();
    return Math.hypot(wx * t.k + t.x - x, wy * t.k + t.y - y);
  }, [local[0], local[1], world0[0]!, world0[1]!] as const);
  expect(drift).toBeLessThanOrEqual(0.5);
});

test('a plain wheel pans by its delta; Shift swaps the axes', async ({ page }) => {
  await openStarter(page);
  const box = await canvasBox(page);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const before = await page.evaluate(() => window.__gac.camera.get());
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(100);
  const after = await page.evaluate(() => window.__gac.camera.get());
  expect(after.k).toBe(before.k);
  expect(after.y).toBeCloseTo(before.y - 120, 5);
  await page.keyboard.down('Shift');
  await page.mouse.wheel(0, 50);
  await page.keyboard.up('Shift');
  await page.waitForTimeout(100);
  const swapped = await page.evaluate(() => window.__gac.camera.get());
  expect(swapped.x).toBeCloseTo(after.x - 50, 5);
});

test('the camera comes back after a reload', async ({ page }) => {
  await openStarter(page);
  await page.evaluate(() => window.__gac.camera.set({ x: 123, y: 45, k: 0.5 }));
  await page.waitForTimeout(800); // saved after 500 ms of stillness
  await page.reload();
  await page.waitForFunction(() => !!window.__gac?.camera);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__gac.camera.get())).toEqual({ x: 123, y: 45, k: 0.5 });
});

test('handles stay 8 px on screen at any zoom', async ({ page }) => {
  await openStarter(page);
  const size = async () => (await page.locator('.transform-handles__corner').first().boundingBox())!;
  for (const k of [0.1, 1, 8, 64]) {
    await page.evaluate(k => window.__gac.camera.set({ x: 200, y: 200, k }), k);
    await page.waitForTimeout(100);
    const b = await size();
    // 7 px square plus its 1 px stroke.
    expect(b.width, `at ${k * 100}%`).toBeCloseTo(8, 0);
    // The box itself is drawn at the artboard's size on screen (a zero-size box draws nothing).
    const box = (await page.locator('.transform-handles').boundingBox())!;
    expect(box.width).toBeCloseTo(1080 * k, 0);
  }
});
