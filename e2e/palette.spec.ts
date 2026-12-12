import { expect, test, type Page } from '@playwright/test';
import pixelmatch from 'pixelmatch';
import './gac';
import { openStarter, readComposite, rgbaOf, settle } from './helpers';

// A sketch whose every colour comes from its palette: background, an ink square, accent dots.
const SKETCH = `export const params = { palette: { palette: 'chromotome/tundra3' } };
export const size = [400, 400];
export function draw({ ctx, width, height, params }) {
  const p = params.palette;
  ctx.fillStyle = p.background;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = p.ink;
  ctx.fillRect(100, 100, 200, 200);
  p.accents.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.fillRect(20 + i * 40, 20, 30, 30);
  });
}
`;

type Values = { palette: { id: string; background: string; ink: string } };
const values = (page: Page) => page.evaluate(() => (window.__gac.store.getState().layers[0] as unknown as { values: Values }).values);
const hex = (b: Buffer, w: number, x: number, y: number) => `#${[0, 1, 2].map(c => b[(y * w + x) * 4 + c]!.toString(16).padStart(2, '0')).join('')}`;

const DOC = {
  format: 'gen-art-canvas',
  version: 1,
  name: 'Palette',
  savedAt: '2026-12-12T00:00:00.000Z',
  artboard: { width: 400, height: 400 },
  duration: 600,
  loop: true,
  tracks: [],
  layers: [{ id: 'pal', name: 'Palette', runtime: 'canvas', p5: '2', code: SKETCH, seed: 1, visible: true, locked: false, opacity: 1, blend: 'normal', values: {}, transform: { x: 0, y: 0, scale: 1, rotation: 0, anchorX: 0.5, anchorY: 0.5 } }],
};

test.beforeEach(async ({ page }) => {
  await openStarter(page);
  await page.evaluate(doc => window.__gac.openProject(doc), DOC);
  await page.evaluate(() => window.__gac.store.dispatch({ type: 'select', id: 'pal' }));
  await expect.poll(async () => (await values(page))?.palette?.id).toBe('chromotome/tundra3');
  await settle(page);
});

test('picking a Wada palette changes the setting and the picture, and one undo puts it back', async ({ page }) => {
  await page.getByRole('button', { name: /Palette: Tundra3/ }).click();
  await page.getByRole('tab', { name: 'Wada' }).click();
  const before = (await page.evaluate(() => window.__gac.store.getHistory().revision));
  await page.getByRole('option', { name: /^1 · English Red/ }).click();
  await expect.poll(async () => (await values(page)).palette.id).toBe('wada/1');
  await page.keyboard.press('Escape');
  await settle(page);
  const shown = await readComposite(page);
  const px = await rgbaOf(page, shown!.png, shown!.width, shown!.height);
  // The ink square's centre is the palette's ink, wherever the camera put the artboard.
  const { palette } = await values(page);
  expect(hex(px, shown!.width, Math.round(shown!.width / 2), Math.round(shown!.height / 2))).toBe(palette.ink);
  expect(await page.evaluate(() => window.__gac.store.getHistory().revision)).toBe(before + 1);

  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await values(page)).palette.id).toBe('chromotome/tundra3');
});

test('the dice roll new seeds, and back and forward step through them, each one undo step', async ({ page }) => {
  const seed = () => page.evaluate(() => window.__gac.store.getState().layers[0]!.seed);
  const first = await seed();
  const roll = page.getByRole('button', { name: 'Roll a new seed' });
  const back = page.getByRole('button', { name: 'Previous seed' });
  const forward = page.getByRole('button', { name: 'Next seed' });
  await expect(back).toBeDisabled();
  await roll.click();
  await roll.click();
  const third = await seed();
  expect(third).not.toBe(first);
  await back.click();
  await back.click();
  expect(await seed()).toBe(first);
  await expect(back).toBeDisabled();
  await forward.click();
  await forward.click();
  expect(await seed()).toBe(third);
  await expect(forward).toBeDisabled();
  // Six quick seed changes, six undo steps.
  for (let i = 0; i < 6; i++) await page.evaluate(() => window.__gac.store.undo());
  expect(await seed()).toBe(first);
});

test('after a palette change, the PNG and the web page export show what the canvas shows', async ({ page, context }) => {
  await page.getByRole('button', { name: /Palette: Tundra3/ }).click();
  await page.getByRole('tab', { name: 'Ours' }).click();
  await page.getByRole('option', { name: 'Bauhaus primaries' }).click();
  await expect.poll(async () => (await values(page)).palette.id).toBe('gac/bauhaus');
  await page.keyboard.press('Escape');
  await settle(page);

  const W = 400;
  const png = await page.evaluate(w => window.__gac.exportFile('png', { width: w, height: w, artboard: { width: w, height: w } }), W);
  const a = await rgbaOf(page, png, W, W);
  expect(hex(a, W, 5, 390)).toBe('#f2ede4'); // background
  expect(hex(a, W, 200, 200)).toBe('#151515'); // ink
  expect(hex(a, W, 35, 35)).toBe('#d62828'); // first accent

  const html = await page.evaluate(w => window.__gac.exportHtml(w, w), W);
  const exported = await context.newPage();
  await exported.setViewportSize({ width: W, height: W });
  await exported.route('http://export.test/', r => r.fulfill({ body: html, contentType: 'text/html' }));
  await exported.goto('http://export.test/#paused');
  await exported.waitForFunction(() => [...document.querySelectorAll('iframe')].every(f => (f.contentWindow as unknown as { __ready?: unknown })?.__ready));
  await exported.waitForTimeout(500);
  const shot = `data:image/png;base64,${(await exported.locator('#stage').screenshot()).toString('base64')}`;
  const b = await rgbaOf(page, shot, W, W);
  expect(pixelmatch(a, b, undefined, W, W, { threshold: 0.1 }) / (W * W)).toBeLessThanOrEqual(0.001);
});
