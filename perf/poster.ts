import type { CDPSession, Page } from '@playwright/test';
import { rectShape, shapeDocument } from '../e2e/shape-doc';

// The Phase 2 poster: 2,000 plain shapes, 40 rows of 50, all at the top level (a click picks one shape)
// on a 1600 × 1000 artboard, the size a dense layout reaches. Built here rather than stored: 2,000 objects as JSON would be ~1.5 MB, and
// tests/fixtures/projects/ holds the version-1 files the migration tests read one by one.
export const POSTER_SHAPES = 2000;
const COLS = 50, ROWS = 40, W = 30, H = 22.5, GAP = 4, X0 = 50, Y0 = 50;
const COLORS = ['#e4572e', '#29335c', '#f3a712', '#a8c686', '#669bbc', '#ffffff'];
/** The fill of the shape in row r, column c. */
export const posterColor = (r: number, c: number) => COLORS[(r * 7 + c * 3) % COLORS.length]!;

/** `animated`: every tenth shape slides 200 units across the 120 frames, for scrubbing. */
export function posterDocument(animated = false) {
  const objects: Record<string, unknown> = {};
  const root: string[] = [];
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const id = `s${r}-${c}`;
      const x = X0 + c * W, y = Y0 + r * H;
      const o = rectShape(id, x, y, x + W - GAP, y + H - GAP, posterColor(r, c));
      if (animated && (r * COLS + c) % 10 === 0)
        o.transform.x = { value: 0, main: { kind: 'keys' }, extras: [], keys: [{ id: 'k0', frame: 0, value: 0, ease: 'linear' }, { id: 'k1', frame: 119, value: 200, ease: 'linear' }] } as unknown as typeof o.transform.x;
      objects[id] = o;
      root.push(id);
    }
  return { ...shapeDocument(root, objects, { width: 1600, height: 1000 }), name: 'Poster (Phase 2)' };
}

/** The centre of the shape in row r, column c, in artboard units. */
export function posterCell(r: number, c: number): [number, number] {
  return [X0 + c * W + (W - GAP) / 2, Y0 + r * H + (H - GAP) / 2];
}

/** Opens the poster and waits until the evaluator has drawn every shape. */
export async function openPoster(page: Page, animated = false): Promise<void> {
  await page.evaluate(d => window.__gac.openProject(d), posterDocument(animated));
  await page.waitForFunction(n => (window.__gac as unknown as { evaluator?: { settled(): { result: { order: string[] } | null } } }).evaluator?.settled().result?.order.length === n, POSTER_SHAPES, { timeout: 120_000 });
}

/** A point in artboard units, in page px. */
export async function onPage(page: Page, wx: number, wy: number): Promise<[number, number]> {
  const box = (await page.locator('.canvas-host canvas').first().boundingBox())!;
  const t = await page.evaluate(() => window.__gac.camera.get());
  return [box.x + wx * t.k + t.x, box.y + wy * t.k + t.y];
}

type Live = { evaluator: { settled(): { live: { id: string; matrix: number[] }[] } } };
const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length * 0.95)] ?? 0;

/** Main-thread task time so far, ms (CDP Performance.getMetrics; the session must have it enabled). */
export const taskMs = async (s: CDPSession) => (await s.send('Performance.getMetrics')).metrics.find(m => m.name === 'TaskDuration')!.value * 1000;

/**
 * Drags the selected shape under the pointer `steps` times by `dx` page px, one pointer move per display
 * frame (sent through CDP, then a frame waited). Returns main-thread work per frame, frame p95, and how
 * many frames the shape on screen (the live layer) trails the pointer, p95 over the steady part.
 */
export async function frameDrag(page: Page, s: CDPSession, id: string, from: [number, number], steps: number, dx: number, ctrl: boolean) {
  // Ctrl both on the keyboard and on each pointer event: the app reads either.
  const send = (type: 'mousePressed' | 'mouseMoved' | 'mouseReleased', x: number) =>
    s.send('Input.dispatchMouseEvent', { type, x, y: from[1], button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, modifiers: ctrl ? 2 : 0 });
  const frame = () => page.evaluate(() => new Promise<number>(r => requestAnimationFrame(r)));
  const k = await page.evaluate(() => window.__gac.camera.get().k);
  // The shape's x before the drag; the live layer draws it at its document position, in artboard units.
  const x0 = await page.evaluate(i => (window.__gac.store.doc.getState().doc.objects[i]!.transform as unknown as { x: { value: number } }).x.value, id);
  if (ctrl) await page.keyboard.down('Control');
  await send('mouseMoved', from[0]);
  await send('mousePressed', from[0]);
  await frame();
  const t0 = await taskMs(s);
  const stamps: number[] = [], lag: number[] = [];
  for (let i = 1; i <= steps; i++) {
    await send('mouseMoved', from[0] + i * dx);
    stamps.push(await frame());
    if (ctrl) {
      const tx = await page.evaluate(i => (window.__gac as unknown as Live).evaluator.settled().live.find(l => l.id === i)?.matrix[4] ?? null, id);
      if (tx !== null) lag.push(Math.max(0, i - Math.round((tx - x0) / (dx / k))));
    }
  }
  const work = ((await taskMs(s)) - t0) / steps;
  await send('mouseReleased', from[0] + steps * dx);
  if (ctrl) await page.keyboard.up('Control');
  const frames = stamps.slice(1).map((t, i) => t - stamps[i]!);
  return { work, frameP95: p95(frames), lagP95: p95(lag.slice(10)), lagged: lag.length };
}

/** Main-thread work of `n` display frames with no input, per frame: the floor every measured frame pays. */
export async function idleFrameMs(page: Page, s: CDPSession, n = 60): Promise<number> {
  const t0 = await taskMs(s);
  for (let i = 0; i < n; i++) await page.evaluate(() => new Promise(r => requestAnimationFrame(r)));
  return ((await taskMs(s)) - t0) / n;
}
