// Crisp replay and Draft quality (1.16).
import { expect, test, type Page } from '@playwright/test';
import pixelmatch from 'pixelmatch';
import './gac';
import { openStarter, rgbaOf } from './helpers';

type Run = { asked: number; started: number; done: number; layers: { id: string; density: number; frame: number }[] };
type Slot = { w: number; h: number; pw: number; ph: number; density: number; crisp: string | null };
type Crisp = { log(): Run[]; busy(): boolean; slot(id: string): Slot | null; picture(id: string): string | null };
const crisp = (page: Page) => page.evaluate(() => (window.__gac as unknown as { crisp: Crisp }).crisp.log());
const slot = (page: Page, id: string) => page.evaluate(id => (window.__gac as unknown as { crisp: Crisp }).crisp.slot(id), id);
const selected = (page: Page) => page.evaluate(() => window.__gac.store.getState().selectedId!);

/** Zooms to `k` with the artboard's centre in the middle of the canvas; returns when (page clock). */
const zoomTo = (page: Page, k: number) =>
  page.evaluate(k => {
    const host = document.querySelector('.canvas-host')!.getBoundingClientRect();
    window.__gac.camera.set({ k, x: host.width / 2 - 540 * k, y: host.height / 2 - 540 * k });
    return performance.now();
  }, k);

/** The crisp run asked for after `t`, once it has finished. */
async function runAfter(page: Page, t: number): Promise<Run> {
  await page.waitForFunction(t => (window.__gac as unknown as { crisp: Crisp }).crisp.log().some(r => r.asked >= t && r.done > 0), t, { timeout: 60_000 });
  return (await crisp(page)).find(r => r.asked >= t && r.done > 0)!;
}

// V3: paused, 150 ms after the last zoom step, a 1080² p5 layer is replayed at the density the zoom
// needs, and the crisp picture is exactly a PNG export at that density.
test('V3: a paused layer turns crisp 150 ms after the zoom rests, equal to an export at that density', async ({ page }) => {
  test.setTimeout(180_000);
  await openStarter(page);
  const id = await selected(page);
  expect((await slot(page, id))!.density).toBe(1);

  // Several zoom steps 50 ms apart: only the last one starts a replay.
  let t = 0;
  for (const k of [1.4, 1.8, 2.2]) {
    t = await zoomTo(page, k);
    await page.waitForTimeout(50);
  }
  const run = await runAfter(page, t);
  const startedAfter = run.started - run.asked, took = run.done - run.started;
  console.log(`[crisp] started ${startedAfter.toFixed(0)} ms after the last zoom step, done in ${took.toFixed(0)} ms at ${run.layers.map(l => `${l.density}×`).join(', ')}`);
  // The timer is 150 ms; a display frame of slack for the timer task itself.
  expect(startedAfter).toBeGreaterThanOrEqual(150);
  expect(startedAfter).toBeLessThanOrEqual(150 + 17);
  expect(run.layers).toEqual([{ id, density: 3, frame: 0 }]);
  // 1 s is V3's figure for a cold p5 worker on a GPU; SwiftShader boots the worker slower.
  expect.soft(took, 'crisp replay of a 1080² p5 layer').toBeLessThanOrEqual(1000);

  const s = (await slot(page, id))!;
  expect([s.density, s.pw, s.ph, s.w]).toEqual([3, 3240, 3240, 1080]);
  expect(s.crisp).not.toBeNull();

  const shown = (await page.evaluate(id => (window.__gac as unknown as { crisp: Crisp }).crisp.picture(id), id))!;
  const png = await page.evaluate(() => window.__gac.exportFile('png', { width: 3240, height: 3240, artboard: { width: 1080, height: 1080 }, density: 3, background: 'transparent' }));
  const a = await rgbaOf(page, shown, 3240, 3240), b = await rgbaOf(page, png, 3240, 3240);
  expect(pixelmatch(a, b, undefined, 3240, 3240, { threshold: 0 })).toBe(0);

  // Zooming out keeps the crisp picture; back in to the same zoom, the cache answers with no replay.
  const before = (await crisp(page)).length;
  await zoomTo(page, 1);
  await page.waitForTimeout(400);
  await zoomTo(page, 2.2);
  await page.waitForTimeout(400);
  expect((await crisp(page)).length).toBe(before);
  expect((await slot(page, id))!.density).toBe(3);
});

test('playing never replays crisp; a new picture while paused is sharpened again', async ({ page }) => {
  test.setTimeout(180_000);
  await openStarter(page);
  const id = await selected(page);
  await page.evaluate(() => window.__gac.transport.play());
  const t = await zoomTo(page, 2.2);
  await page.waitForTimeout(800);
  expect((await crisp(page)).filter(r => r.asked >= t)).toEqual([]);
  expect((await slot(page, id))!.density).toBe(1);

  // Paused at another frame: the layer is replayed crisp at that frame.
  const t2 = await page.evaluate(() => {
    window.__gac.transport.pause();
    window.__gac.transport.seek(12);
    return performance.now();
  });
  const run = await runAfter(page, t2);
  expect(run.layers[0]).toMatchObject({ id, density: 3, frame: 12 });
  await expect.poll(async () => (await slot(page, id))!.density).toBe(3);
});

test('Draft halves the backing size; Full restores it', async ({ page }) => {
  test.setTimeout(180_000);
  await openStarter(page);
  const id = await selected(page);
  /** Opens the menu if it is closed (a radio leaves it open) and picks a quality. */
  const choose = async (label: 'Draft' | 'Full') => {
    if (!(await page.getByRole('menu').first().isVisible())) await page.getByRole('button', { name: /View options/ }).click();
    await page.getByRole('menuitem', { name: 'Quality' }).hover();
    await page.getByRole('menuitemradio', { name: label }).click();
  };
  await choose('Draft');
  await expect.poll(async () => (await slot(page, id))?.pw, { timeout: 60_000 }).toBe(540);
  const s = (await slot(page, id))!;
  // The same layer size on the artboard: 1080 units, half the pixels.
  expect([s.w, s.h, s.density]).toEqual([1080, 1080, 0.5]);
  expect(await page.evaluate(() => window.__gac.store.getState().layers.length)).toBe(1);

  await choose('Full');
  await expect.poll(async () => (await slot(page, id))?.pw, { timeout: 60_000 }).toBe(1080);
});
