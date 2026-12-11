import { expect, test, type Page } from '@playwright/test';
import '../gac';
import { LINES, PIXELS } from '../display-doc';
import { requireWebGL } from '../helpers';

async function open(page: Page, doc: unknown) {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await requireWebGL(page);
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.openProject && !!window.__gac.camera);
  await page.evaluate(d => window.__gac.openProject(d), doc);
  await page.waitForFunction(() => {
    const g = window.__gac;
    const st = g.snapshot().statuses;
    return g.store.getState().layers.every(l => st[l.id] && st[l.id]!.kind !== 'booting');
  });
  await page.evaluate(() => {
    window.__gac.transport.pause();
    window.__gac.transport.seek(0);
  });
  await page.waitForTimeout(800);
}

/** The grey levels of a fixed 200 × 200 screen region in the middle of the canvas, as shown. */
const middle = (page: Page) =>
  page.evaluate(async () => {
    const shot = window.__gac.readComposite()!;
    const img = new Image();
    img.src = shot.png;
    await img.decode();
    const c = new OffscreenCanvas(img.width, img.height);
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0);
    const t = window.__gac.camera.get();
    const host = document.querySelector('.canvas-host')!;
    // The region is fixed on screen: convert from screen to the copied part of the artboard.
    const sx = host.clientWidth / 2 - 100 - Math.max(0, t.x), sy = host.clientHeight / 2 - 100 - Math.max(0, t.y);
    const d = g.getImageData(Math.round(sx), Math.round(sy), 200, 200).data;
    const out: number[] = [];
    for (let i = 0; i < d.length; i += 4) out.push(d[i]!);
    return out;
  });

/** Mean squared change between consecutive frames of a slow sub-pixel pan at exactly 1/3 zoom. */
async function shimmer(page: Page, mipmaps: boolean): Promise<number> {
  await page.evaluate(m => (window.__gac.viewFlags.mipmaps = m), mipmaps);
  const host = await page.evaluate(() => ({ w: document.querySelector('.canvas-host')!.clientWidth, h: document.querySelector('.canvas-host')!.clientHeight }));
  const k = 1 / 3;
  const x0 = host.w / 2 - 540 * k, y0 = host.h / 2 - 540 * k;
  await page.evaluate(([x, y, k]) => window.__gac.camera.set({ x: x! + 0.01, y: y!, k: k! }), [x0, y0, k]);
  await page.waitForTimeout(500);
  let prev: number[] | null = null;
  let energy = 0;
  // 2 s of panning: 40 frames, 0.13 px apart (artboard pixels slide through every phase).
  for (let i = 0; i < 40; i++) {
    await page.evaluate(([x, y, k]) => window.__gac.camera.set({ x: x!, y: y!, k: k! }), [x0 + i * 0.13, y0 + i * 0.07, k]);
    await page.waitForTimeout(50);
    const cur = await middle(page);
    if (prev) energy += cur.reduce((s, v, j) => s + (v - prev![j]!) ** 2, 0) / cur.length;
    prev = cur;
  }
  return energy / 39;
}

// V6: when zoomed out, mipmaps keep fine lines from shimmering as the canvas pans.
test('mipmaps cut the shimmer of 1 px lines panned at 33% to under a tenth', async ({ page }) => {
  test.setTimeout(240_000);
  await open(page, LINES);
  const off = await shimmer(page, false);
  const on = await shimmer(page, true);
  console.log(`[display] shimmer energy at 33%: ${off.toFixed(1)} without mipmaps, ${on.toFixed(1)} with`);
  expect(off, 'the fixture shimmers without mipmaps').toBeGreaterThan(50);
  expect(on).toBeLessThanOrEqual(off * 0.1);
});

test('at 800% one art pixel is 8 × 8 identical screen pixels', async ({ page }) => {
  await open(page, PIXELS);
  await page.evaluate(() => {
    const host = document.querySelector('.canvas-host')!;
    window.__gac.camera.set({ k: 8, x: Math.round(host.clientWidth / 2 - 540 * 8), y: Math.round(host.clientHeight / 2 - 540 * 8) });
  });
  await page.waitForTimeout(300);
  const bad = await page.evaluate(async () => {
    const shot = window.__gac.readComposite()!;
    const t = window.__gac.camera.get();
    const img = new Image();
    img.src = shot.png;
    await img.decode();
    const c = new OffscreenCanvas(img.width, img.height);
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, img.width, img.height).data;
    // Where art pixel edges fall in the copy (it starts at the canvas edge when the artboard is larger).
    const px = (((t.x - Math.max(0, t.x)) % 8) + 8) % 8, py = (((t.y - Math.max(0, t.y)) % 8) + 8) % 8;
    let bad = 0;
    for (let by = py; by + 8 <= Math.min(img.height, 400); by += 8)
      for (let bx = px; bx + 8 <= Math.min(img.width, 400); bx += 8) {
        const v = d[(by * img.width + bx) * 4]!;
        for (let y = by; y < by + 8; y++) for (let x = bx; x < bx + 8; x++) if (d[(y * img.width + x) * 4] !== v) bad++;
      }
    return bad;
  });
  expect(bad).toBe(0);
});
