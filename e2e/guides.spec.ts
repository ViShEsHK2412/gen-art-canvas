// Rulers and guides (2.12) with the real mouse and keyboard: Shift+R shows the rulers; a guide dragged
// out of one is added, dragged along to move, dragged back to remove, each change one undo step.
import { expect, test, type Page } from '@playwright/test';
import './gac';
import { rectShape, shapeDocument } from './shape-doc';

const DOC = shapeDocument(['a'], { a: rectShape('a', 100, 100, 300, 300) });

const guides = (page: Page) => page.evaluate(() => window.__gac.store.doc.getState().doc.guides);
const canUndo = (page: Page) => page.evaluate(() => window.__gac.store.getHistory().revision);
/** The canvas host's top-left in page px, and the camera. */
async function frame(page: Page) {
  const box = (await page.locator('.canvas-host').first().boundingBox())!;
  const t = await page.evaluate(() => window.__gac.camera.get());
  return { box, t };
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.openProject && !!window.__gac.camera);
  await page.evaluate(d => window.__gac.openProject(d), DOC);
  await page.waitForFunction(() => (window.__gac as unknown as { evaluator?: { settled(): { result: { order: string[] } | null } } }).evaluator?.settled().result?.order.length === 1);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Shift+R');
  await expect(page.locator('.canvas-ruler--top')).toBeVisible();
});

test('a guide is dragged out of a ruler, moved, and dragged back to remove it, each one undo step', async ({ page }) => {
  const { box, t } = await frame(page);
  const r0 = await canUndo(page);
  // Opening the project selects its one shape; the guide presses must leave that alone.
  const sel0 = await page.evaluate(() => window.__gac.store.getState().selection);
  // Out of the left ruler: a vertical guide at world x 400.
  const sx = (wx: number) => box.x + wx * t.k + t.x;
  const midY = box.y + box.height / 2;
  await page.mouse.move(box.x + 10, midY);
  await page.mouse.down();
  await page.mouse.move(sx(400), midY, { steps: 8 });
  await page.mouse.up();
  let g = await guides(page);
  expect(g).toHaveLength(1);
  expect(g[0]!.axis).toBe('x');
  expect(Number.isInteger(g[0]!.at)).toBe(true);
  expect(Math.abs(g[0]!.at - 400)).toBeLessThanOrEqual(1 / t.k);
  const at0 = g[0]!.at;
  const r1 = await canUndo(page);
  expect(r1).toBe(r0 + 1);

  // Moved: grab it and drag 100 world px right.
  await page.mouse.move(sx(at0), midY);
  await page.mouse.down();
  await page.mouse.move(sx(at0 + 100), midY, { steps: 8 });
  await page.mouse.up();
  g = await guides(page);
  expect(Math.abs(g[0]!.at - (at0 + 100))).toBeLessThanOrEqual(1 / t.k);
  expect(await canUndo(page)).toBe(r1 + 1);
  // The guide's presses never reached the select tool.
  expect(await page.evaluate(() => window.__gac.store.getState().selection)).toEqual(sel0);

  // Back into the ruler: removed.
  await page.mouse.move(sx(g[0]!.at), midY);
  await page.mouse.down();
  await page.mouse.move(box.x + 8, midY, { steps: 8 });
  await page.mouse.up();
  expect(await guides(page)).toHaveLength(0);

  // Undo puts it back where it was, then where it started, then removes it.
  await page.keyboard.press('Control+z');
  expect((await guides(page))[0]!.at).toBe(g[0]!.at);
  await page.keyboard.press('Control+z');
  expect((await guides(page))[0]!.at).toBe(at0);
  await page.keyboard.press('Control+z');
  expect(await guides(page)).toHaveLength(0);
});

test('Alt+O hides the rulers and the guides; a typed position moves a guide', async ({ page }) => {
  const { box, t } = await frame(page);
  await page.mouse.move(box.x + box.width / 2, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + t.y + 50 * t.k, { steps: 6 });
  await page.mouse.up();
  const g = (await guides(page))[0]!;
  expect(g.axis).toBe('y');
  // Double-click it and type 250.
  const sy = box.y + g.at * t.k + t.y;
  await page.mouse.dblclick(box.x + box.width / 2, sy);
  const input = page.locator('.guide-input');
  await expect(input).toBeFocused();
  await input.fill('250');
  await input.press('Enter');
  expect((await guides(page))[0]!.at).toBe(250);
  await page.keyboard.press('Alt+O');
  await expect(page.locator('.canvas-ruler--top')).toBeHidden();
  await page.keyboard.press('Alt+O');
  await expect(page.locator('.canvas-ruler--top')).toBeVisible();
});
