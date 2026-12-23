// Pointer gestures (1.17): a handle drag is one gesture that re-applies from its start every frame and
// makes one undo step; a wobble under 4 px is not a drag; Esc puts it back; Shift snaps at once; a held
// arrow key is one step. (Undo and redo on document M reaching the settled picture in 100 ms is a
// speed check on the production build: perf/undo-m.spec.ts.)
import { expect, test, type Page } from '@playwright/test';
import './gac';
import { openStarter } from './helpers';

type Doc = { getHistory(): { entries: unknown[] } };
const entries = (page: Page) => page.evaluate(() => (window.__gac.store.doc as unknown as Doc).getHistory().entries.length);
const transform = (page: Page) =>
  page.evaluate(() => {
    const s = window.__gac.store.getState();
    return s.layers.find(l => l.id === s.selectedId)!.transform ?? { x: 0, y: 0, scale: 1, rotation: 0 };
  });

/** The handles in page px. */
async function handles(page: Page) {
  await page.waitForFunction(() => !!window.__gac.handles());
  const box = (await page.locator('.canvas-host canvas').first().boundingBox())!;
  const l = (await page.evaluate(() => window.__gac.handles()))!;
  const at = ([x, y]: readonly [number, number]) => [box.x + x, box.y + y] as const;
  return { anchor: at(l.anchor), knob: at([l.knob.x, l.knob.y]) };
}

test('a 300-move drag is one undo step, and undo restores the exact start', async ({ page }) => {
  await openStarter(page);
  const start = await transform(page);
  const before = await entries(page);
  const h = await handles(page);
  const [x0, y0] = [h.anchor[0] + 60, h.anchor[1] + 60];
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (let i = 1; i <= 300; i++) await page.mouse.move(x0 + i * 0.5, y0 + Math.sin(i / 20) * 30);
  await page.mouse.up();
  const moved = await transform(page);
  expect(moved.x).not.toBe(start.x);
  expect(await entries(page)).toBe(before + 1);
  await page.evaluate(() => window.__gac.store.undo());
  expect(await transform(page)).toEqual(start);
  expect(await entries(page)).toBe(before + 1); // the entry is still there, to redo
});

test('a 3 px wobble is not a drag: no change, no undo step', async ({ page }) => {
  await openStarter(page);
  const start = await transform(page);
  const before = await entries(page);
  const h = await handles(page);
  const [x0, y0] = [h.anchor[0] + 60, h.anchor[1] + 60];
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (const [dx, dy] of [[1, 0], [3, 0], [-2, 2], [0, -3], [2, 1]]) await page.mouse.move(x0 + dx!, y0 + dy!);
  await page.mouse.up();
  expect(await transform(page)).toEqual(start);
  expect(await entries(page)).toBe(before);
});

test('Esc mid-drag puts the layer back and leaves no undo step', async ({ page }) => {
  await openStarter(page);
  const start = await transform(page);
  const before = await entries(page);
  const h = await handles(page);
  const [x0, y0] = [h.anchor[0] + 60, h.anchor[1] + 60];
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move(x0 + 120, y0 + 40, { steps: 8 });
  await expect.poll(async () => (await transform(page)).x).not.toBe(start.x);
  await page.keyboard.press('Escape');
  expect(await transform(page)).toEqual(start);
  // Moving on and releasing after Esc changes nothing.
  await page.mouse.move(x0 + 200, y0, { steps: 4 });
  await page.mouse.up();
  expect(await transform(page)).toEqual(start);
  expect(await entries(page)).toBe(before);
});

test('Shift pressed mid-drag snaps the rotation to 15° at once, with no pointer move', async ({ page }) => {
  await openStarter(page);
  const h = await handles(page);
  await page.mouse.move(h.knob[0], h.knob[1]);
  await page.mouse.down();
  // A quarter turn and a bit, about the anchor: not a multiple of 15°.
  const r = Math.hypot(h.knob[0] - h.anchor[0], h.knob[1] - h.anchor[1]);
  const a = Math.atan2(h.knob[1] - h.anchor[1], h.knob[0] - h.anchor[0]) + (97 * Math.PI) / 180;
  await page.mouse.move(h.anchor[0] + r * Math.cos(a), h.anchor[1] + r * Math.sin(a), { steps: 10 });
  await expect.poll(async () => Math.abs((await transform(page)).rotation % 15) > 0.5).toBe(true);
  // Shift down: the recipe runs in the key's own event, before any frame or pointer event. A listener
  // after the canvas's reads the rotation in that same event.
  await page.evaluate(() => {
    const w = window as unknown as { snapped?: number };
    window.addEventListener(
      'keydown',
      () => {
        const s = window.__gac.store.getState();
        w.snapped = s.layers.find(l => l.id === s.selectedId)!.transform!.rotation;
      },
      { once: true },
    );
  });
  await page.keyboard.down('Shift');
  const snapped = await page.evaluate(() => (window as unknown as { snapped?: number }).snapped);
  expect(snapped).toBeDefined();
  expect(Math.abs(snapped! % 15)).toBe(0);
  await page.keyboard.up('Shift');
  await page.mouse.up();
});

test('20 held-arrow repeats make one undo step', async ({ page }) => {
  await openStarter(page);
  const start = await transform(page);
  const before = await entries(page);
  await page.locator('.transform-focus').focus();
  for (let i = 0; i < 20; i++) await page.keyboard.down('ArrowRight');
  await page.keyboard.up('ArrowRight');
  expect((await transform(page)).x).toBe(start.x + 20);
  expect(await entries(page)).toBe(before + 1);
});
