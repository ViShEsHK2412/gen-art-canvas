// Align, distribute and tidy (2.16) in the app: the keys, the Inspector's row and Ctrl+K, one undo each.
import { expect, test, type Page } from '@playwright/test';
import './gac';
import type { GacObject } from './gac';
import { rectShape, shapeDocument } from './shape-doc';

// Three squares of different sizes, scattered.
const DOC = shapeDocument(['a', 'b', 'c'], { a: rectShape('a', 100, 100, 200, 200), b: rectShape('b', 400, 160, 460, 220), c: rectShape('c', 700, 60, 780, 140) });

async function at(page: Page, wx: number, wy: number): Promise<[number, number]> {
  const box = (await page.locator('.canvas-host canvas').first().boundingBox())!;
  const t = await page.evaluate(() => window.__gac.camera.get());
  return [box.x + wx * t.k + t.x, box.y + wy * t.k + t.y];
}
async function click(page: Page, wx: number, wy: number, shift = false) {
  const [x, y] = await at(page, wx, wy);
  if (shift) await page.keyboard.down('Shift');
  await page.mouse.click(x, y);
  if (shift) await page.keyboard.up('Shift');
}
/** Each object's position offset (x, y): the squares move by exactly that much. */
const offsets = (page: Page) =>
  page.evaluate(() => {
    const d = window.__gac.store.doc.getState().doc;
    return Object.fromEntries(['a', 'b', 'c'].map(id => {
      const t = (d.objects[id] as GacObject).transform;
      return [id, [(t.x as { value: number }).value, (t.y as { value: number }).value]];
    })) as Record<string, [number, number]>;
  });
const entries = (page: Page) => page.evaluate(() => window.__gac.store.doc.getHistory().entries.length);

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.openProject && !!window.__gac.camera);
  await page.evaluate(d => window.__gac.openProject(d), DOC);
  await page.waitForFunction(() => (window.__gac as unknown as { evaluator?: { settled(): { result: { order: string[] } | null } } }).evaluator?.settled().result?.order.length === 3);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
});

test('Alt+A aligns left and Alt+S bottom, one undo step each; one object aligns to the artboard', async ({ page }) => {
  await click(page, 150, 150);
  await click(page, 430, 190, true);
  await click(page, 740, 100, true);
  const before = await entries(page);
  await page.keyboard.press('Alt+KeyA');
  // Every left edge at 100: b moves 300 left, c 600.
  expect(await offsets(page)).toEqual({ a: [0, 0], b: [-300, 0], c: [-600, 0] });
  await page.keyboard.press('Alt+KeyS');
  // Every bottom edge at 220.
  expect(await offsets(page)).toEqual({ a: [-300 + 300, 20], b: [-300, 0], c: [-600, 80] });
  expect((await entries(page)) - before).toBe(2);
  await page.keyboard.press('Control+KeyZ');
  await page.keyboard.press('Control+KeyZ');
  expect(await offsets(page)).toEqual({ a: [0, 0], b: [0, 0], c: [0, 0] });

  // One object: Align right puts it on the artboard's right edge (1000).
  await click(page, 150, 150);
  await page.keyboard.press('Alt+KeyD');
  expect((await offsets(page)).a).toEqual([800, 0]);
});

test("the Inspector's row distributes and tidies; Ctrl+K finds each command", async ({ page }) => {
  const row = page.getByRole('toolbar', { name: 'Align and distribute' });
  // Nothing selected (a click on empty canvas): no row.
  await click(page, 900, 500);
  await expect(row).toHaveCount(0);
  await click(page, 150, 150);
  await click(page, 430, 190, true);
  await expect(row).toBeVisible();
  // Two objects: distribute needs three.
  await expect(row.getByRole('button', { name: 'Distribute horizontal spacing' })).toBeDisabled();
  await click(page, 740, 100, true);
  await row.getByRole('button', { name: 'Distribute horizontal spacing' }).click();
  // a ends at 200, c starts at 700; b (60 wide) sits so both gaps are 220.
  expect((await offsets(page)).b).toEqual([20, 0]);

  const search = page.locator('.command-search input');
  await page.keyboard.press('Control+KeyK');
  await search.fill('tidy');
  await page.getByRole('option', { name: /Tidy up/ }).click();
  await expect(search).toBeHidden();
  const o = await offsets(page);
  // Tidy keeps one row in reading order, starting at the selection box's corner (100, 60).
  expect(o.a).toEqual([0, -40]);
  await page.keyboard.press('Control+KeyK');
  await search.fill('align horizontal centres');
  await expect(page.getByRole('option', { name: /Align horizontal centres/ })).toBeVisible();
});
