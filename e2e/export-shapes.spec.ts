// The export draws the document's Shapes (1.21; SVG 2.18): the export worker evaluates them at the export's own
// scale and places each run where it sits in the stack, between the sketch layers' pictures.
import { expect, test, type Page } from '@playwright/test';
import pixelmatch from 'pixelmatch';
import './gac';
import { rgbaOf } from './helpers';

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
const sketch = (id: string) => ({
  ...base(id),
  kind: 'sketch',
  runtime: 'canvas',
  p5: '2',
  libraries: [],
  code: "export const size = [200, 200];\nexport function draw({ ctx }) {\n  ctx.fillStyle = '#ff0000';\n  ctx.fillRect(50, 50, 100, 100);\n}\n",
  params: {},
});
// Bottom to top: a black Shape over the whole artboard, the sketch's red square, a white Shape inside it.
const DOC = {
  format: 'gen-art-canvas',
  version: 2,
  name: 'Shapes in the export',
  artboard: { width: 200, height: 200 },
  duration: 30,
  loop: true,
  root: ['bg', 'sk', 'top'],
  objects: { bg: square('bg', 0, 200, '#000000'), sk: sketch('sk'), top: square('top', 90, 110, '#ffffff') },
  assets: {},
  markers: [],
};

/** Exports a PNG at `width` × `width` and reads the pixels at `points` (output pixels). */
async function exportPixels(page: Page, width: number, points: [number, number][]): Promise<number[][]> {
  return page.evaluate(
    async ([width, points]) => {
      const url = await window.__gac.exportFile('png', { width, height: width, artboard: { width: 200, height: 200 } });
      const bitmap = await createImageBitmap(await (await fetch(url)).blob());
      const c = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
      c.drawImage(bitmap, 0, 0);
      return points.map(([x, y]) => [...c.getImageData(x, y, 1, 1).data].slice(0, 3));
    },
    [width, points] as const,
  );
}

test('a PNG export draws Shapes below and above a sketch, in their place, at the export scale', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.openProject && !!window.__gac.exportFile);
  await page.evaluate(d => window.__gac.openProject(d), DOC);
  // 400 px for a 200-unit artboard: two pixels per unit. The white square spans 180..219 px.
  const [corner, red, white, left, right] = await exportPixels(page, 400, [
    [20, 20],
    [120, 120],
    [200, 200],
    [179, 200],
    [180, 200],
  ]);
  expect(corner, 'the black Shape below everything').toEqual([0, 0, 0]);
  expect(red, 'the sketch above the black Shape').toEqual([255, 0, 0]);
  expect(white, 'the white Shape above the sketch').toEqual([255, 255, 255]);
  // Drawn at the export's scale, the edge falls exactly on a pixel boundary: no blur.
  expect(left, 'just left of the edge').toEqual([255, 0, 0]);
  expect(right, 'just right of the edge').toEqual([255, 255, 255]);
});

test('a document of Shapes alone exports', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.openProject && !!window.__gac.exportFile);
  await page.evaluate(d => window.__gac.openProject({ ...d, root: ['bg', 'top'], objects: { bg: d.objects.bg, top: d.objects.top } }), DOC);
  const [corner, white] = await exportPixels(page, 200, [
    [20, 20],
    [100, 100],
  ]);
  expect(corner).toEqual([0, 0, 0]);
  expect(white).toEqual([255, 255, 255]);
});

type SvgGac = { exportSvg(w: number, h: number): Promise<string> };
/** The SVG (drawn through <img>) against the PNG export, at `size` × `size`: the share of pixels that differ. */
async function svgAgainstPng(page: Page, size: number): Promise<{ svg: string; differing: number }> {
  const png = await page.evaluate(([w]) => window.__gac.exportFile('png', { width: w, height: w, artboard: { width: 200, height: 200 } }), [size] as const);
  const svg = await page.evaluate(() => (window.__gac as unknown as SvgGac).exportSvg(200, 200));
  const a = await rgbaOf(page, png, size, size);
  const b = await rgbaOf(page, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, size, size);
  return { svg, differing: pixelmatch(a, b, undefined, size, size, { threshold: 0.2 }) / (size * size) };
}

test('the SVG export draws Shapes and sketches in order, as the PNG does', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.openProject && !!window.__gac.exportFile);
  await page.evaluate(d => window.__gac.openProject(d), DOC);
  const { svg, differing } = await svgAgainstPng(page, 200);
  // Bottom to top in the file: the black Shape, the sketch, the white Shape.
  expect(svg.indexOf('data-gac-object="bg"')).toBeLessThan(svg.indexOf('data-gac-object="sk"'));
  expect(svg.indexOf('data-gac-object="sk"')).toBeLessThan(svg.indexOf('data-gac-object="top"'));
  expect(differing).toBeLessThanOrEqual(0.005);
});

test('the SVG export keeps gradients, strokes, blends and transforms as the PNG draws them', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.openProject && !!window.__gac.exportFile);
  const linear = { kind: 'linear', stops: [{ offset: 0, color: '#1d3557' }, { offset: 1, color: '#e63946' }], from: [0, 0], to: [200, 200], spread: 'pad', space: 'srgb', aspect: 1 };
  const radial = { kind: 'radial', stops: [{ offset: 0, color: '#ffffff' }, { offset: 1, color: '#2a9d8f' }], from: [50, 50], to: [100, 50], spread: 'pad', space: 'srgb', aspect: 0.6 };
  const bg = square('bg', 0, 200, '#000000');
  bg.style.items[0]!.paint = linear as never;
  const disc = square('disc', 40, 140, '#000000');
  disc.style.items[0]!.paint = radial as never;
  disc.style.items[0]!.blend = 'multiply';
  const star = { ...square('star', 0, 0, '#f4a261'), source: { kind: 'star', params: { w: fixed(70), h: fixed(70), sides: fixed(5), inner: fixed(0.45), radius: fixed(0), cornerKind: fixed('round') } } };
  star.transform = { ...star.transform, x: fixed(130), y: fixed(130), rotation: fixed(20) };
  star.style.items.push({ id: 's-star', type: 'stroke', on: true, opacity: fixed(1), blend: 'normal', clip: 'none', feather: fixed(0), offset: { x: fixed(0), y: fixed(0) }, paint: { kind: 'solid', color: fixed('#ffffff') }, width: fixed(4), cap: 'round', join: 'round', miterLimit: 4, dash: null, profile: null, align: 'center', paintAlong: false } as never);
  await page.evaluate(d => window.__gac.openProject(d), { ...DOC, root: ['bg', 'disc', 'star'], objects: { bg, disc, star } });
  const { svg, differing } = await svgAgainstPng(page, 400);
  expect(svg).toContain('<linearGradient');
  expect(svg).toContain('<radialGradient');
  expect(svg).toContain('mix-blend-mode:multiply');
  expect(svg).toMatch(/data-gac-object="star"[^>]*transform="matrix\(0.93969/);
  expect(differing).toBeLessThanOrEqual(0.01);
});
