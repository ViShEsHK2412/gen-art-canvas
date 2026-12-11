import { expect, test, type Page } from '@playwright/test';
import './gac';
import { HALF_OFF, SPOTS } from './display-doc';

async function open(page: Page, doc: unknown) {
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.openProject && !!window.__gac.camera);
  await page.evaluate(d => window.__gac.openProject(d), doc);
  await page.waitForFunction(() => {
    const g = window.__gac;
    const st = g.snapshot().statuses;
    return g.store.getState().layers.every(l => st[l.id] && st[l.id]!.kind !== 'booting');
  });
  await page.evaluate(() => window.__gac.transport.pause());
  await page.waitForTimeout(500);
}

const trigger = (page: Page) => page.getByRole('button', { name: /View options/ });
/** Opens the menu if it is closed (a checkbox leaves it open, for more toggles) and picks the item. */
async function choose(page: Page, item: string, role: 'menuitem' | 'menuitemcheckbox' | 'menuitemradio') {
  if (!(await page.getByRole('menu').isVisible())) await trigger(page).click();
  await page.getByRole(role, { name: item }).click();
  await page.waitForTimeout(200);
}
/** The PNG export's bytes, unaffected by how the canvas is shown. */
const exportPng = (page: Page) => page.evaluate(() => window.__gac.exportFile('png', { width: 540, height: 540, artboard: { width: 1080, height: 1080 } }));

test('Dim shows art outside the artboard at about 30%; Clip hides it', async ({ page }) => {
  await open(page, HALF_OFF);
  // A point right of the artboard, on the part of the layer that hangs off it.
  const at = await page.evaluate(() => {
    const t = window.__gac.camera.get();
    return [Math.round(t.x + 1180 * t.k), Math.round(t.y + 540 * t.k)] as const;
  });
  const clip = await page.evaluate(([x, y]) => window.__gac.readScreenPixel(x, y)[0]!, at);
  await choose(page, 'Dim', 'menuitemradio');
  const dim = await page.evaluate(([x, y]) => window.__gac.readScreenPixel(x, y)[0]!, at);
  console.log(`[view] outside the artboard: clip ${clip}, dim ${dim}`);
  expect(clip).toBeLessThan(20);
  // White at 30% over the dark ground: about 0.3 × 255 + 0.7 × ground.
  expect(dim).toBeGreaterThan(65);
  expect(dim).toBeLessThan(95);
});

test('the checkerboard toggles where the art is transparent', async ({ page }) => {
  await open(page, SPOTS);
  const shot = () => page.evaluate(() => window.__gac.readComposite()!.png);
  const on = await shot();
  await choose(page, 'Checkerboard', 'menuitemcheckbox');
  expect(await shot()).not.toBe(on);
  // The menu stays open after a checkbox, so it can be toggled back at once.
  await expect(page.getByRole('menuitemcheckbox', { name: 'Checkerboard' })).toHaveAttribute('aria-checked', 'false');
  await page.getByRole('menuitemcheckbox', { name: 'Checkerboard' }).click();
  expect(await shot()).toBe(on);
});

test('the menu works from the keyboard', async ({ page }) => {
  await open(page, SPOTS);
  await trigger(page).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menu')).toBeVisible();
  // Down to "Fit artboard" after 100%: zoom to 100% first, then fit through the keys.
  await page.getByRole('menuitem', { name: '100%' }).focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => window.__gac.camera.get().k)).toBe(1);
  await trigger(page).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('menuitem', { name: 'Fit artboard' }).focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => window.__gac.camera.get().k)).toBeLessThan(1);
  await trigger(page).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('menuitemradio', { name: 'Light' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.canvas-frame')).toHaveAttribute('data-ground', 'light');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
});

test('View settings survive a reload and never change the export or the undo history', async ({ page }) => {
  await open(page, SPOTS);
  const before = await exportPng(page);
  const history = await page.evaluate(() => window.__gac.store.getHistory());
  await choose(page, 'Checkerboard', 'menuitemcheckbox');
  await choose(page, 'Grey', 'menuitemradio');
  await choose(page, 'Dim', 'menuitemradio');
  expect(await exportPng(page)).toBe(before);
  expect(await page.evaluate(() => window.__gac.store.getHistory())).toEqual(history);
  await page.waitForTimeout(300);
  await page.reload();
  await page.waitForFunction(() => !!window.__gac?.camera);
  await expect(page.locator('.canvas-frame')).toHaveAttribute('data-ground', 'grey');
  await trigger(page).click();
  await expect(page.getByRole('menuitemcheckbox', { name: 'Checkerboard' })).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('menuitemradio', { name: 'Dim' })).toHaveAttribute('aria-checked', 'true');
});
