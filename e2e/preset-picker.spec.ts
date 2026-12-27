import { expect, test } from '@playwright/test';
import './gac';
import { openStarter } from './helpers';

const openPicker = async (page: import('@playwright/test').Page) => {
  await page.getByRole('button', { name: 'Add layer' }).first().click();
  await expect(page.getByRole('dialog', { name: 'Add layer' })).toBeVisible();
};
const stats = (page: import('@playwright/test').Page) => page.evaluate(() => ({ ...window.__gac.thumbnails }));

test('searching "flow" shows Flow lines, and Enter adds it at the seed its card shows', async ({ page }) => {
  await openStarter(page);
  await openPicker(page);
  await page.getByRole('searchbox', { name: 'Search presets' }).fill('flow');
  const card = page.getByRole('option', { name: /^Flow lines\./ });
  await expect(card).toBeVisible();
  await expect(page.getByRole('option', { name: /^Life & friends\./ })).toHaveCount(0);
  await card.click();
  await card.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Add layer' })).toBeHidden();
  const layers = await page.evaluate(() => window.__gac.store.getState().layers);
  expect(layers).toHaveLength(2);
  expect(layers[1]!.name).toMatch(/Flow lines/);
  expect(layers[1]!.seed).toBe(4127);
});

test('thumbnails render once, then come from the cache when the picker opens again', async ({ page }) => {
  await openStarter(page);
  await openPicker(page);
  const ready = page.locator('.preset-card__thumb[data-state="ready"]');
  // The cards in view render (at most two at a time) and appear. Cards scrolled out of view wait.
  await expect(ready.first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(async () => (await stats(page)).renders, { timeout: 30_000 }).toBeGreaterThanOrEqual(3);
  // Settled: no card in the visible part of the list is still loading (checked by layout, not by timing).
  const loadingInView = () =>
    page.evaluate(() => {
      const box = document.querySelector('.preset-picker')!.getBoundingClientRect();
      return [...document.querySelectorAll<HTMLElement>('.preset-card__thumb[data-state="loading"]')].filter(t => {
        const r = t.getBoundingClientRect();
        return r.bottom > box.top && r.top < box.bottom;
      }).length;
    });
  await expect.poll(loadingInView, { timeout: 60_000 }).toBe(0);
  const shown = await ready.count();
  const first = await stats(page);
  await page.keyboard.press('Escape');

  await openPicker(page);
  await expect.poll(() => ready.count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(shown);
  const again = await stats(page);
  // The same cards are in view: all of them came from IndexedDB, none was rendered again.
  expect(again.hits - first.hits).toBeGreaterThanOrEqual(shown);
  expect(again.renders).toBe(first.renders);
});

test('the dice add a preset with a random seed, and searching for nothing says so', async ({ page }) => {
  await openStarter(page);
  await openPicker(page);
  await page.getByRole('searchbox', { name: 'Search presets' }).fill('zzzz');
  await expect(page.getByText(/No presets match “zzzz”/)).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search presets' }).fill('boids');
  const card = page.getByRole('option', { name: /^Boids\./ });
  await card.hover();
  await page.getByRole('button', { name: 'Add Boids with a random seed' }).click();
  const layers = await page.evaluate(() => window.__gac.store.getState().layers);
  expect(layers).toHaveLength(2);
  expect(layers[1]!.seed).not.toBe(4127);
});

test('when the thumbnail encoder cannot load, the cards say "No preview" instead of loading for good', async ({ page }) => {
  // A worker that fails to load answers nothing; its waiting thumbnails must fail (found at the Phase 0 gate).
  await page.route(/encode\.worker/, route => route.abort());
  await openStarter(page);
  await page.getByRole('button', { name: 'Add layer' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Add layer' });
  await expect(dialog.getByText('No preview').first()).toBeVisible({ timeout: 15_000 });
});

// Found at the Phase 2 gate: with a layer selected, Esc cleared the selection and the picker stayed open
// (the shortcut's overlay check missed native <dialog> elements).
test('Escape closes the picker while a layer is selected, and the selection stays', async ({ page }) => {
  await openStarter(page);
  const selected = () => page.evaluate(() => window.__gac.store.getState().selectedId);
  const before = await selected();
  expect(before).not.toBeNull();
  await openPicker(page);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Add layer' })).toBeHidden();
  expect(await selected()).toBe(before);
});
