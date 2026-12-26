import { expect, test, type Page } from '@playwright/test';
import './gac';
import { openStarter, settle } from './helpers';

const artboard = (page: Page) => page.evaluate(() => window.__gac.readComposite()!.artboard);
/** The artboard's rectangle on screen, from the canvas box and the camera. */
const screenRect = (page: Page) =>
  page.evaluate(() => {
    const r = document.querySelector('.canvas-host')!.getBoundingClientRect();
    const t = window.__gac.camera.get();
    const a = window.__gac.readComposite()!.artboard;
    return [r.left + t.x, r.top + t.y, a.width * t.k, a.height * t.k];
  });

test('the toolbar has no size choice; clicking the artboard label shows the Artboard section', async ({ page }) => {
  await openStarter(page);
  await expect(page.getByRole('toolbar').getByRole('combobox', { name: 'Artboard size' })).toHaveCount(0);
  expect(await page.evaluate(() => window.__gac.store.getState().selectedId)).not.toBeNull();
  await page.getByRole('button', { name: /^Artboard settings:/ }).click();
  expect(await page.evaluate(() => window.__gac.store.getState().selectedId)).toBeNull();
  await expect(page.getByRole('region', { name: 'Inspector' }).getByText('Artboard', { exact: true })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Artboard size' })).toBeVisible();
});

test('choosing Portrait 4:5 makes the artboard 1080 × 1350, and one undo reverts it', async ({ page }) => {
  await openStarter(page);
  const before = await artboard(page);
  await page.getByRole('button', { name: /^Artboard settings:/ }).click();
  await page.getByRole('combobox', { name: 'Artboard size' }).selectOption({ label: 'Portrait 4:5 · 1080 × 1350' });
  await expect.poll(() => artboard(page)).toEqual({ width: 1080, height: 1350 });
  await page.keyboard.press('Control+KeyZ');
  await expect.poll(() => artboard(page)).toEqual(before);
});

test('typing 99999 keeps the side at 16384 and says so', async ({ page }) => {
  await openStarter(page);
  await page.getByRole('button', { name: /^Artboard settings:/ }).click();
  const width = page.getByRole('region', { name: 'Inspector' }).getByRole('spinbutton', { name: 'Width' });
  await width.fill('99999');
  await width.press('Enter');
  await expect.poll(() => page.evaluate(() => (window.__gac.store.getState() as unknown as { artboard: unknown }).artboard)).toEqual({ width: 16384, height: 1080 });
  await expect(page.getByText('Size kept in range', { exact: true })).toBeVisible();
  // Screen readers hear it too: the live region takes the message's text after it appears.
  await expect(page.getByRole('status').filter({ hasText: 'Size kept in range' })).toHaveCount(1);
});

test('an error banner floats: the artboard does not move by a pixel', async ({ page }) => {
  await openStarter(page);
  const before = await screenRect(page);
  await page.evaluate(() => {
    const s = window.__gac.store;
    const id = s.getState().layers[0]!.id;
    s.dispatch({ type: 'draft', id, draft: 'export function draw() { nope(); }' });
    s.dispatch({ type: 'run', id });
  });
  await expect(page.getByText(/ReferenceError/).first()).toBeVisible();
  expect(await screenRect(page)).toEqual(before);
});

test('the label keeps to half the artboard width, and hides when the artboard is tiny', async ({ page }) => {
  await openStarter(page);
  await settle(page);
  const fit = await page.evaluate(() => {
    const label = document.querySelector<HTMLElement>('.artboard-label')!.getBoundingClientRect();
    const t = window.__gac.camera.get();
    const a = window.__gac.readComposite()!.artboard;
    return { label: label.width, half: (a.width * t.k) / 2 - 16 };
  });
  expect(fit.label).toBeLessThanOrEqual(fit.half + 0.5);
  await page.evaluate(() => window.__gac.camera.set({ x: 100, y: 100, k: 0.02 }));
  await expect(page.locator('.artboard-label')).toHaveAttribute('data-tiny', '');
  await expect(page.locator('.artboard-label')).toHaveCSS('visibility', 'hidden');
});
