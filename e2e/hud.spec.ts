import { expect, test, type Page } from '@playwright/test';
import './gac';
import { SOLID } from './display-doc';
import { openStarter } from './helpers';

const hudValue = (page: Page, label: string) => page.locator('.hud__list dt', { hasText: label }).locator('xpath=following-sibling::dd[1]');

test('Alt+H shows and hides the HUD', async ({ page }) => {
  await openStarter(page);
  await expect(page.locator('.hud')).toHaveCount(0);
  await page.keyboard.press('Alt+KeyH');
  await expect(page.locator('.hud')).toBeVisible();
  await expect(hudValue(page, 'Speed')).toHaveText('Paused');
  await expect(hudValue(page, 'Density')).toHaveText('Full 1×');
  await page.keyboard.press('Alt+KeyH');
  await expect(page.locator('.hud')).toHaveCount(0);
});

test('the RGBA readout over a solid fixture is its colour, and the cursor is in art pixels', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.openProject && !!window.__gac.camera);
  await page.evaluate(d => window.__gac.openProject(d), SOLID);
  await page.waitForFunction(() => {
    const g = window.__gac;
    const st = g.snapshot().statuses;
    return g.store.getState().layers.every(l => st[l.id] && st[l.id]!.kind !== 'booting');
  });
  await page.evaluate(() => window.__gac.transport.pause());
  await page.keyboard.press('Alt+KeyH');
  const at = await page.evaluate(() => {
    const t = window.__gac.camera.get();
    const r = document.querySelector('.canvas-host')!.getBoundingClientRect();
    return [Math.round(r.left + t.x + 300 * t.k), Math.round(r.top + t.y + 700 * t.k)];
  });
  await page.mouse.move(at[0]!, at[1]!);
  await page.mouse.move(at[0]! + 1, at[1]!);
  await expect.poll(async () => (await hudValue(page, 'RGBA').textContent()) ?? '').toMatch(/^\d+ \d+ \d+ \d+$/);
  const rgba = ((await hudValue(page, 'RGBA').textContent()) ?? '').split(' ').map(Number);
  expect(Math.abs(rgba[0]! - 200)).toBeLessThanOrEqual(1);
  expect(Math.abs(rgba[1]! - 200)).toBeLessThanOrEqual(1);
  expect(Math.abs(rgba[2]! - 200)).toBeLessThanOrEqual(1);
  expect(rgba[3]).toBe(255);
  const [cx, cy] = ((await hudValue(page, 'Cursor').textContent()) ?? '').split(', ').map(v => Number(v.replace(/,/g, '')));
  expect(Math.abs(cx! - 300)).toBeLessThanOrEqual(4);
  expect(Math.abs(cy! - 700)).toBeLessThanOrEqual(4);
});

test('the HUD makes no React commits while the pointer moves and the sketch plays', async ({ page }) => {
  await openStarter(page);
  await page.keyboard.press('Alt+KeyH');
  await expect(page.locator('.hud')).toBeVisible();
  await page.evaluate(() => window.__gac.transport.play());
  await page.waitForTimeout(1000);
  const box = (await page.locator('.canvas-host').boundingBox())!;
  const before = await page.evaluate(() => window.__gac.hudRenders.count);
  const text = await hudValue(page, 'Cursor').textContent();
  for (let i = 0; i < 20; i++) {
    await page.mouse.move(box.x + 100 + i * 10, box.y + 100 + i * 5);
    await page.waitForTimeout(50);
  }
  // The text changed (written by ref), but React never rendered the HUD again.
  await expect(hudValue(page, 'Cursor')).not.toHaveText(text ?? '');
  expect(await page.evaluate(() => window.__gac.hudRenders.count)).toBe(before);
});
