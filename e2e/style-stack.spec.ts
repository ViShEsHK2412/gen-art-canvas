// The style stack (2.15): the 12 blend modes, a linear and an oval radial gradient draw the same in the
// worker's settled picture, on the live layer (Pixi) and in a PNG export.
import { expect, test, type Page } from '@playwright/test';
import './gac';
import { fixed } from './shape-doc';

type Gac = {
  openProject(raw: unknown): Promise<void>;
  readScreenPixel(x: number, y: number): number[];
  camera: { get(): { x: number; y: number; k: number } };
  exportFile(kind: string, o: unknown): Promise<string>;
  evaluator?: { settled(): { runs: unknown[]; live: unknown[]; result: { order: string[] } | null }; display: { setLive(ids: string[]): void } };
};

const BLENDS = ['normal', 'darken', 'multiply', 'color-burn', 'lighten', 'screen', 'color-dodge', 'overlay', 'soft-light', 'hard-light', 'difference', 'exclusion'];
const item = (id: string, paint: unknown, blend = 'normal') => ({ id, type: 'fill', on: true, opacity: fixed(1), blend, clip: 'none', feather: fixed(0), offset: { x: fixed(0), y: fixed(0) }, paint });
const solid = (c: string) => ({ kind: 'solid', color: fixed(c) });
/** A live rectangle w × h with its top-left at (x, y). */
const rect = (id: string, x: number, y: number, w: number, h: number, items: unknown[]) => ({
  id,
  name: id,
  kind: 'shape',
  visible: true,
  computed: true,
  locked: false,
  opacity: fixed(1),
  blend: 'normal',
  transform: { x: fixed(x), y: fixed(y), scale: fixed(1), rotation: fixed(0), scaleX: fixed(1), scaleY: fixed(1), anchorX: 0, anchorY: 0 },
  mask: 'off',
  seed: 1,
  modifiers: [],
  source: { kind: 'rect', params: { w: fixed(w), h: fixed(h), radius: fixed(0), cornerKind: fixed('round'), radiusLinked: fixed(true) } },
  style: { items, fillRule: 'nonzero', opacity: fixed(1), blend: 'normal', effects: [] },
});
const gradient = (kind: string, from: [number, number], to: [number, number], aspect = 1) => ({ kind, stops: [{ offset: 0, color: '#ffffff' }, { offset: 1, color: '#000000' }], from, to, spread: 'pad', space: 'srgb', aspect });

// Each blend square holds a base fill and a fill above it in that mode.
const squares = BLENDS.map((b, i) => rect(`b${i}`, 10 + (i % 6) * 65, 10 + Math.floor(i / 6) * 65, 55, 55, [item(`base${i}`, solid('#3070c0')), item(`top${i}`, solid('#e08030'), b)]));
const OBJECTS: Record<string, unknown> = Object.fromEntries(squares.map(s => [s.id, s]));
OBJECTS.ground = rect('ground', 0, 0, 400, 300, [item('g', solid('#202020'))]);
OBJECTS.lin = rect('lin', 10, 150, 180, 60, [item('l', gradient('linear', [0, 30], [180, 30]))]);
OBJECTS.oval = rect('oval', 210, 150, 180, 140, [item('o', gradient('radial', [90, 70], [90 + 60, 70], 2))]);
const IDS = ['ground', ...squares.map(s => s.id), 'lin', 'oval'];
const DOC = { format: 'gen-art-canvas', version: 2, name: 'Style', artboard: { width: 400, height: 300 }, duration: 30, loop: true, root: IDS, objects: OBJECTS, assets: {}, markers: [] };

// The centre of each blend square, three points along the linear, and points on the oval's axes.
const POINTS: [number, number][] = [
  ...BLENDS.map((_, i) => [10 + (i % 6) * 65 + 27, 10 + Math.floor(i / 6) * 65 + 27] as [number, number]),
  [20, 180], [100, 180], [180, 180],
  [300, 220], [300 + 50, 220], [300, 220 - 50], [300, 220 + 25],
];

const screen = (page: Page) =>
  page.evaluate(ps => {
    const g = window.__gac as unknown as Gac;
    const t = g.camera.get();
    return ps.map(([x, y]) => g.readScreenPixel(Math.round(x * t.k + t.x), Math.round(y * t.k + t.y)).slice(0, 3));
  }, POINTS);

const exported = (page: Page) =>
  page.evaluate(async ps => {
    const url = await (window.__gac as unknown as Gac).exportFile('png', { width: 400, height: 300, artboard: { width: 400, height: 300 } });
    const bitmap = await createImageBitmap(await (await fetch(url)).blob());
    const c = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
    c.drawImage(bitmap, 0, 0);
    return ps.map(([x, y]) => [...c.getImageData(Math.round(x), Math.round(y), 1, 1).data].slice(0, 3));
  }, POINTS);

const near = (a: number[][], b: number[][], tol: number) => a.map((p, i) => Math.max(...p.map((v, k) => Math.abs(v - b[i]![k]!)))).filter(d => d > tol);

test('12 blend modes and two gradients: settled, live and export agree', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.openProject && !!window.__gac.camera);
  await page.evaluate(d => (window.__gac as unknown as Gac).openProject(d), DOC);
  await page.waitForFunction(n => ((window.__gac as unknown as Gac).evaluator?.settled().result?.order.length ?? 0) === n, IDS.length);
  await page.waitForFunction(() => ((window.__gac as unknown as Gac).evaluator?.settled().runs.length ?? 0) >= 1);
  await expect.poll(async () => (await screen(page))[0]![0]).toBeGreaterThan(150);
  const settled = await screen(page);

  // The modes really differ: at least 10 distinct colours among the 12 squares.
  expect(new Set(settled.slice(0, 12).map(p => p.join(','))).size).toBeGreaterThanOrEqual(10);
  // The linear runs white to black; the oval is twice as tall as it is wide (aspect 2 across a horizontal radius).
  const [l0, l1, l2] = settled.slice(12, 15).map(p => p[0]!);
  expect(l0).toBeGreaterThan(l1!);
  expect(l1).toBeGreaterThan(l2!);
  const [centre, side, up, halfDown] = settled.slice(15).map(p => p[0]!);
  expect(centre).toBeGreaterThan(200);
  expect(side).toBeLessThan(60);
  // 50 up is a quarter of the way out along the tall axis (radius 120): still light.
  expect(up).toBeGreaterThan(side! + 80);
  expect(halfDown).toBeGreaterThan(up!);

  await page.evaluate(ids => (window.__gac as unknown as Gac).evaluator!.display.setLive(ids), IDS.slice(1));
  await page.waitForFunction(n => ((window.__gac as unknown as Gac).evaluator?.settled().live.length ?? 0) === n, IDS.length - 1);
  const live = await screen(page);
  expect(near(settled, live, 8)).toEqual([]);

  const png = await exported(page);
  expect(near(settled, png, 8)).toEqual([]);
});
