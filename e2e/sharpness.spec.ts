// Vector runs are sharp at every zoom (1.16, 19 §3.3): once the camera rests, the worker draws the
// runs again at the new zoom (from 150 ms, done within 400 ms), and a Shape's edge goes from clear to
// solid within 1.5 device pixels at 1%, 10%, 100%, 400%, 1600% and 6400%.
import { expect, test, type Page } from '@playwright/test';
import './gac';

type Ev = { settled(): { runs: { scale: number; rect: { x: number; y: number; w: number; h: number } }[]; result: unknown } };
const fixed = (value: unknown) => ({ value, main: { kind: 'fixed' }, extras: [] });
// A huge artboard, so the square is wide at 1% too; a black square behind it, so both sides of the edge are flat.
const SIZE = 200_000, EDGE = 50_000, MID = 100_000;
const square = (id: string, x0: number, x1: number, color: string) => ({
  id,
  name: id,
  kind: 'shape',
  visible: true,
  computed: true,
  locked: false,
  opacity: fixed(1),
  blend: 'normal',
  transform: { x: fixed(0), y: fixed(0), scale: fixed(1), rotation: fixed(0), scaleX: fixed(1), scaleY: fixed(1), anchorX: 0.5, anchorY: 0.5 },
  mask: 'off',
  seed: 1,
  modifiers: [],
  source: { kind: 'path', paths: [{ id: `p-${id}`, closed: true, nextId: 4, chunks: [[[x0, x0], [x1, x0], [x1, x1], [x0, x1]].map(([x, y], i) => ({ id: i, x, y, in: null, out: null, mode: 'corner' }))] }] },
  style: { items: [{ id: `f-${id}`, type: 'fill', on: true, opacity: fixed(1), blend: 'normal', clip: 'none', feather: fixed(0), offset: { x: fixed(0), y: fixed(0) }, paint: { kind: 'solid', color: fixed(color) } }], fillRule: 'nonzero', opacity: fixed(1), blend: 'normal', effects: [] },
});
const DOC = { format: 'gen-art-canvas', version: 2, name: 'Sharp', artboard: { width: SIZE, height: SIZE }, duration: 120, loop: true, root: ['bg', 'sq'], objects: { bg: square('bg', 0, SIZE, '#000000'), sq: square('sq', EDGE, SIZE - EDGE, '#ffffff') }, assets: {}, markers: [] };

const ev = (page: Page) => page.evaluate(() => (window.__gac as unknown as { evaluator: Ev }).evaluator.settled().runs.map(r => r.scale));

/** Brightness across the square's left edge (world x = EDGE) on the screen row through its middle. */
async function edge(page: Page, k: number): Promise<number[]> {
  return page.evaluate(([k, EDGE, MID]) => {
    const g = window.__gac;
    const t = g.camera.get();
    const sx = EDGE * k + t.x, sy = MID * k + t.y;
    const out: number[] = [];
    for (let x = Math.floor(sx) - 4; x <= Math.floor(sx) + 4; x++) out.push(g.readScreenPixel(x, sy)[0]! / 255);
    return out;
  }, [k, EDGE, MID] as const);
}

/** 10 % to 90 % rise distance in pixels, interpolated between samples. */
function rise(v: number[]): number {
  const lo = Math.min(...v), hi = Math.max(...v);
  const at = (f: number) => {
    const y = lo + (hi - lo) * f;
    for (let i = 1; i < v.length; i++) if (v[i]! >= y) return i - 1 + (y - v[i - 1]!) / (v[i]! - v[i - 1]! || 1);
    return v.length;
  };
  return at(0.9) - at(0.1);
}

test('a Shape edge stays within 1.5 device px from 1% to 6400%, sharp again within 400 ms of the zoom resting', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.openProject && !!window.__gac.camera);
  await page.evaluate(d => window.__gac.openProject(d), DOC);
  await page.waitForFunction(() => ((window.__gac as unknown as { evaluator?: Ev }).evaluator?.settled().runs.length ?? 0) > 0);
  for (const k of [0.01, 0.1, 1, 4, 16, 64]) {
    // The square's left edge a third of the way across the canvas, between pixel centres. The wait is
    // for a run at this zoom that covers the edge: the document opens at 1% already (the zoom's floor).
    const asked = await page.evaluate(k => {
      const host = document.querySelector('.canvas-host')!.getBoundingClientRect();
      window.__gac.camera.set({ k, x: host.width / 3 - 50_000 * k + 0.37, y: host.height / 2 - 100_000 * k });
      return performance.now();
    }, k);
    await page.waitForFunction(k => (window.__gac as unknown as { evaluator: Ev }).evaluator.settled().runs.some(r => Math.abs(r.scale / (k * devicePixelRatio) - 1) < 1e-6 && r.rect.x < 50_000 && r.rect.x + r.rect.w > 50_000), k, { timeout: 10_000, polling: 'raf' });
    const sharpAt = await page.evaluate(() => performance.now());
    const v = await edge(page, k);
    const w = rise(v);
    console.log(`[sharp] ${k * 100}%: run scale ${(await ev(page)).map(s => s.toFixed(2)).join(', ')}, sharp after ${(sharpAt - asked).toFixed(0)} ms, edge ${w.toFixed(2)} px, row ${v.map(x => x.toFixed(2)).join(' ')}`);
    expect(w, `edge at ${k * 100}%`).toBeLessThanOrEqual(1.5);
    expect(sharpAt - asked, `sharp again at ${k * 100}%`).toBeLessThanOrEqual(400);
  }
});
