import pixelmatch from 'pixelmatch';
import { describe, expect, it } from 'vitest';
import type { DocumentV2 } from '@/features/document/types';
import { fill, fixed, shapeDoc, shapeObject, stroke } from '@/test/shape-docs';
import { circle, star } from '../../../tests/fixtures/shapes/awkward';
import { createEvaluatorClient, type Ask } from './client';
import { runId, type EvalResult } from './protocol';
import { EvaluatorService } from './service';

const doc: DocumentV2 = shapeDoc([
  shapeObject('a', [circle(300, 300, 200)], [fill('#3366cc')]),
  shapeObject('b', [star(600, 500, 250)], [fill('#cc6633'), stroke(8, { dash: { array: [30, 12], offset: fixed(0), alignToCorners: false }, join: 'round' })], { opacity: fixed(0.6), transform: { x: fixed(40), y: fixed(-20), scale: fixed(1.2), rotation: fixed(15), scaleX: fixed(1), scaleY: fixed(1), anchorX: 0.5, anchorY: 0.5 } }),
  shapeObject('c', [circle(700, 750, 120)], [stroke(20, { align: 'inside' })]),
]);

const ask = (live: string[] = []): Ask => ({ docVersion: 0, frame: 0, view: { rect: { x: 0, y: 0, w: 1000, h: 1000 }, zoom: 0.5, dpr: 1, density: 1 }, live, previews: [] });

function pixels(bitmap: ImageBitmap): Uint8ClampedArray {
  const c = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = c.getContext('2d')!;
  ctx.drawImage(bitmap, 0, 0);
  return ctx.getImageData(0, 0, c.width, c.height).data;
}

async function inPage(live: string[] = [], have: string[] = []): Promise<EvalResult> {
  const s = new EvaluatorService();
  await s.open(doc, { docVersion: 0 });
  return s.evaluate({ ...ask(live), have, gen: 1, quality: 'final' });
}

function inWorker(): Promise<EvalResult> {
  return new Promise((resolve, reject) => {
    const client = createEvaluatorClient({ getState: () => ({ doc, session: {} as never }), onPatches: () => () => {} }, r => {
      resolve(r);
      client.dispose();
    }, reject);
    client.request(ask());
  });
}

describe('the evaluator worker', () => {
  it('draws a Shape fixture exactly as the core does in the page (pixelmatch 0)', async () => {
    const [page, worker] = await Promise.all([inPage(), inWorker()]);
    expect(worker.runs).toHaveLength(1);
    expect(page.runs).toHaveLength(1);
    const a = pixels(page.runs[0]!.bitmap!), b = pixels(worker.runs[0]!.bitmap!);
    const { width, height } = page.runs[0]!.bitmap!;
    expect([width, height]).toEqual([500, 500]);
    let painted = 0;
    for (let i = 3; i < a.length; i += 4) if (a[i]! > 0) painted++;
    expect(painted).toBeGreaterThan(50_000);
    expect(pixelmatch(a, b, undefined, width, height, { threshold: 0 })).toBe(0);
  });

  it('reports timings for every demanded object, and bounds for each drawn one', async () => {
    const r = await inPage();
    expect([...r.timed].sort()).toEqual(['a', 'b', 'c']);
    expect(r.timings).toHaveLength(9);
    for (let i = 0; i < r.timed.length; i++) expect(r.timings[i * 3]! + r.timings[i * 3 + 1]! + r.timings[i * 3 + 2]!).toBeGreaterThan(0);
    expect(r.bounds.length).toBe(15);
    expect(r.order).toEqual(['a', 'b', 'c']);
  });

  it('leaves live objects out of the run and returns their geometry instead', async () => {
    const r = await inPage(['b']);
    expect(r.runs.map(x => [x.below, x.above])).toEqual([['a', 'c']]);
    expect(r.live.map(l => l.id)).toEqual(['b']);
    expect(r.live[0]!.geometry.xy.length).toBeGreaterThan(0);
    expect(r.live[0]!.placement.rotation).toBe(15);
  });

  it('does not draw again a run picture the client holds, and draws it when the rect differs', async () => {
    const first = await inPage(['b']);
    const run = first.runs[0]!;
    const held = await inPage(['b'], [runId(run.key, run.rect, run.scale)]);
    expect(held.runs.map(r => [r.key, r.bitmap])).toEqual([[run.key, null]]);
    // Held over another rect: another picture, drawn.
    const moved = await inPage(['b'], [runId(run.key, { ...run.rect, x: run.rect.x + 1 }, run.scale)]);
    expect(moved.runs[0]!.bitmap).not.toBeNull();
  });
});
