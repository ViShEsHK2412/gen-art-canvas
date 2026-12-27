// The shape tools and live-setting dots (2.14), driven with the real mouse and keyboard: drag corner to
// corner, Shift and Alt mid-drag, a click places a default shape, and each dot sets its Param.
import { expect, test, type Page } from '@playwright/test';
import './gac';
import type { GacObject, GacTool } from './gac';
import { rectShape, shapeDocument } from './shape-doc';

const DOC = shapeDocument(['a'], { a: rectShape('a', 880, 480, 960, 560) });

async function at(page: Page, wx: number, wy: number): Promise<[number, number]> {
  const box = (await page.locator('.canvas-host canvas').first().boundingBox())!;
  const t = await page.evaluate(() => window.__gac.camera.get());
  return [box.x + wx * t.k + t.x, box.y + wy * t.k + t.y];
}
const tool = (page: Page, id: GacTool) => page.evaluate(i => window.__gac.tools.set(i), id);
const currentTool = (page: Page) => page.evaluate(() => window.__gac.tools.get());
const doc = (page: Page) => page.evaluate(() => window.__gac.store.doc.getState().doc);
/** The newest object's id, centre as drawn, size and source. */
async function newest(page: Page) {
  const d = await doc(page);
  const id = d.root[d.root.length - 1]!;
  const o = d.objects[id] as GacObject;
  const f = await page.evaluate(i => (window.__gac as unknown as { shapeFrame(id: string): { cx: number; cy: number } | null }).shapeFrame(i), id);
  const p = (k: string) => o.source?.params?.[k]?.value as number;
  return { o, x: f?.cx ?? NaN, y: f?.cy ?? NaN, w: p('w'), h: p('h'), p };
}
async function drag(page: Page, from: [number, number], to: [number, number], o: { hold?: string[]; release?: string[] } = {}) {
  const [x0, y0] = await at(page, ...from), [x1, y1] = await at(page, ...to);
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 });
  for (const k of o.hold ?? []) await page.keyboard.down(k);
  await page.mouse.move(x1, y1, { steps: 4 });
  await page.mouse.up();
  for (const k of o.release ?? o.hold ?? []) await page.keyboard.up(k);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.openProject && !!window.__gac.camera);
  await page.evaluate(d => window.__gac.openProject(d), DOC);
  await page.waitForFunction(() => (window.__gac as unknown as { evaluator?: { settled(): { result: { order: string[] } | null } } }).evaluator?.settled().result?.order.length === 1);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
});

/** Snapping off in the View menu, so a test's points land where the pointer is. */
async function snappingOff(page: Page) {
  await page.getByRole('button', { name: /View options/ }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Snapping' }).click();
  await page.keyboard.press('Escape');
}

test('S1: the box a drag draws is the box saved, over many drags', async ({ page }) => {
  await snappingOff(page);
  const drags: [[number, number], [number, number]][] = [];
  for (let i = 0; i < 12; i++) drags.push([[113 + i * 37, 97 + (i % 5) * 41], [173 + i * 41, 151 + (i % 3) * 53]]);
  // Some drags run up or left: the box is the same either way.
  for (const [a, b] of drags) {
    await tool(page, 'rect');
    // Nothing selected: the last rectangle's handles stay usable with the tool, and some drags start on one.
    await page.evaluate(() => window.__gac.store.dispatch({ type: 'selectMany', ids: [] }));
    await drag(page, a, b);
    const s = await newest(page);
    expect(s.o.source?.kind).toBe('rect');
    expect(s.x).toBeCloseTo((a[0] + b[0]) / 2, 0);
    expect(s.y).toBeCloseTo((a[1] + b[1]) / 2, 0);
    expect(s.w).toBeCloseTo(Math.abs(b[0] - a[0]), 0);
    expect(s.h).toBeCloseTo(Math.abs(b[1] - a[1]), 0);
  }
  // Each drag was one undo step, and the tool stayed in hand.
  expect((await doc(page)).root.length).toBe(13);
  expect(await currentTool(page)).toBe('rect');
});

test('the tool stays in hand: a second drag over the first shape draws, and the first never moves', async ({ page }) => {
  await snappingOff(page);
  await tool(page, 'rect');
  await drag(page, [200, 150], [320, 250]);
  const first = await newest(page);
  // Starts inside the first rectangle: with Select this would have moved it.
  await drag(page, [260, 200], [380, 300]);
  const second = await newest(page);
  expect(second.o.id).not.toBe(first.o.id);
  const d = await doc(page);
  expect(d.root.length).toBe(3);
  const f = await page.evaluate(i => (window.__gac as unknown as { shapeFrame(id: string): { cx: number; cy: number } }).shapeFrame(i), first.o.id);
  expect(f.cx).toBeCloseTo(first.x, 6);
  expect(f.cy).toBeCloseTo(first.y, 6);
  expect(await currentTool(page)).toBe('rect');
  await page.keyboard.press('Escape');
  expect(await currentTool(page)).toBe('select');
});

test('Shift mid-drag keeps a square; Alt draws out from the centre', async ({ page }) => {
  await snappingOff(page);
  await tool(page, 'ellipse');
  await drag(page, [113, 117], [233, 177], { hold: ['Shift'] });
  let s = await newest(page);
  expect(s.o.source?.kind).toBe('ellipse');
  expect(s.w).toBeCloseTo(120, 0);
  expect(s.h).toBeCloseTo(120, 0);
  // The tool stays in hand after a shape.
  expect(await currentTool(page)).toBe('ellipse');
  await tool(page, 'rect');
  await drag(page, [413, 217], [463, 247], { hold: ['Alt'] });
  s = await newest(page);
  expect(s.x).toBeCloseTo(413, 0);
  expect(s.y).toBeCloseTo(217, 0);
  expect(s.w).toBeCloseTo(100, 0);
  expect(s.h).toBeCloseTo(60, 0);
});

test('a click places a default 100 × 100 shape with the palette look', async ({ page }) => {
  await tool(page, 'polygon');
  await page.mouse.click(...(await at(page, 213, 157)));
  const s = await newest(page);
  expect(s.o.source?.kind).toBe('polygon');
  expect([s.w, s.h, s.p('sides')]).toEqual([100, 100, 5]);
  expect(s.x).toBeCloseTo(263, 0);
  expect(s.y).toBeCloseTo(207, 0);
  const items = s.o.style!.items;
  expect(items.map(i => i.type)).toEqual(['fill', 'stroke']);
  expect(await page.evaluate(() => window.__gac.store.doc.getState().session.selection.length)).toBe(1);
  // Esc mid-drag draws nothing.
  await tool(page, 'rect');
  const [x0, y0] = await at(page, 513, 157), [x1, y1] = await at(page, 613, 257);
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move(x1, y1, { steps: 6 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect((await doc(page)).root.length).toBe(2);
});

test('each dot sets its Param in one undo step', async ({ page }) => {
  await snappingOff(page);
  // A rectangle 200 × 200 centred at (313, 257): its top-left radius dot sits 12 screen px in.
  await tool(page, 'rect');
  await drag(page, [213, 157], [413, 357]);
  const k = (await page.evaluate(() => window.__gac.camera.get())).k;
  const inset = 12 / k;
  await drag(page, [213 + inset, 157 + inset], [253, 197]);
  let s = await newest(page);
  expect(s.p('radius')).toBeCloseTo(40, 0);
  // Undo takes the radius back in one step.
  await page.keyboard.press('Control+z');
  s = await newest(page);
  expect(s.p('radius')).toBe(0);

  // A star: the points dot and the inner dot.
  await tool(page, 'star');
  await drag(page, [513, 157], [713, 357]);
  s = await newest(page);
  const before = s.p('inner');
  expect(await page.evaluate(() => window.__gac.store.doc.getState().session.selection.length)).toBe(1);
  // The inner dot sits on the ray to the first inner corner; drag it outward.
  const handles = await page.evaluate(() => (window.__gac as unknown as { liveHandles(): { id: string; at: [number, number] }[] }).liveHandles());
  const inner = handles.find(h => h.id === 'inner')!;
  const sides = handles.find(h => h.id === 'sides')!;
  await drag(page, inner.at, [inner.at[0] + 20, inner.at[1] - 30]);
  s = await newest(page);
  expect(s.p('inner')).toBeGreaterThan(before);
  await drag(page, sides.at, [613 + 60, 257 - 80]);
  s = await newest(page);
  expect(s.p('sides')).not.toBe(5);
});

test('the Style section edits the selected shape in the Inspector, one undo step each (2.15)', async ({ page }) => {
  await tool(page, 'rect');
  await page.mouse.click(...(await at(page, 213, 157)));
  const style = page.getByRole('list', { name: 'Fills and strokes' });
  await expect(style.getByRole('listitem')).toHaveCount(2);
  await page.getByRole('button', { name: 'Add a fill or stroke' }).click();
  await page.getByRole('menuitem', { name: 'Add stroke' }).click();
  await expect(style.getByRole('listitem')).toHaveCount(3);
  expect((await newest(page)).o.style!.items.map(i => i.type)).toEqual(['fill', 'stroke', 'stroke']);
  await style.getByRole('button', { name: 'Hide stroke' }).first().click();
  expect((await newest(page)).o.style!.items.map(i => i.on)).toEqual([true, true, false]);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  expect((await newest(page)).o.style!.items.map(i => i.type)).toEqual(['fill', 'stroke']);
});
