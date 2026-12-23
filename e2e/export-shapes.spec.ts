// The export draws the document's Shapes (1.21): the export worker evaluates them at the export's own
// scale and places each run where it sits in the stack, between the sketch layers' pictures.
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
