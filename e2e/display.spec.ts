import { expect, test } from '@playwright/test';
import './gac';
import { SPOTS } from './display-doc';

type Gac = {
  openProject(raw: unknown): Promise<void>;
  readScreenPixel(x: number, y: number): number[];
  camera: { get(): { x: number; y: number; k: number } };
  evaluator?: {
    settled(): { runs: unknown[]; live: unknown[]; result: { live: unknown[]; culled: number; order: string[] } | null };
    display: { setLive(ids: string[]): void };
    sceneIndex: { searchPoint(p: { x: number; y: number }, margin?: number): string[] };
    hitAt(x: number, y: number): string | null;
  };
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

// 2.5: an object off-screen is culled (not computed or drawn), and the main thread's scene index holds
// every drawn object's bounds for hit testing.
test('an off-screen shape is culled, and the scene index holds the drawn bounds', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.openProject && !!window.__gac.camera);
  const far = { ...doc, root: ['red', 'far'], objects: { red: doc.objects.red, far: square('far', 20000, 20000, 20100, 20100, '#00ff00') } };
  await page.evaluate(d => (window.__gac as unknown as Gac).openProject(d), far);
  // The first answer computes both (the far one's bounds are not known yet); the next one culls it.
  await page.waitForFunction(() => (window.__gac as unknown as Gac).evaluator?.settled().result?.order.length === 2);
  await page.evaluate(() => window.__gac.camera.set({ ...window.__gac.camera.get(), x: window.__gac.camera.get().x + 1 }));
  await expect.poll(() => page.evaluate(() => (window.__gac as unknown as Gac).evaluator!.settled().result!.culled)).toBe(1);
  const hits = await page.evaluate(() => {
    const i = (window.__gac as unknown as Gac).evaluator!.sceneIndex;
    return { red: i.searchPoint({ x: 200, y: 200 }), far: i.searchPoint({ x: 20050, y: 20050 }), none: i.searchPoint({ x: 10000, y: 10000 }) };
  });
  expect(hits.red).toEqual(['red']);
  expect(hits.far).toEqual(['far']);
  expect(hits.none).toEqual([]);
});

// 2.6: hit testing in the running app. Shapes by their outline and fill, top first; a sketch layer by its
// alpha mask (SPOTS: 32 px opaque squares on transparency).
test('hitAt finds the topmost shape and a sketch layer only where it has pixels', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.openProject && !!window.__gac.camera);
  await page.evaluate(d => (window.__gac as unknown as Gac).openProject(d), SPOTS);
  const v2 = await page.evaluate(() => (window.__gac.store.doc as unknown as { getState(): { doc: Record<string, unknown> & { root: string[]; objects: Record<string, unknown> } } }).getState().doc);
  const both = { ...v2, root: [...v2.root, 'red', 'half'], objects: { ...v2.objects, red: square('red', 600, 600, 800, 800, '#ff0000'), half: square('half', 700, 700, 900, 900, '#ffffff', 0.5) } };
  await page.evaluate(d => (window.__gac as unknown as Gac).openProject(d), both);
  await page.waitForFunction(() => (window.__gac as unknown as Gac).evaluator?.settled().result?.order.length === 3);
  const hit = (x: number, y: number) => page.evaluate(([px, py]) => (window.__gac as unknown as Gac).evaluator!.hitAt(px!, py!), [x, y]);
  expect(await hit(750, 750)).toBe('half'); // the top one where they overlap
  expect(await hit(650, 650)).toBe('red');
  // The sketch layer: its mask arrives with its first settled picture. At 200% the margin is 2.25 px,
  // well inside a 32 px square (zoomed out, 4.5 screen px reaches the next square).
  await page.evaluate(() => window.__gac.camera.set({ x: 0, y: 0, k: 2 }));
  await expect.poll(() => hit(48, 16)).toBe('still');
  expect(await hit(16, 16)).toBeNull(); // a transparent square
  expect(await hit(80, 16)).toBeNull(); // the next square along: transparent again
  expect(await hit(80, 48)).toBe('still'); // diagonal from it: opaque
});
