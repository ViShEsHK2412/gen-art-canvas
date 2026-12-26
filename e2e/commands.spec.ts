// Shortcuts and command search (1.18): one registry, every key bound once, Ctrl+K and F3 open search,
// Enter runs, Esc gives focus back. (Search opening within 150 ms of the app loading is a speed check
// on the production build: perf/command-search.spec.ts.)
import { expect, test } from '@playwright/test';
import './gac';
import { openStarter } from './helpers';

type Reg = { list(): { id: string; label: string; keys?: string[] }[] };
type Hook = { registry: Reg; runs: Map<string, number>; dry: { on: boolean } };

/** A tinykeys binding as Playwright's key names ($mod is Control off a Mac). */
const toPress = (binding: string) => binding.split('+').map(p => (p === '$mod' ? 'Control' : p)).join('+');

test('every registered key runs its one command once, and nothing else', async ({ page }) => {
  await openStarter(page);
  await page.evaluate(() => ((window.__gac as unknown as { commands: Hook }).commands.dry.on = true));
  const bound = await page.evaluate(() => (window.__gac as unknown as { commands: Hook }).commands.registry.list().flatMap(c => (c.keys ?? []).map(k => ({ id: c.id, key: k }))));
  expect(bound.length).toBeGreaterThanOrEqual(20);
  // No two commands share a key.
  const keys = bound.map(b => b.key);
  expect(new Set(keys).size).toBe(keys.length);
  for (const { id, key } of bound) {
    await page.locator('body').click({ position: { x: 2, y: 2 } }).catch(() => {});
    await page.evaluate(() => document.querySelector<HTMLElement>('.canvas-host')?.focus());
    const before = await page.evaluate(() => Object.fromEntries((window.__gac as unknown as { commands: Hook }).commands.runs));
    await page.keyboard.press(toPress(key));
    const after = await page.evaluate(() => Object.fromEntries((window.__gac as unknown as { commands: Hook }).commands.runs));
    const changed = Object.keys(after).filter(k => (after[k] ?? 0) !== (before[k] ?? 0));
    expect(changed, `${key} reaches ${id} only`).toEqual([id]);
    expect((after[id] ?? 0) - (before[id] ?? 0), `${key} runs ${id} once`).toBe(1);
  }
});

test('the keys still act, once: Shift+0 zooms to 100%, Ctrl+Z undoes one step, Ctrl+\\ toggles focus mode', async ({ page }) => {
  await openStarter(page);
  await page.evaluate(() => window.__gac.camera.set({ k: 0.37, x: 10, y: 10 }));
  await page.keyboard.press('Shift+Digit0');
  await expect.poll(() => page.evaluate(() => window.__gac.camera.get().k)).toBe(1);
  const id = (await page.evaluate(() => window.__gac.store.getState().selectedId))!;
  for (const x of [10, 20]) await page.evaluate(([id, x]) => window.__gac.store.dispatch({ type: 'transform', id, patch: { x } }), [id, x] as const);
  // Two changes far apart are two steps (the merge window).
  await page.waitForTimeout(700);
  await page.evaluate(id => window.__gac.store.dispatch({ type: 'transform', id, patch: { x: 30 } }), id);
  await page.keyboard.press('Control+KeyZ');
  expect(await page.evaluate(() => window.__gac.store.getState().layers[0]!.transform!.x)).toBe(20);
  // Focus mode closes the side panels.
  await page.keyboard.press('Control+Backslash');
  await expect(page.getByRole('button', { name: 'Layers panel', pressed: false })).toBeVisible();
  await page.keyboard.press('Control+Backslash');
  await expect(page.getByRole('button', { name: 'Layers panel', pressed: true })).toBeVisible();
});

test('Ctrl+K and F3 open search; Enter runs the command; Esc gives focus back', async ({ page }) => {
  await openStarter(page);
  const search = page.locator('.command-search input');
  await page.getByRole('button', { name: 'Add layer', exact: true }).first().focus();
  await page.keyboard.press('Control+KeyK');
  await expect(search).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(search).toBeHidden();
  await expect(page.getByRole('button', { name: 'Add layer', exact: true }).first()).toBeFocused();

  await page.evaluate(() => window.__gac.camera.set({ k: 0.37, x: 10, y: 10 }));
  await page.keyboard.press('F3');
  await expect(search).toBeFocused();
  await search.fill('zoom to 100');
  await expect(page.getByRole('option', { name: /Zoom to 100%/ })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(search).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.__gac.camera.get().k)).toBe(1);

  // A disabled command is listed but not run (nothing to undo yet).
  await page.keyboard.press('Control+KeyK');
  await search.fill('undo');
  await expect(page.getByRole('option', { name: /^Undo/ })).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Escape');
});
