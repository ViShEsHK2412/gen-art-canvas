// The "perfect and smooth" rules (research/16 §2) where Phase 2 touches them, in the app with the real
// mouse, keyboard and touch. Rules a step test already covers are listed in CHECKLIST.md beside this file.
import { expect, test, type Page } from '@playwright/test';
import '../gac';
import type { GacObject } from '../gac';
import { rectShape, shapeDocument } from '../shape-doc';

const DOC = shapeDocument(['a', 'b'], { a: rectShape('a', 100, 100, 300, 300), b: rectShape('b', 600, 100, 800, 300) });
type Pt = { x: number; y: number; id: number };
const obj = (page: Page, id: string) => page.evaluate(i => window.__gac.store.doc.getState().doc.objects[i] as GacObject, id);
const tx = (o: GacObject) => {
  const t = o.transform as unknown as { x: { value: number }; y: { value: number } };
  return [t.x.value, t.y.value];
};
const points = (o: GacObject) => (o as unknown as { source: { paths: { chunks: Pt[][] }[] } }).source.paths[0]!.chunks[0]!;
const steps = (page: Page) => page.evaluate(() => window.__gac.store.doc.getHistory().entries.length);
const selection = (page: Page) => page.evaluate(() => window.__gac.store.getState().selection);
const cursor = (page: Page) => page.locator('.canvas-host').evaluate(e => (e as HTMLElement).style.cursor);

async function at(page: Page, wx: number, wy: number): Promise<[number, number]> {
  const box = (await page.locator('.canvas-host canvas').first().boundingBox())!;
  const t = await page.evaluate(() => window.__gac.camera.get());
  return [box.x + wx * t.k + t.x, box.y + wy * t.k + t.y];
}
/** The camera at zoom `k` with world point (wx, wy) at the middle of the canvas. */
async function look(page: Page, k: number, wx: number, wy: number) {
  const box = (await page.locator('.canvas-host canvas').first().boundingBox())!;
  await page.evaluate(([k, x, y]) => window.__gac.camera.set({ k, x, y }), [k, Math.round(box.width / 2 - wx * k), Math.round(box.height / 2 - wy * k)] as const);
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}
const frame = (page: Page) => page.evaluate(() => new Promise(r => requestAnimationFrame(r)));

async function open(page: Page) {
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.openProject && !!window.__gac.camera);
  await page.evaluate(d => window.__gac.openProject(d), DOC);
  await page.waitForFunction(() => (window.__gac as unknown as { evaluator?: { settled(): { result: { order: string[] } | null } } }).evaluator?.settled().result?.order.length === 2);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
}

test.describe('S-rules on the canvas', () => {
  test.beforeEach(async ({ page }) => open(page));

  test('S1: a move lands exactly where the pointer took it, at a fractional zoom', async ({ page }) => {
    await look(page, 1.25, 400, 200);
    const [x0, y0] = await at(page, 200, 200);
    // Ctrl: no snapping, so the result is the pointer's own travel.
    await page.keyboard.down('Control');
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    await page.mouse.move(x0 + 137, y0 + 61, { steps: 9 });
    await page.mouse.up();
    await page.keyboard.up('Control');
    const [x, y] = tx(await obj(page, 'a'));
    expect(x).toBeCloseTo(137 / 1.25, 6);
    expect(y).toBeCloseTo(61 / 1.25, 6);
  });

  test('S6: Esc during a handle drag puts the shape back and leaves no undo step', async ({ page }) => {
    await look(page, 1, 400, 200);
    await page.mouse.click(...(await at(page, 200, 200)));
    const before = { o: await obj(page, 'a'), steps: await steps(page) };
    const [cx, cy] = await at(page, 300, 300);
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 60, cy + 40, { steps: 6 });
    expect(points(await obj(page, 'a'))).not.toEqual(points(before.o));
    await page.keyboard.press('Escape');
    await page.mouse.up();
    expect(points(await obj(page, 'a'))).toEqual(points(before.o));
    expect(await steps(page)).toBe(before.steps);
  });

  for (const k of [0.25, 0.5, 1, 2, 8])
    test(`S7: at ${k * 100}% a corner handle grabs 8.5 screen px out, and not 10`, async ({ page }) => {
      await look(page, k, 300, 300);
      await page.mouse.click(...(await at(page, 300 - 40 / k, 300 - 40 / k)));
      expect(await selection(page)).toEqual(['a']);
      const [cx, cy] = await at(page, 300, 300);
      await page.mouse.move(cx + 8, cy + 8);
      await expect.poll(() => cursor(page)).toContain('nwse-resize');
      await page.mouse.move(cx + 10, cy + 10);
      await expect.poll(() => cursor(page)).not.toContain('nwse-resize');
    });

  test('S9: Shift pressed mid-move locks the axis on the next frame, with no pointer move', async ({ page }) => {
    await look(page, 1, 400, 200);
    const [x0, y0] = await at(page, 200, 200);
    await page.keyboard.down('Control');
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    await page.mouse.move(x0 + 120, y0 + 30, { steps: 6 });
    await frame(page);
    expect(tx(await obj(page, 'a'))[1]).toBeCloseTo(30, 6);
    await page.keyboard.down('Shift');
    await frame(page);
    // Locked to the horizontal: y back to the start, x where the pointer is.
    expect(tx(await obj(page, 'a'))).toEqual([120, 0]);
    await page.keyboard.up('Shift');
    await frame(page);
    expect(tx(await obj(page, 'a'))[1]).toBeCloseTo(30, 6);
    await page.mouse.up();
    await page.keyboard.up('Control');
  });

  test('S10: a drag uses every coalesced position, not only one per event', async ({ page }) => {
    await look(page, 1, 400, 200);
    const [x0, y0] = await at(page, 200, 200);
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    await page.evaluate(() => Object.assign((window.__gac as unknown as { pointerStats: object }).pointerStats, { moves: 0, positions: 0 }));
    // A burst inside one frame, sent without waiting: the browser merges the moves into fewer events.
    const s = await page.context().newCDPSession(page);
    await Promise.all(Array.from({ length: 40 }, (_, i) => s.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0 + 2 * (i + 1), y: y0, button: 'left', buttons: 1 })));
    await page.mouse.move(x0 + 82, y0 + 1);
    await page.mouse.up();
    const stats = await page.evaluate(() => ({ ...(window.__gac as unknown as { pointerStats: { moves: number; positions: number } }).pointerStats }));
    expect(stats.positions, `${stats.positions} positions from ${stats.moves} pointermove events`).toBeGreaterThan(stats.moves);
  });

  test('S11: resizing a path keeps every point id', async ({ page }) => {
    await look(page, 1, 400, 200);
    await page.mouse.click(...(await at(page, 200, 200)));
    const ids = points(await obj(page, 'a')).map(p => p.id);
    const [cx, cy] = await at(page, 300, 300);
    await page.keyboard.down('Control');
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 100, cy + 50, { steps: 6 });
    await page.mouse.up();
    await page.keyboard.up('Control');
    const after = points(await obj(page, 'a'));
    expect(after.map(p => p.id)).toEqual(ids);
    expect(after.map(p => [p.x, p.y])).not.toEqual(points(DOC.objects.a as unknown as GacObject).map(p => [p.x, p.y]));
  });
});

test.describe('S4 on touch', () => {
  test.use({ hasTouch: true });

  test('a 5 px wobble of a finger is a tap; 10 px is a drag', async ({ page }) => {
    await open(page);
    await look(page, 1, 400, 200);
    const s = await page.context().newCDPSession(page);
    const touch = async (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
      s.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
    const before = await steps(page);
    const [x, y] = await at(page, 200, 200);
    await touch('touchStart', x, y);
    await touch('touchMove', x + 3, y + 4);
    await touch('touchEnd', x + 3, y + 4);
    await expect.poll(() => selection(page)).toEqual(['a']);
    expect(tx(await obj(page, 'a'))).toEqual([0, 0]);
    expect(await steps(page)).toBe(before);

    await touch('touchStart', x, y);
    for (let i = 1; i <= 5; i++) await touch('touchMove', x + 2 * i, y);
    await touch('touchEnd', x + 10, y);
    await expect.poll(async () => tx(await obj(page, 'a'))[0]).not.toBe(0);
  });
});
