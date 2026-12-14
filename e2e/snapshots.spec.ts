import { expect, test, type Page } from '@playwright/test';
import './gac';
import { openStarter, settle } from './helpers';

const trigger = (page: Page) => page.getByRole('button', { name: /View options/ });
const png = (page: Page) => page.evaluate(() => window.__gac.readComposite()!.png);
// The badge or slider can update a frame before the canvas does: give the picture a moment.
const SHOWN = { timeout: 3_000 };
const layer = (page: Page) => page.evaluate(() => window.__gac.store.getState().layers[0]!);

/** How many pixels of two same-size PNGs differ (by more than `tol` in any channel), in a column range. */
async function differ(page: Page, a: string, b: string, from = 0, to = 1, tol = 0) {
  return page.evaluate(
    async ([a, b, from, to, tol]) => {
      const read = async (src: string) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const c = new OffscreenCanvas(img.width, img.height);
        const g = c.getContext('2d')!;
        g.drawImage(img, 0, 0);
        return { d: g.getImageData(0, 0, img.width, img.height).data, w: img.width, h: img.height };
      };
      const x = await read(a as string), y = await read(b as string);
      if (x.w !== y.w || x.h !== y.h) return -1;
      let n = 0;
      const x0 = Math.floor(x.w * (from as number)), x1 = Math.floor(x.w * (to as number));
      for (let row = 0; row < x.h; row++)
        for (let col = x0; col < x1; col++) {
          const i = (row * x.w + col) * 4;
          if (Math.abs(x.d[i]! - y.d[i]!) > (tol as number) || Math.abs(x.d[i + 1]! - y.d[i + 1]!) > (tol as number) || Math.abs(x.d[i + 2]! - y.d[i + 2]!) > (tol as number)) n++;
        }
      return n;
    },
    [a, b, from, to, tol] as const,
  );
}

/** At 100% with whole-pixel offsets, so the snapshot and the live picture are drawn the same way. */
async function actualSize(page: Page) {
  await page.evaluate(() => {
    const host = document.querySelector('.canvas-host')!;
    window.__gac.camera.set({ k: 1, x: Math.round(host.clientWidth / 2 - 540), y: Math.round(host.clientHeight / 2 - 540) });
  });
  await page.waitForTimeout(200);
  // A zoom change redraws the layer at the new sharpness: wait for it, so "before" is what a snapshot takes.
  await settle(page);
}

async function reseed(page: Page, seed: number) {
  const old = await png(page);
  await page.evaluate(s => {
    const st = window.__gac.store;
    st.dispatch({ type: 'set', id: st.getState().layers[0]!.id, patch: { seed: s } });
  }, seed);
  // Wait for the new seed's picture first: settle alone can see the old one twice on a busy machine.
  await expect.poll(() => png(page), { timeout: 30_000 }).not.toBe(old);
  await settle(page);
}

test.beforeEach(async ({ page }) => {
  await openStarter(page);
  await actualSize(page);
  await page.evaluate(() => ((window as unknown as { notReloaded: boolean }).notReloaded = true));
});

test('Shift+F5 takes a snapshot; holding F5 shows it, releasing shows live; F5 never reloads', async ({ page }) => {
  const before = await png(page);
  await page.keyboard.press('Shift+F5');
  expect(await page.evaluate(() => window.__gac.snapshots.count())).toBe(1);
  await reseed(page, 777);
  const live = await png(page);
  expect(await differ(page, before, live)).toBeGreaterThan(1000);

  await page.keyboard.down('F5');
  await expect(page.locator('.badge', { hasText: 'Snapshot ·' })).toBeVisible();
  await expect.poll(async () => differ(page, await png(page), before, 0, 1, 1), SHOWN).toBe(0);
  await page.keyboard.up('F5');
  await expect(page.locator('.badge', { hasText: 'Snapshot ·' })).toHaveCount(0);
  await expect.poll(async () => differ(page, await png(page), live, 0, 1, 1), SHOWN).toBe(0);
  expect(await page.evaluate(() => (window as unknown as { notReloaded?: boolean }).notReloaded)).toBe(true);
});

test('the split shows the snapshot left of the line and live to the right; arrows move it 8 px', async ({ page }) => {
  const before = await png(page);
  await page.keyboard.press('Shift+F5');
  await reseed(page, 778);
  const live = await png(page);
  await trigger(page).click();
  await page.getByRole('menuitemcheckbox', { name: /Split view/ }).click();
  await page.keyboard.press('Escape');
  const wipe = page.getByRole('slider', { name: /Snapshot split/ });
  await expect(wipe).toHaveAttribute('aria-valuenow', '50');
  // The line sits at the canvas centre, which is the artboard's centre at this camera.
  await expect.poll(async () => differ(page, await png(page), before, 0, 0.48, 1), SHOWN).toBe(0);
  expect(await differ(page, await png(page), live, 0.52, 1, 1)).toBe(0);
  const w = await page.locator('.canvas-host').evaluate(el => el.clientWidth);
  await wipe.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(wipe).toHaveAttribute('aria-valuenow', String(Math.round((0.5 + 16 / w) * 100)));
  await page.keyboard.press('Home');
  await expect(wipe).toHaveAttribute('aria-valuenow', '0');
  await expect.poll(async () => differ(page, await png(page), live, 0, 1, 1), SHOWN).toBe(0);
});

test('Restore settings puts the seed and values back as one undo step', async ({ page }) => {
  const s0 = await layer(page);
  await page.keyboard.press('Shift+F5');
  await reseed(page, 779);
  const rev = await page.evaluate(() => window.__gac.store.getHistory().revision);
  await trigger(page).click();
  await page.getByRole('menuitem', { name: /Snapshots \(1\)/ }).click();
  await page.getByRole('menuitem', { name: /Restore settings/ }).click();
  await expect.poll(async () => (await layer(page)).seed).toBe(s0.seed);
  expect(await page.evaluate(() => window.__gac.store.getHistory().revision)).toBe(rev + 1);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+KeyZ');
  expect((await layer(page)).seed).toBe(779);
});

test('50 snapshots keep 8 textures, and Clear all gives them back', async ({ page }) => {
  const stats = () => page.evaluate(() => ({ count: window.__gac.snapshots.count(), alive: window.__gac.snapshots.alive(), leaked: window.__gac.snapshots.leakedGpu(), gpu: window.__gac.snapshots.gpuTextures() }));
  for (let i = 0; i < 50; i++) await page.keyboard.press('Shift+F5');
  const full = await stats();
  console.log(`[snapshots] after 50: ${JSON.stringify(full)}`);
  expect(full).toMatchObject({ count: 8, alive: 8, leaked: 0 });
  await trigger(page).click();
  await page.getByRole('menuitem', { name: /Snapshots \(8\)/ }).click();
  await page.getByRole('menuitem', { name: 'Clear all' }).click();
  await expect.poll(stats).toMatchObject({ count: 0, alive: 0, leaked: 0 });
  console.log(`[snapshots] after Clear all: ${JSON.stringify(await stats())}`);
});

test('taking a snapshot leaves the live picture where it was on screen', async ({ page }) => {
  // Pixi's render() made the board a render group for good, and the camera then applied twice: the
  // live picture drew at zoom² and offset after the first snapshot (found at the Phase 0 gate).
  const row = (page: Page) =>
    page.evaluate(() => {
      const out: number[] = [];
      for (let x = 0; x < 700; x += 7) out.push(window.__gac.readScreenPixel(x, 300)[0]!);
      return out;
    });
  // Zoomed out and offset: at 100% with no offset, applying the camera twice changes nothing.
  await page.evaluate(() => window.__gac.camera.set({ x: 90, y: 40, k: 0.5 }));
  await settle(page);
  const before = await row(page);
  await page.keyboard.press('Shift+F5');
  await expect.poll(() => page.evaluate(() => window.__gac.snapshots.count())).toBe(1);
  await page.waitForTimeout(500);
  expect(await row(page)).toEqual(before);
});
