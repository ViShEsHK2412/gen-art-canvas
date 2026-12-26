// The transform handles on the Pixi overlay (1.15), driven with the real mouse and keyboard: move,
// Shift-move along one axis, scale about the anchor, rotate in 15° steps, nudge, and locked layers.
import { expect, test, type Page } from '@playwright/test';
import './gac';
import { openStarter } from './helpers';

/** The selected layer's transform, or (since a press on a locked layer selects nothing, 2.8) layer `id`'s. */
const transform = (page: Page, id?: string) => page.evaluate(id => {
  const s = window.__gac.store.getState();
  return s.layers.find(l => l.id === (id ?? s.selectedId))!.transform ?? { x: 0, y: 0, scale: 1, rotation: 0 };
}, id);

/** The handles, in page px (the canvas's offset added). */
async function handles(page: Page) {
  await page.waitForFunction(() => !!window.__gac.handles());
  const box = (await page.locator('.canvas-host canvas').first().boundingBox())!;
  const l = (await page.evaluate(() => window.__gac.handles()))!;
  const at = ([x, y]: readonly [number, number]) => [box.x + x, box.y + y] as const;
  const c = l.corners[2]!;
  return { l, at, corner: at([c.x + c.size / 2, c.y + c.size / 2]), knob: at([l.knob.x, l.knob.y]), anchor: at(l.anchor) };
}

async function dragFrom(page: Page, from: readonly [number, number], to: readonly [number, number], shift = false) {
  await page.mouse.move(from[0], from[1]);
  if (shift) await page.keyboard.down('Shift');
  await page.mouse.down();
  // Several steps, as a hand would.
  await page.mouse.move(to[0], to[1], { steps: 6 });
  await page.mouse.up();
  if (shift) await page.keyboard.up('Shift');
}

test('the handles move, scale, rotate and nudge the selected layer', async ({ page }) => {
  await openStarter(page);
  const k = await page.evaluate(() => window.__gac.camera.get().k);
  let h = await handles(page);

  // Move: inside the box (off the anchor), 100 × 50 screen px.
  const inside = [h.anchor[0] + 60, h.anchor[1] + 60] as const;
  await dragFrom(page, inside, [inside[0] + 100, inside[1] + 50]);
  let t = await transform(page);
  expect(t.x).toBeCloseTo(100 / k, -1);
  expect(t.y).toBeCloseTo(50 / k, -1);
  // The handles followed the layer.
  const moved = await handles(page);
  expect(moved.anchor[0] - h.anchor[0]).toBeCloseTo(100, -0.5);

  // Shift-move: along the longer axis only.
  h = moved;
  const before = await transform(page);
  await dragFrom(page, [h.anchor[0] + 60, h.anchor[1] + 60], [h.anchor[0] + 140, h.anchor[1] + 70], true);
  t = await transform(page);
  expect(t.y).toBe(before.y);
  expect(t.x).not.toBe(before.x);

  // Scale: back in place (every handle on screen), then the bottom-right corner pulled halfway to the anchor.
  const id = (await page.evaluate(() => window.__gac.store.getState().selectedId))!;
  await page.evaluate(id => window.__gac.store.dispatch({ type: 'transform', id, patch: { x: 0, y: 0 } }), id);
  await page.waitForFunction(() => window.__gac.store.getState().layers[0]!.transform?.x === 0);
  h = await handles(page);
  const half = [(h.anchor[0] + h.corner[0]) / 2, (h.anchor[1] + h.corner[1]) / 2] as const;
  await dragFrom(page, h.corner, half);
  t = await transform(page);
  expect(t.scale).toBeCloseTo(0.5, 1);

  // Undo the scale so the knob stays on screen, then rotate a quarter turn about the anchor with Shift.
  await page.evaluate(id => window.__gac.store.dispatch({ type: 'transform', id, patch: { scale: 1 } }), id);
  h = await handles(page);
  const r = Math.hypot(h.knob[0] - h.anchor[0], h.knob[1] - h.anchor[1]);
  await dragFrom(page, h.knob, [h.anchor[0] + r * 0.98, h.anchor[1] + r * 0.12], true);
  t = await transform(page);
  expect(t.rotation % 15).toBe(0);
  expect(t.rotation).toBe(90);

  // Nudge: the handles hold focus after a drag; arrows move 1, Shift-arrows 10.
  const n0 = await transform(page);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowDown');
  t = await transform(page);
  expect([t.x - n0.x, t.y - n0.y]).toEqual([1, 10]);
});

test('a locked layer shows a dashed box that nothing grabs', async ({ page }) => {
  await openStarter(page);
  const id = (await page.evaluate(() => window.__gac.store.getState().selectedId))!;
  await page.evaluate(id => window.__gac.store.dispatch({ type: 'set', id, patch: { locked: true } }), id);
  await page.waitForFunction(() => window.__gac.handles()?.locked === true);
  const h = await handles(page);
  const t0 = await transform(page, id);
  await dragFrom(page, [h.anchor[0] + 60, h.anchor[1] + 60], [h.anchor[0] + 160, h.anchor[1] + 60]);
  await dragFrom(page, h.corner, [h.corner[0] + 80, h.corner[1] + 80]);
  expect(await transform(page, id)).toEqual(t0);
  // No grab cursor over a locked box.
  await page.mouse.move(h.anchor[0] + 60, h.anchor[1] + 60);
  expect(await page.locator('.canvas-host').getAttribute('data-grip')).toBeNull();
});

test('the handles grab only on the canvas: Space-drag still pans', async ({ page }) => {
  await openStarter(page);
  const h = await handles(page);
  const t0 = await transform(page);
  const c0 = await page.evaluate(() => window.__gac.camera.get());
  await page.mouse.move(h.anchor[0] + 60, h.anchor[1] + 60);
  await page.keyboard.down('Space');
  await page.mouse.down();
  await page.mouse.move(h.anchor[0] + 160, h.anchor[1] + 60, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up('Space');
  expect(await transform(page)).toEqual(t0);
  const c1 = await page.evaluate(() => window.__gac.camera.get());
  expect(c1.x - c0.x).toBeCloseTo(100, -0.5);
});
