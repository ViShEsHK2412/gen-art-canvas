import { expect, test, type Page } from '@playwright/test';
import './gac';
import { openStarter } from './helpers';

const cam = (page: Page) => page.evaluate(() => window.__gac.camera.get());
const playing = (page: Page) => page.getByRole('button', { name: 'Pause (Space)' }).isVisible();
/** Waits until the camera stops moving (its animations take a few frames, longer under load). */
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
/** Nothing focused, as after clicking empty space. */
const blur = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

test.beforeEach(async ({ page }) => {
  await openStarter(page);
  await blur(page);
});

/**
 * A Space tap of `ms`, dispatched in the page: key events sent through the browser's remote-control
 * channel can take over 200 ms to arrive when every test runs at once, which would make any tap a hold.
 */
const tap = (page: Page, ms = 60) =>
  page.evaluate(async ms => {
    const opts = { code: 'Space', key: ' ', bubbles: true, cancelable: true };
    document.body.dispatchEvent(new KeyboardEvent('keydown', opts));
    await new Promise(r => setTimeout(r, ms));
    document.body.dispatchEvent(new KeyboardEvent('keyup', opts));
  }, ms);

// V8: Space is tap to play, hold to pan.
test('a quick Space tap toggles play', async ({ page }) => {
  expect(await playing(page)).toBe(false);
  await tap(page);
  await expect(page.getByRole('button', { name: 'Pause (Space)' })).toBeVisible();
  await tap(page, 0);
  await expect(page.getByRole('button', { name: 'Play (Space)' })).toBeVisible();
  // The real keyboard too, when the browser is not busy.
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Pause (Space)' })).toBeVisible();
});

test('Space held with a 100 px drag pans and does not toggle play', async ({ page }) => {
  const box = (await page.locator('canvas').first().boundingBox())!;
  const x = Math.round(box.x + box.width / 2), y = Math.round(box.y + box.height / 2);
  const before = await cam(page);
  await page.mouse.move(x, y);
  await page.keyboard.down('Space');
  await page.waitForTimeout(150);
  await page.mouse.down();
  await page.mouse.move(x + 50, y + 20, { steps: 5 });
  await page.mouse.move(x + 100, y + 40, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(250);
  await page.keyboard.up('Space');
  await page.waitForTimeout(100);
  const after = await cam(page);
  expect(after.x - before.x).toBeCloseTo(100, 0);
  expect(after.y - before.y).toBeCloseTo(40, 0);
  // The selected layer did not move with it.
  expect(await page.evaluate(() => window.__gac.store.getState().layers.every(l => !l.transform || (l.transform.x === 0 && l.transform.y === 0)))).toBe(true);
  expect(await playing(page)).toBe(false);
});

test('Space held 400 ms without moving does nothing', async ({ page }) => {
  const before = await cam(page);
  await page.keyboard.down('Space');
  await page.waitForTimeout(400);
  await page.keyboard.up('Space');
  await page.waitForTimeout(100);
  expect(await playing(page)).toBe(false);
  expect(await cam(page)).toEqual(before);
});

test('Space and the zoom keys in a text field type', async ({ page }) => {
  await page.evaluate(() => {
    const i = document.createElement('input');
    i.id = 'probe';
    document.body.append(i);
  });
  const before = await cam(page);
  await page.locator('#probe').pressSequentially('a b');
  await page.keyboard.press('Shift+Digit1');
  expect(await page.locator('#probe').inputValue()).toBe('a b!');
  expect(await playing(page)).toBe(false);
  expect(await cam(page)).toEqual(before);
});

test('Ctrl+= zooms the canvas, not the page', async ({ page }) => {
  const dpr = await page.evaluate(() => devicePixelRatio);
  const before = await cam(page);
  await page.keyboard.press('Control+Equal');
  await still(page);
  expect(await page.evaluate(() => devicePixelRatio)).toBe(dpr);
  expect((await cam(page)).k).toBeGreaterThan(before.k);
  await page.keyboard.press('Control+Minus');
  await page.keyboard.press('Control+Minus');
  await still(page);
  expect((await cam(page)).k).toBeLessThan(before.k);
});

test('Shift+0, Shift+1 and Shift+2 give 100%, fit and fit selection', async ({ page }) => {
  const host = await page.evaluate(() => {
    const h = document.querySelector('.canvas-host')!;
    return { w: h.clientWidth, h: h.clientHeight, a: window.__gac.readComposite()!.artboard };
  });
  await page.keyboard.press('Shift+Digit0');
  await still(page);
  expect((await cam(page)).k).toBe(1);
  await page.keyboard.press('Shift+Digit1');
  await still(page);
  const fitK = Math.min((host.w - 96) / host.a.width, (host.h - 96) / host.a.height);
  expect((await cam(page)).k).toBeCloseTo(fitK, 6);
  // The starter layer fills the artboard, so fitting it uses its 64 px padding.
  await page.keyboard.press('Shift+Digit2');
  await still(page);
  const selK = Math.min((host.w - 128) / host.a.width, (host.h - 128) / host.a.height);
  expect((await cam(page)).k).toBeCloseTo(selK, 6);
});

test('double-clicking the zoom badge fits the artboard', async ({ page }) => {
  await page.keyboard.press('Shift+Digit0');
  await still(page);
  await page.locator('.canvas-host').getByText('100%', { exact: true }).dblclick();
  await still(page);
  expect((await cam(page)).k).toBeLessThan(1);
});

test('Z held: a click zooms in at the point (Alt: out) and moves no layer', async ({ page }) => {
  const box = (await page.locator('canvas').first().boundingBox())!;
  const x = Math.round(box.x + box.width * 0.4), y = Math.round(box.y + box.height * 0.5);
  const before = await cam(page);
  await page.mouse.move(x, y);
  await page.keyboard.down('KeyZ');
  expect(await page.locator('.canvas-host').getAttribute('data-zoom')).toBe('in');
  await page.mouse.click(x, y);
  await still(page);
  const zin = await cam(page);
  expect(zin.k).toBeGreaterThan(before.k);
  // The point under the cursor stays put.
  const local = [x - box.x, y - box.y];
  expect(((local[0]! - zin.x) / zin.k) - ((local[0]! - before.x) / before.k)).toBeCloseTo(0, 3);
  await page.keyboard.down('Alt');
  await page.mouse.click(x, y);
  await still(page);
  await page.keyboard.up('Alt');
  await page.keyboard.up('KeyZ');
  expect((await cam(page)).k).toBeLessThan(zin.k);
  expect(await page.locator('.canvas-host').getAttribute('data-zoom')).toBeNull();
  expect(await page.evaluate(() => window.__gac.store.getState().layers.every(l => !l.transform || (l.transform.x === 0 && l.transform.y === 0)))).toBe(true);
});
