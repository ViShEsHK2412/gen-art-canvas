// The Select tool on the canvas (2.8), driven with the real mouse and keyboard, over a document of
// plain shapes: a and b at the top; group g holds c and group h, which holds d.
import { expect, test, type Page } from '@playwright/test';
import './gac';
import { groupObject, rectShape, shapeDocument } from './shape-doc';

const DOC = shapeDocument(['a', 'b', 'g'], {
  a: rectShape('a', 100, 100, 300, 300),
  b: rectShape('b', 400, 100, 600, 300),
  c: rectShape('c', 100, 350, 300, 550),
  d: rectShape('d', 400, 350, 600, 550),
  g: groupObject('g', ['c', 'h']),
  h: groupObject('h', ['d']),
});

const selection = (page: Page) => page.evaluate(() => window.__gac.store.getState().selection);
const history = (page: Page) => page.evaluate(() => window.__gac.store.getHistory());
/** A world point in page px. */
async function at(page: Page, wx: number, wy: number): Promise<[number, number]> {
  const box = (await page.locator('.canvas-host canvas').first().boundingBox())!;
  const t = await page.evaluate(() => window.__gac.camera.get());
  return [box.x + wx * t.k + t.x, box.y + wy * t.k + t.y];
}
async function click(page: Page, wx: number, wy: number, mods: ('Shift')[] = []) {
  const [x, y] = await at(page, wx, wy);
  for (const m of mods) await page.keyboard.down(m);
  await page.mouse.click(x, y);
  for (const m of mods) await page.keyboard.up(m);
}
async function drag(page: Page, from: [number, number], to: [number, number], shift = false) {
  const [x0, y0] = await at(page, ...from), [x1, y1] = await at(page, ...to);
  await page.mouse.move(x0, y0);
  if (shift) await page.keyboard.down('Shift');
  await page.mouse.down();
  await page.mouse.move(x1, y1, { steps: 8 });
  await page.mouse.up();
  if (shift) await page.keyboard.up('Shift');
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.openProject && !!window.__gac.camera);
  await page.evaluate(d => window.__gac.openProject(d), DOC);
  // The shapes are indexed once the evaluator has answered.
  await page.waitForFunction(() => (window.__gac as unknown as { evaluator?: { settled(): { result: { order: string[] } | null } } }).evaluator?.settled().result?.order.length === 4);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
});

test('click selects, Shift-click adds and takes out, a click on empty canvas clears', async ({ page }) => {
  const before = await history(page);
  await click(page, 200, 200);
  expect(await selection(page)).toEqual(['a']);
  await click(page, 500, 200, ['Shift']);
  expect(await selection(page)).toEqual(['a', 'b']);
  await click(page, 200, 200, ['Shift']);
  expect(await selection(page)).toEqual(['b']);
  await click(page, 800, 50);
  expect(await selection(page)).toEqual([]);
  // Selection is view state: no undo steps.
  expect((await history(page)).canUndo).toBe(before.canUndo);
});

test('the hover outline follows the pointer, and a 3 px wobble selects without moving', async ({ page }) => {
  const [x, y] = await at(page, 200, 200);
  await page.mouse.move(x, y);
  await expect.poll(() => page.evaluate(() => window.__gac.select.hover)).toBe('a');
  await page.mouse.move(...(await at(page, 800, 50)));
  await expect.poll(() => page.evaluate(() => window.__gac.select.hover)).toBeNull();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 3, y, { steps: 3 });
  await page.mouse.up();
  expect(await selection(page)).toEqual(['a']);
  const ax = await page.evaluate(() => (window.__gac.store as unknown as { doc: { getState(): { doc: { objects: Record<string, { transform: { x: { value: number } } }> } } } }).doc.getState().doc.objects.a!.transform.x.value);
  expect(ax).toBe(0);
});

test('groups: a click picks the group, each double-click goes one level in, Esc comes back out', async ({ page }) => {
  await click(page, 500, 450); // d, inside h inside g
  expect(await selection(page)).toEqual(['g']);
  await page.mouse.dblclick(...(await at(page, 500, 450)));
  expect(await selection(page)).toEqual(['h']);
  expect(await page.evaluate(() => window.__gac.select.entered)).toBe('g');
  await page.mouse.dblclick(...(await at(page, 500, 450)));
  expect(await selection(page)).toEqual(['d']);
  expect(await page.evaluate(() => window.__gac.select.entered)).toBe('h');
  // Inside g, c is picked on its own; outside, a click leaves the groups.
  await click(page, 200, 450);
  expect(await selection(page)).toEqual(['c']);
  expect(await page.evaluate(() => window.__gac.select.entered)).toBe('g');
  await page.keyboard.press('Escape');
  expect(await selection(page)).toEqual(['g']);
  expect(await page.evaluate(() => window.__gac.select.entered)).toBeNull();
  await page.keyboard.press('Escape');
  expect(await selection(page)).toEqual([]);
});

test('marquee: left to right encloses, right to left touches, Shift adds, Esc puts the selection back', async ({ page }) => {
  const before = await history(page);
  // Over all of a and half of b.
  await drag(page, [50, 50], [500, 320]);
  expect(await selection(page)).toEqual(['a']);
  await drag(page, [500, 320], [50, 50]);
  expect(await selection(page)).toEqual(['a', 'b']);
  await click(page, 800, 50);
  await drag(page, [50, 330], [350, 580]); // encloses c, but g is not whole
  expect(await selection(page)).toEqual([]);
  await click(page, 200, 200);
  await drag(page, [350, 330], [650, 580], true); // Shift: encloses d, but g is not whole, so a stays alone
  expect(await selection(page)).toEqual(['a']);
  await drag(page, [650, 50], [350, 580], true); // touch from the right: b and g join a
  expect(await selection(page)).toEqual(['a', 'b', 'g']);
  expect((await history(page)).canUndo).toBe(before.canUndo);
  // Esc mid-marquee.
  const [x0, y0] = await at(page, 800, 50), [x1, y1] = await at(page, 900, 580);
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move(x1, y1, { steps: 6 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await selection(page)).toEqual(['a', 'b', 'g']);
});
