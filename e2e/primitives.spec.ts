// Live shapes (2.13): a rectangle, an ellipse, a polygon and a star drawn from their Params. The
// worker's settled picture and the live layer (Pixi) draw them from the same paths, so they match.
import { expect, test, type Page } from '@playwright/test';
import './gac';

type Gac = {
  openProject(raw: unknown): Promise<void>;
  readScreenPixel(x: number, y: number): number[];
  camera: { get(): { x: number; y: number; k: number } };
  evaluator?: {
    settled(): { runs: unknown[]; live: unknown[]; result: { order: string[] } | null };
    display: { setLive(ids: string[]): void };
  };
};

const fixed = (value: unknown) => ({ value, main: { kind: 'fixed' }, extras: [] });
const params = (v: Record<string, unknown>) => Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fixed(x)]));
/** A white live shape whose box sits at (x, y), size w × h. */
const live = (id: string, kind: string, x: number, y: number, v: Record<string, unknown>) => ({
  id,
  name: id,
  kind: 'shape',
  visible: true,
  computed: true,
  locked: false,
  opacity: fixed(1),
  blend: 'normal',
  // The anchor is the box's top-left, so (x, y) is where the box goes.
  transform: { x: fixed(x), y: fixed(y), scale: fixed(1), rotation: fixed(0), scaleX: fixed(1), scaleY: fixed(1), anchorX: 0, anchorY: 0 },
  mask: 'off',
  seed: 1,
  modifiers: [],
  source: { kind, params: params(v) },
  style: { items: [{ id: `f-${id}`, type: 'fill', on: true, opacity: fixed(1), blend: 'normal', clip: 'none', feather: fixed(0), offset: { x: fixed(0), y: fixed(0) }, paint: { kind: 'solid', color: fixed('#ffffff') } }], fillRule: 'nonzero', opacity: fixed(1), blend: 'normal', effects: [] },
});
const black = {
  ...live('ground', 'rect', 0, 0, { w: 400, h: 400, radius: 0, cornerKind: 'round', radiusLinked: true }),
  style: { items: [{ id: 'f-ground', type: 'fill', on: true, opacity: fixed(1), blend: 'normal', clip: 'none', feather: fixed(0), offset: { x: fixed(0), y: fixed(0) }, paint: { kind: 'solid', color: fixed('#000000') } }], fillRule: 'nonzero', opacity: fixed(1), blend: 'normal', effects: [] },
};
const IDS = ['rect', 'ellipse', 'polygon', 'star'];
const doc = {
  format: 'gen-art-canvas',
  version: 2,
  name: 'Live shapes',
  artboard: { width: 400, height: 400 },
  duration: 120,
  loop: true,
  root: ['ground', ...IDS],
  objects: {
    ground: black,
    rect: live('rect', 'rect', 20, 20, { w: 160, h: 160, radius: 40, cornerKind: 'round', radiusLinked: true }),
    ellipse: live('ellipse', 'ellipse', 220, 20, { w: 160, h: 160, start: 0, end: 360, inner: 0.4 }),
    polygon: live('polygon', 'polygon', 20, 220, { w: 160, h: 160, sides: 6, radius: 10, cornerKind: 'chamfer' }),
    star: live('star', 'star', 220, 220, { w: 160, h: 160, sides: 5, inner: 0.4, radius: 0, cornerKind: 'round' }),
  },
  assets: {},
  markers: [],
  guides: [],
  layoutGrid: null,
};

/** Screen pixels at world points, read in one go. */
const read = (page: Page, pts: [number, number][]) =>
  page.evaluate(ps => {
    const g = window.__gac as unknown as Gac;
    const t = g.camera.get();
    return ps.map(([x, y]) => g.readScreenPixel(Math.round(x * t.k + t.x), Math.round(y * t.k + t.y))[0]!);
  }, pts);

test('the four live shapes draw the same in the worker and on the live layer', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.openProject && !!window.__gac.camera);
  await page.evaluate(d => (window.__gac as unknown as Gac).openProject(d), doc);
  await page.waitForFunction(() => ((window.__gac as unknown as Gac).evaluator?.settled().result?.order.length ?? 0) === 5);
  await page.waitForFunction(() => ((window.__gac as unknown as Gac).evaluator?.settled().runs.length ?? 0) >= 1);

  // Points that must be white or black, from the geometry.
  const white: [number, number][] = [[100, 100], [25, 100], [300, 40], [100, 300], [300, 300]];
  const blackPts: [number, number][] = [[22, 22], [300, 100], [300, 375]];
  await expect.poll(async () => (await read(page, white)).every(v => v > 200)).toBe(true);
  expect((await read(page, blackPts)).every(v => v < 50)).toBe(true);

  // A grid over the four shapes.
  const grid: [number, number][] = [];
  // Each read renders the whole canvas (slow on the software GPU tests run on), so a 16 × 16 grid.
  for (let y = 12; y < 400; y += 25) for (let x = 12; x < 400; x += 25) grid.push([x + 0.5, y + 0.5]);
  const settled = await read(page, grid);

  await page.evaluate(ids => (window.__gac as unknown as Gac).evaluator!.display.setLive(ids), IDS);
  await page.waitForFunction(() => ((window.__gac as unknown as Gac).evaluator?.settled().live.length ?? 0) === 4);
  const liveGrid = await read(page, grid);

  // Edge pixels may differ by antialiasing; the shapes themselves must not.
  const far = settled.filter((v, i) => Math.abs(v - liveGrid[i]!) > 64).length;
  expect(far / grid.length).toBeLessThan(0.01);
  expect((await read(page, white)).every(v => v > 200)).toBe(true);
  expect((await read(page, blackPts)).every(v => v < 50)).toBe(true);
});
