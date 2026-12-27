// The tool strip, Hand and Zoom (2.7), driven with the real mouse and keyboard.
import { expect, test, type Page } from '@playwright/test';
import './gac';
import { openStarter } from './helpers';

const cam = (page: Page) => page.evaluate(() => window.__gac.camera.get());
const tool = (page: Page) => page.evaluate(() => window.__gac.tools.get());
/** Waits until the camera stops moving. */
async function still(page: Page) {
  let last = '';
  await expect
    .poll(async () => {
      const now = JSON.stringify(await cam(page));
      const same = now === last;
      last = now;
      return same;
    }, { intervals: [150], timeout: 10_000 })
    .toBe(true);
}
const canvasBox = async (page: Page) => (await page.locator('.canvas-host canvas').first().boundingBox())!;
const layerAt = (page: Page) => page.evaluate(() => {
  const s = window.__gac.store.getState();
  const t = s.layers.find(l => l.id === s.selectedId)?.transform;
  return { x: t?.x ?? 0, y: t?.y ?? 0 };
});

test.beforeEach(async ({ page }) => {
  await openStarter(page);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
});

test('the keys and the strip pick tools; Esc goes back to Select', async ({ page }) => {
  const strip = page.getByRole('toolbar', { name: 'Tools' });
  await expect(strip.getByRole('button', { name: 'Select' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('KeyH');
  expect(await tool(page)).toBe('hand');
  await expect(strip.getByRole('button', { name: 'Hand' })).toHaveAttribute('aria-pressed', 'true');
  expect(await page.locator('.canvas-host').getAttribute('data-pan')).toBe('ready');
  // Z tapped (no click while held): the Zoom tool stays.
  await page.keyboard.press('KeyZ');
  expect(await tool(page)).toBe('zoom');
  expect(await page.locator('.canvas-host').getAttribute('data-zoom')).toBe('in');
  await page.keyboard.press('Escape');
  expect(await tool(page)).toBe('select');
  expect(await page.locator('.canvas-host').getAttribute('data-zoom')).toBeNull();
  await strip.getByRole('button', { name: 'Hand' }).click();
  expect(await tool(page)).toBe('hand');
  await page.keyboard.press('KeyV');
  expect(await tool(page)).toBe('select');
});

test('Hand: a left drag pans and moves no layer', async ({ page }) => {
  const box = await canvasBox(page);
  await page.keyboard.press('KeyH');
  const before = await cam(page);
  const from = [box.x + box.width / 2, box.y + box.height / 2] as const;
  await page.mouse.move(from[0], from[1]);
  await page.mouse.down();
  await page.mouse.move(from[0] + 80, from[1] + 40, { steps: 6 });
  await page.mouse.up();
  const after = await cam(page);
  expect(after.x - before.x).toBeCloseTo(80, 0);
  expect(after.y - before.y).toBeCloseTo(40, 0);
  expect(await layerAt(page)).toEqual({ x: 0, y: 0 });
});

test('Zoom: a drag frames the rectangle, centred to half a pixel', async ({ page }) => {
  const box = await canvasBox(page);
  await page.keyboard.press('KeyZ');
  const before = await cam(page);
  const a = [box.width * 0.3, box.height * 0.35] as const;
  const b = [box.width * 0.5, box.height * 0.5] as const;
  // The world rectangle under the drag, by the camera at the press.
  const w0 = [(a[0] - before.x) / before.k, (a[1] - before.y) / before.k];
  const w1 = [(b[0] - before.x) / before.k, (b[1] - before.y) / before.k];
  await page.mouse.move(box.x + a[0], box.y + a[1]);
  await page.mouse.down();
  await page.mouse.move(box.x + b[0], box.y + b[1], { steps: 6 });
  expect(await page.locator('.zoom-rect').count()).toBe(1);
  await page.mouse.up();
  expect(await page.locator('.zoom-rect').count()).toBe(0);
  await still(page);
  const t = await cam(page);
  const view = await page.evaluate(() => { const el = document.querySelector('.canvas-host')!; return { w: el.clientWidth, h: el.clientHeight }; });
  expect(t.k).toBeCloseTo(Math.min(view.w / (w1[0]! - w0[0]!), view.h / (w1[1]! - w0[1]!)), 3);
  // The rectangle's centre lands on the view's centre.
  const cx = ((w0[0]! + w1[0]!) / 2) * t.k + t.x, cy = ((w0[1]! + w1[1]!) / 2) * t.k + t.y;
  expect(Math.abs(cx - view.w / 2)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(cy - view.h / 2)).toBeLessThanOrEqual(0.5);
  // A click (no drag) steps one preset in, Alt one out.
  const k1 = t.k;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await still(page);
  expect((await cam(page)).k).toBeGreaterThan(k1);
  expect(await tool(page)).toBe('zoom');
});

test('a tool switch mid-drag puts the layer back and leaves no undo step', async ({ page }) => {
  await page.waitForFunction(() => !!window.__gac.handles());
  const box = await canvasBox(page);
  const l = (await page.evaluate(() => window.__gac.handles()))!;
  const from = [box.x + l.anchor[0] + 60, box.y + l.anchor[1] + 60] as const;
  const history = await page.evaluate(() => window.__gac.store.getHistory());
  await page.mouse.move(from[0], from[1]);
  await page.mouse.down();
  await page.mouse.move(from[0] + 100, from[1] + 50, { steps: 6 });
  expect((await layerAt(page)).x).not.toBe(0);
  await page.keyboard.press('KeyH');
  await page.mouse.move(from[0] + 140, from[1] + 70, { steps: 3 });
  await page.mouse.up();
  expect(await tool(page)).toBe('hand');
  expect(await layerAt(page)).toEqual({ x: 0, y: 0 });
  expect(await page.evaluate(() => window.__gac.store.getHistory())).toEqual(history);
});

test('the shape tools are one block; Zoom is in the zoom menu, not the strip', async ({ page }) => {
  const strip = page.getByRole('toolbar', { name: 'Tools' });
  await expect(strip.getByRole('button', { name: 'Zoom' })).toHaveCount(0);
  await expect(strip.getByRole('button', { name: 'Rectangle' })).toBeVisible();
  for (const name of ['Ellipse', 'Polygon', 'Star']) await expect(strip.getByRole('button', { name })).toHaveCount(0);
  // The block's menu picks Star; the block then shows it.
  await strip.getByRole('button', { name: 'More shapes' }).click();
  await page.getByRole('menuitem', { name: /Star/ }).click();
  expect(await tool(page)).toBe('star');
  await expect(strip.getByRole('button', { name: 'Star' })).toHaveAttribute('aria-pressed', 'true');
  // A shape key shows on the block too.
  await page.keyboard.press('KeyO');
  await expect(strip.getByRole('button', { name: 'Ellipse' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /View options/ }).click();
  await page.getByRole('menuitem', { name: /Zoom to area/ }).click();
  expect(await tool(page)).toBe('zoom');
});

test('Delete removes the selected shapes in one undo step; a locked one stays', async ({ page }) => {
  const ids = await page.evaluate(() => {
    const d = window.__gac.store.doc;
    const before = new Set(Object.keys(d.getState().doc.objects));
    window.__gac.tools.set('rect');
    return before.size;
  });
  const box = await canvasBox(page);
  // Two rectangles, drawn with the real mouse.
  for (const [x, y] of [[0.3, 0.3], [0.6, 0.6]] as const) {
    await page.mouse.move(box.x + box.width * x, box.y + box.height * y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * x + 60, box.y + box.height * y + 40, { steps: 5 });
    await page.mouse.up();
  }
  await page.keyboard.press('KeyV');
  const count = () => page.evaluate(() => Object.keys(window.__gac.store.doc.getState().doc.objects).length);
  expect(await count()).toBe(ids + 2);
  // Select both new shapes, then Delete.
  await page.evaluate(() => {
    const s = window.__gac.store.doc.getState();
    const fresh = s.doc.root.slice(-2);
    window.__gac.store.dispatch({ type: 'selectMany', ids: fresh });
  });
  await page.keyboard.press('Delete');
  expect(await count()).toBe(ids);
  await page.keyboard.press('Control+KeyZ');
  expect(await count()).toBe(ids + 2);
  // A locked shape is not deleted.
  await page.evaluate(() => {
    const s = window.__gac.store.doc.getState();
    const last = s.doc.root[s.doc.root.length - 1]!;
    type Lockable = { apply(r: (st: { doc: { objects: Record<string, { locked: boolean }> } }) => void, o: { label: string }): void };
    (window.__gac.store.doc as unknown as Lockable).apply(st => void (st.doc.objects[last]!.locked = true), { label: 'Lock' });
    window.__gac.store.dispatch({ type: 'selectMany', ids: [last] });
  });
  await page.keyboard.press('Backspace');
  expect(await count()).toBe(ids + 2);
});
