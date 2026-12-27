// Adjust last action (F9) and the Undo History popover (2.17) in the app: a drawn rectangle re-made at a
// typed width stays one history step, undo removes it, and both are found in Ctrl+K.
import { expect, test, type Page } from '@playwright/test';
import './gac';
import type { GacObject } from './gac';
import { rectShape, shapeDocument } from './shape-doc';

const DOC = shapeDocument(['a'], { a: rectShape('a', 880, 480, 960, 560) });

async function at(page: Page, wx: number, wy: number): Promise<[number, number]> {
  const box = (await page.locator('.canvas-host canvas').first().boundingBox())!;
  const t = await page.evaluate(() => window.__gac.camera.get());
  return [box.x + wx * t.k + t.x, box.y + wy * t.k + t.y];
}
const history = (page: Page) => page.evaluate(() => window.__gac.store.doc.getHistory());
const newest = (page: Page) =>
  page.evaluate(() => {
    const d = window.__gac.store.doc.getState().doc;
    return { count: d.root.length, o: d.objects[d.root[d.root.length - 1]!] as GacObject };
  });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.openProject && !!window.__gac.camera);
  await page.evaluate(d => window.__gac.openProject(d), DOC);
  await page.waitForFunction(() => (window.__gac as unknown as { evaluator?: { settled(): { result: { order: string[] } | null } } }).evaluator?.settled().result?.order.length === 1);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
});

test('draw a rect, F9, W 300: one history step with W = 300; undo removes the rect', async ({ page }) => {
  await page.evaluate(() => window.__gac.tools.set('rect'));
  const [x0, y0] = await at(page, 120, 120), [x1, y1] = await at(page, 260, 220);
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move(x1, y1, { steps: 6 });
  await page.mouse.up();
  const before = (await history(page)).entries.length;

  const panel = page.getByRole('region', { name: 'Adjust Draw rectangle' });
  await expect(panel).toBeVisible();
  // Folded by default: F9 opens it and puts focus in W.
  await expect(panel.getByRole('spinbutton', { name: 'W' })).toBeHidden();
  await page.keyboard.press('F9');
  const w = panel.getByRole('spinbutton', { name: 'W' });
  await expect(w).toBeFocused();
  await w.fill('300');
  await w.press('Enter');
  // Text it cannot read is never committed.
  await w.fill('abc');
  await w.press('Enter');

  const h = await history(page);
  expect(h.entries.length).toBe(before);
  expect(h.entries.at(-1)!.label).toBe('Draw rectangle');
  const { count, o } = await newest(page);
  expect(count).toBe(2);
  expect(o.source?.params?.w?.value).toBe(300);

  await page.locator('.canvas-host canvas').first().focus();
  await page.keyboard.press('Control+KeyZ');
  expect((await newest(page)).count).toBe(1);
  // Undo ended the offer.
  await expect(panel).toBeHidden();
});

test('both are found in Ctrl+K; the history popover jumps, and 20 steps take under 100 ms', async ({ page }) => {
  // 25 steps to jump through.
  await page.evaluate(() => {
    const s = window.__gac.store.doc as unknown as { apply(r: (d: { doc: { name: string } }) => void, o: { label: string }): void };
    for (let i = 0; i < 25; i++) s.apply(d => void (d.doc.name = `Name ${i}`), { label: `Rename ${i}` });
  });
  const ms = await page.evaluate(() => {
    const s = window.__gac.store.doc;
    const t0 = performance.now();
    s.jumpTo(s.getHistory().index - 20);
    return performance.now() - t0;
  });
  expect(ms).toBeLessThan(100);
  await page.evaluate(() => window.__gac.store.doc.jumpTo(window.__gac.store.doc.getHistory().entries.length));

  const search = page.locator('.command-search input');
  await page.keyboard.press('Control+KeyK');
  await search.fill('undo history');
  await page.getByRole('option', { name: /Show undo history/ }).click();
  const list = page.getByRole('listbox', { name: 'Undo history' });
  await expect(list).toBeVisible();
  await expect(list.getByRole('option', { selected: true })).toHaveText('Rename 24');
  await list.getByRole('option', { name: 'Rename 9', exact: true }).click();
  expect((await history(page)).index).toBe(10);
  // Later steps stay listed, to redo.
  await expect(list.getByRole('option', { name: 'Rename 24 (undone)' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(list).toBeHidden();

  await page.keyboard.press('Control+KeyK');
  await search.fill('adjust last');
  await expect(page.getByRole('option', { name: /Adjust last action/ })).toBeVisible();
});
