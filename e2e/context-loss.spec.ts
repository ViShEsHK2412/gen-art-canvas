// A lost WebGL context is rebuilt from the document within 1 s (1.22, DECISION 1.E): the main canvas
// gets its pictures again, and a PixiJS sketch layer, whose drawing lived on its own GPU context, is
// run again at the frame shown.
import { expect, test, type Page } from '@playwright/test';
import './gac';

const fixed = (value: unknown) => ({ value, main: { kind: 'fixed' }, extras: [] });
const base = (id: string) => ({
  id,
  name: id,
  visible: true,
  computed: true,
  locked: false,
  opacity: fixed(1),
  blend: 'normal',
  transform: { x: fixed(0), y: fixed(0), scale: fixed(1), rotation: fixed(0), scaleX: fixed(1), scaleY: fixed(1), anchorX: 0.5, anchorY: 0.5 },
  mask: 'off',
  seed: 1,
  modifiers: [],
});
const square = (id: string, x0: number, x1: number, color: string) => ({
  ...base(id),
  kind: 'shape',
  source: { kind: 'path', paths: [{ id: `p-${id}`, closed: true, nextId: 4, chunks: [[[x0, x0], [x1, x0], [x1, x1], [x0, x1]].map(([x, y], i) => ({ id: i, x, y, in: null, out: null, mode: 'corner' }))] }] },
  style: { items: [{ id: `f-${id}`, type: 'fill', on: true, opacity: fixed(1), blend: 'normal', clip: 'none', feather: fixed(0), offset: { x: fixed(0), y: fixed(0) }, paint: { kind: 'solid', color: fixed(color) } }], fillRule: 'nonzero', opacity: fixed(1), blend: 'normal', effects: [] },
});
const sketch = (id: string, runtime: 'canvas' | 'pixi', code: string) => ({ ...base(id), kind: 'sketch', runtime, p5: '2', libraries: [], code, params: {} });
// A white Shape on the left, a red canvas sketch square in the middle, a green Pixi square on the right.
const DOC = {
  format: 'gen-art-canvas',
  version: 2,
  name: 'Context loss',
  artboard: { width: 300, height: 100 },
  duration: 30,
  loop: true,
  root: ['shape', 'red', 'green'],
  objects: {
    shape: square('shape', 10, 90, '#ffffff'),
    red: sketch('red', 'canvas', "export const size = [300, 100];\nexport function draw({ ctx }) {\n  ctx.fillStyle = '#ff0000';\n  ctx.fillRect(110, 10, 80, 80);\n}\n"),
    // Drawn once into a render texture in setup: a picture that lives only on the GPU, as sketches
    // that build textures do. Pixi cannot restore it after a loss; only running the sketch again can.
    green: sketch('green', 'pixi', "export const size = [300, 100];\nexport function setup({ app, PIXI }) {\n  const rt = PIXI.RenderTexture.create({ width: 80, height: 80 });\n  app.renderer.render({ container: new PIXI.Graphics().rect(0, 0, 80, 80).fill(0x00ff00), target: rt });\n  const s = new PIXI.Sprite(rt);\n  s.position.set(210, 10);\n  app.stage.addChild(s);\n}\nexport function draw() {}\n"),
  },
  assets: {},
  markers: [],
};

/** The colour shown at world (x, y), read from a screenshot: what is on screen, not a fresh render. */
async function shown(page: Page, points: [number, number][]): Promise<number[][]> {
  const t = await page.evaluate(() => window.__gac.camera.get());
  const box = (await page.locator('canvas[aria-hidden="true"]').first().boundingBox())!;
  const png = (await page.screenshot()).toString('base64');
  const at = points.map(([x, y]) => [Math.round(box.x + x * t.k + t.x), Math.round(box.y + y * t.k + t.y)] as const);
  return page.evaluate(
    async ([png, at]) => {
      const b = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
      const c = new OffscreenCanvas(b.width, b.height).getContext('2d')!;
      c.drawImage(b, 0, 0);
      return at.map(([x, y]) => [...c.getImageData(x, y, 1, 1).data].slice(0, 3));
    },
    [png, at] as const,
  );
}

// Off-centre, away from the selection box and anything shown in the middle of the artboard.
const POINTS: [number, number][] = [
  [25, 25],
  [125, 75],
  [275, 25],
];
const WANT = [
  [255, 255, 255],
  [255, 0, 0],
  [0, 255, 0],
];
const near = (a: number[][]) => a.every((p, i) => p.every((v, k) => Math.abs(v - WANT[i]![k]!) <= 8));

test('the main canvas rebuilds its picture within 1 s of a lost context coming back', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.openProject && !!window.__gac.glContext);
  await page.evaluate(d => window.__gac.openProject(d), DOC);
  await page.evaluate(() => window.__gac.store.dispatch({ type: 'select', id: null }));
  await expect.poll(async () => JSON.stringify(await shown(page, POINTS)), { timeout: 30_000 }).toBe(JSON.stringify(WANT));

  await page.evaluate(() => window.__gac.glContext.lose());
  await page.waitForFunction(() => window.__gac.glContext.lost());
  await page.waitForTimeout(200);
  const t0 = Date.now();
  await page.evaluate(() => window.__gac.glContext.restore());
  await expect.poll(async () => near(await shown(page, POINTS)), { timeout: 5_000, intervals: [50] }).toBe(true);
  const ms = Date.now() - t0;
  console.log(`[context-loss] main canvas back in ${ms} ms`);
  expect(ms).toBeLessThan(1000);
});

test('a PixiJS sketch layer whose context is lost runs again, at the frame shown, within 1 s', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.openProject && !!window.__gac.loseLayerContext && !!window.__gac.camera);
  await page.evaluate(d => window.__gac.openProject(d), DOC);
  await page.evaluate(() => window.__gac.store.dispatch({ type: 'select', id: null }));
  await expect.poll(async () => near(await shown(page, POINTS)), { timeout: 30_000 }).toBe(true);
  const lostBefore = await page.evaluate(() => window.__gac.perf.contexts.lostCount());
  const startsBefore = await page.evaluate(() => window.__gac.layerStarts('green'));

  const t0 = Date.now();
  await page.evaluate(() => window.__gac.loseLayerContext('green'));
  await page.waitForFunction(n => window.__gac.perf.contexts.lostCount() > n, lostBefore);
  // The layer runs again (pixels alone cannot tell: the canvas keeps showing the last picture), and
  // at a new frame it draws its square: the texture its setup made exists again.
  await expect.poll(() => page.evaluate(() => window.__gac.layerStarts('green')), { timeout: 5_000, intervals: [20] }).toBe(startsBefore + 1);
  await page.evaluate(() => window.__gac.transport.seek(5));
  await expect.poll(async () => near(await shown(page, POINTS)), { timeout: 5_000, intervals: [50] }).toBe(true);
  const ms = Date.now() - t0;
  console.log(`[context-loss] Pixi layer back in ${ms} ms`);
  expect(ms).toBeLessThan(1000);
  // A seek can start an exact replay beside it for a moment; then one context, the lost one given back.
  await expect.poll(() => page.evaluate(() => window.__gac.perf.contexts.live('pixi-layer')), { timeout: 10_000 }).toBe(1);
});
