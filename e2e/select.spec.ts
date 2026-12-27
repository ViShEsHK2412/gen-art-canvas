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

// ---- moving (2.9) -----------------------------------------------------------------------------------

const posOf = (page: Page, id: string) =>
  page.evaluate(id => {
    const d = (window.__gac.store as unknown as { doc: { getState(): { doc: { objects: Record<string, { transform: { x: { value: number }; y: { value: number } } }> } } } }).doc.getState().doc;
    const o = d.objects[id];
    return o ? [o.transform.x.value, o.transform.y.value] : null;
  }, id);
const objectCount = (page: Page) => page.evaluate(() => Object.keys((window.__gac.store as unknown as { doc: { getState(): { doc: { objects: object } } } }).doc.getState().doc.objects).length);

test('a drag moves the selection as one undo step, and Esc mid-drag puts it back', async ({ page }) => {
  const k = await page.evaluate(() => window.__gac.camera.get().k);
  await drag(page, [200, 200], [250, 230]);
  expect(await selection(page)).toEqual(['a']);
  const [x, y] = (await posOf(page, 'a'))!;
  expect(x).toBeCloseTo(50, 0);
  expect(y).toBeCloseTo(30, 0);
  await page.keyboard.press('Control+z');
  expect(await posOf(page, 'a')).toEqual([0, 0]);
  // A multi-selection drags by any member. 30 px keeps clear of every snap target (60 would put the
  // bottom edge 10 px from c's top, and snapping, 2.11, would take it there).
  await click(page, 500, 200, ['Shift']);
  await drag(page, [500, 200], [500, 230]);
  expect((await posOf(page, 'a'))![1]).toBeCloseTo(30, 0);
  expect((await posOf(page, 'b'))![1]).toBeCloseTo(30, 0);
  // Esc mid-drag.
  const [x0, y0] = await at(page, 250, 260);
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move(x0 + 100 * k, y0, { steps: 6 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect((await posOf(page, 'a'))![0]).toBeCloseTo(0, 0);
});

test('Alt pressed mid-drag moves copies, released takes them out', async ({ page }) => {
  const [x0, y0] = await at(page, 200, 200);
  const k = await page.evaluate(() => window.__gac.camera.get().k);
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move(x0 + 80 * k, y0, { steps: 6 });
  await page.keyboard.down('Alt');
  await expect.poll(() => objectCount(page)).toBe(7);
  expect((await posOf(page, 'a'))![0]).toBe(0);
  await page.keyboard.up('Alt');
  await expect.poll(() => objectCount(page)).toBe(6);
  await page.keyboard.down('Alt');
  await page.mouse.move(x0 + 100 * k, y0, { steps: 3 });
  await page.mouse.up();
  await page.keyboard.up('Alt');
  expect(await objectCount(page)).toBe(7);
  const copy = (await selection(page))[0]!;
  expect(copy).not.toBe('a');
  expect((await posOf(page, copy))![0]).toBeCloseTo(100, 0);
  await page.keyboard.press('Control+z');
  expect(await objectCount(page)).toBe(6);
});

test('arrows nudge the selection; a held arrow is one undo step', async ({ page }) => {
  await click(page, 200, 200);
  await click(page, 500, 200, ['Shift']);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowDown');
  expect(await posOf(page, 'a')).toEqual([1, 10]);
  expect(await posOf(page, 'b')).toEqual([1, 10]);
  await page.waitForTimeout(400);
  await page.keyboard.down('ArrowLeft');
  for (let i = 0; i < 20; i++) await page.keyboard.down('ArrowLeft'); // auto-repeat
  await page.keyboard.up('ArrowLeft');
  expect((await posOf(page, 'a'))![0]).toBe(-20);
  await page.keyboard.press('Control+z');
  expect(await posOf(page, 'a')).toEqual([1, 10]);
});

// ---- resize and rotate (2.10) -------------------------------------------------------------------------

const boxOf = (page: Page, id: string) =>
  page.evaluate(id => {
    const d = (window.__gac.store as unknown as { doc: { getState(): { doc: { objects: Record<string, { transform: Record<string, { value: number }>; source?: { paths: { chunks: { x: number; y: number }[][] }[] } }> } } } }).doc.getState().doc;
    const o = d.objects[id]!;
    const pts = o.source!.paths.flatMap(p => p.chunks.flat());
    const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
    return { x0: Math.min(...xs) + o.transform.x!.value, y0: Math.min(...ys) + o.transform.y!.value, x1: Math.max(...xs) + o.transform.x!.value, y1: Math.max(...ys) + o.transform.y!.value, rotation: o.transform.rotation!.value };
  }, id);

test('the corner handle resizes from the opposite corner as one undo step; the cursor turns over it', async ({ page }) => {
  await click(page, 200, 200);
  const k = await page.evaluate(() => window.__gac.camera.get().k);
  const [hx, hy] = await at(page, 300, 300);
  await page.mouse.move(hx, hy);
  expect(await page.locator('.canvas-host').evaluate(e => (e as HTMLElement).style.cursor)).toContain('nwse-resize');
  await page.mouse.down();
  await page.mouse.move(hx + 100 * k, hy + 50 * k, { steps: 6 });
  await page.mouse.up();
  const b = await boxOf(page, 'a');
  expect(b.x0).toBeCloseTo(100, 0);
  expect(b.y0).toBeCloseTo(100, 0);
  expect(b.x1).toBeCloseTo(400, 0);
  expect(b.y1).toBeCloseTo(350, 0);
  await page.keyboard.press('Control+z');
  expect((await boxOf(page, 'a')).x1).toBeCloseTo(300, 6);
});

test('Shift rotation lands on 15° steps, and the angle shows beside the pointer', async ({ page }) => {
  await click(page, 200, 200);
  const k = await page.evaluate(() => window.__gac.camera.get().k);
  // Just outside the north-east corner, past the handle's 8.5 px reach (S7): the rotate zone.
  const [cx, cy] = await at(page, 300, 100);
  await page.mouse.move(cx + 13, cy - 13);
  expect(await page.locator('.canvas-host').evaluate(e => (e as HTMLElement).style.cursor)).toContain('grab');
  await page.keyboard.down('Shift');
  await page.mouse.down();
  // A quarter turn about the centre (200, 200), give or take a few degrees.
  const [ex, ey] = await at(page, 300 + 4 / k, 300);
  await page.mouse.move(ex + 8, ey + 8, { steps: 10 });
  await expect(page.locator('.angle-pill')).toBeVisible();
  await page.mouse.up();
  await page.keyboard.up('Shift');
  const r = (await boxOf(page, 'a')).rotation;
  expect(r % 15).toBe(0);
  expect(Math.abs(r)).toBe(90);
  await expect(page.locator('.angle-pill')).toBeHidden();
});

test('Individual origins turns each selected shape in place', async ({ page }) => {
  await page.getByRole('button', { name: /View options/ }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Individual origins' }).click();
  await page.keyboard.press('Escape');
  await click(page, 200, 200);
  await click(page, 500, 200, ['Shift']);
  const before = [await boxOf(page, 'a'), await boxOf(page, 'b')];
  // Rotate from outside the selection's north-east corner (600, 100).
  const [cx, cy] = await at(page, 600, 100);
  await page.mouse.move(cx + 13, cy - 13);
  await page.mouse.down();
  const [ex, ey] = await at(page, 650, 260);
  await page.mouse.move(ex, ey, { steps: 10 });
  await page.mouse.up();
  const after = [await boxOf(page, 'a'), await boxOf(page, 'b')];
  for (let i = 0; i < 2; i++) {
    expect(after[i]!.rotation).not.toBe(0);
    // The anchor (the centre, for these squares) stays put: x0 + x moves by nothing on average.
    expect((after[i]!.x0 + after[i]!.x1) / 2).toBeCloseTo((before[i]!.x0 + before[i]!.x1) / 2, 0);
    expect((after[i]!.y0 + after[i]!.y1) / 2).toBeCloseTo((before[i]!.y0 + before[i]!.y1) / 2, 0);
  }
});

// ---- snapping (2.11) ----------------------------------------------------------------------------------

/** A drag at a human pace (well under the 0.5 px/ms gate), so snaps can catch. */
async function slowDrag(page: Page, from: [number, number], dx: number, mods: ('Control')[] = []) {
  const [x0, y0] = await at(page, ...from);
  const k = await page.evaluate(() => window.__gac.camera.get().k);
  await page.mouse.move(x0, y0);
  for (const m of mods) await page.keyboard.down(m);
  await page.mouse.down();
  const steps = 24;
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(x0 + (dx * k * i) / steps, y0);
    await page.waitForTimeout(25);
  }
  return { k, x0, y0, release: async () => {
    await page.mouse.up();
    for (const m of mods) await page.keyboard.up(m);
  } };
}

test('a slow drag snaps a to b’s edge, shows the distances, and holds under jitter', async ({ page }) => {
  // a's right edge (300) ends 5 art px short of b's left edge (400): it snaps the rest of the way.
  const d = await slowDrag(page, [200, 200], 95);
  await expect.poll(async () => (await posOf(page, 'a'))![0]).toBeCloseTo(100, 5);
  await expect(page.locator('.distance-pill').first()).toBeVisible();
  // 100 frames of ±1 px jitter with the unsnapped edge 9–11 screen px short: it never lets go.
  const seen = new Set<number>();
  for (let i = 0; i < 100; i++) {
    const gap = 9 + (i % 3); // screen px
    await page.mouse.move(d.x0 + 100 * d.k - gap, d.y0);
    seen.add(Math.round((await posOf(page, 'a'))![0]! * 1000) / 1000);
  }
  expect([...seen]).toEqual([100]);
  await d.release();
  expect((await posOf(page, 'a'))![0]).toBeCloseTo(100, 5);
  await expect(page.locator('.distance-pill').first()).toBeHidden();
});

test('Ctrl held, or Snapping off in the View menu, drags without snapping', async ({ page }) => {
  const d = await slowDrag(page, [200, 200], 95, ['Control']);
  await d.release();
  expect((await posOf(page, 'a'))![0]).toBeCloseTo(95, 0);
  await page.keyboard.press('Control+z');
  await page.getByRole('button', { name: /View options/ }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Snapping' }).click();
  await page.keyboard.press('Escape');
  const e = await slowDrag(page, [200, 200], 95);
  await e.release();
  expect((await posOf(page, 'a'))![0]).toBeCloseTo(95, 0);
});

test('Alt with a selection shows the distance to the hovered object', async ({ page }) => {
  await click(page, 200, 200);
  await page.mouse.move(...(await at(page, 500, 200)));
  await page.keyboard.down('Alt');
  await expect(page.locator('.distance-pill').first()).toHaveText('100');
  await page.keyboard.up('Alt');
  await expect(page.locator('.distance-pill').first()).toBeHidden();
});
