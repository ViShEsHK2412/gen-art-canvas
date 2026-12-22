import { expect, test } from '@playwright/test';
import './gac';

type Gac = {
  openProject(raw: unknown): Promise<void>;
  readScreenPixel(x: number, y: number): number[];
  camera: { get(): { x: number; y: number; k: number } };
  evaluator?: { settled(): { runs: unknown[]; live: unknown[]; result: { live: unknown[] } | null }; display: { setLive(ids: string[]): void } };
};

const fixed = (value: unknown) => ({ value, main: { kind: 'fixed' }, extras: [] });
const square = (id: string, x0: number, y0: number, x1: number, y1: number, color: string, opacity = 1) => ({
  id,
  name: id,
  kind: 'shape',
  visible: true,
  computed: true,
  locked: false,
  opacity: fixed(opacity),
  blend: 'normal',
  transform: { x: fixed(0), y: fixed(0), scale: fixed(1), rotation: fixed(0), scaleX: fixed(1), scaleY: fixed(1), anchorX: 0.5, anchorY: 0.5 },
  mask: 'off',
  seed: 1,
  modifiers: [],
  source: {
    kind: 'path',
    paths: [{ id: `p-${id}`, closed: true, nextId: 4, chunks: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y], i) => ({ id: i, x, y, in: null, out: null, mode: 'corner' }))] }],
  },
  style: { items: [{ id: `f-${id}`, type: 'fill', on: true, opacity: fixed(1), blend: 'normal', clip: 'none', feather: fixed(0), offset: { x: fixed(0), y: fixed(0) }, paint: { kind: 'solid', color: fixed(color) } }], fillRule: 'nonzero', opacity: fixed(1), blend: 'normal', effects: [] },
});

const doc = {
  format: 'gen-art-canvas',
  version: 2,
  name: 'Display',
  artboard: { width: 400, height: 400 },
  duration: 120,
  loop: true,
  root: ['red', 'half'],
  objects: { red: square('red', 0, 0, 400, 400, '#ff0000'), half: square('half', 100, 100, 300, 300, '#ffffff', 0.5) },
  assets: {},
  markers: [],
};

// 1.15: the settled layer shows the evaluator's runs on the canvas; a live object is drawn by the
// live layer instead of the run, never both (a half-transparent shape would show doubled alpha).
test('vector runs show on the canvas, and a live shape is never drawn twice', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.openProject && !!window.__gac.camera);
  await page.evaluate(d => (window.__gac as unknown as Gac).openProject(d), doc);
  await page.waitForFunction(() => ((window.__gac as unknown as Gac).evaluator?.settled().runs.length ?? 0) === 1);
  const probe = (wx: number, wy: number) =>
    page.evaluate(
      ([x, y]) => {
        const g = window.__gac as unknown as Gac;
        const t = g.camera.get();
        return g.readScreenPixel(x! * t.k + t.x, y! * t.k + t.y);
      },
      [wx, wy],
    );
  await expect.poll(() => probe(50, 50)).toEqual([255, 0, 0, 255]);
  const settledCentre = await probe(200, 200);
  // White at 50% over red.
  expect(settledCentre[0]).toBe(255);
  expect(Math.abs(settledCentre[1]! - 128)).toBeLessThanOrEqual(2);

  await page.evaluate(() => (window.__gac as unknown as Gac).evaluator!.display.setLive(['half']));
  await page.waitForFunction(() => ((window.__gac as unknown as Gac).evaluator?.settled().live.length ?? 0) === 1);
  const liveCentre = await probe(200, 200);
  // Doubled alpha would be 75% white: green near 191.
  expect(Math.abs(liveCentre[1]! - 128)).toBeLessThanOrEqual(2);
  expect(await probe(50, 50)).toEqual([255, 0, 0, 255]);

  await page.evaluate(() => (window.__gac as unknown as Gac).evaluator!.display.setLive([]));
  await page.waitForFunction(() => (window.__gac as unknown as Gac).evaluator?.settled().live.length === 0);
  expect(Math.abs((await probe(200, 200))[1]! - 128)).toBeLessThanOrEqual(2);
});
