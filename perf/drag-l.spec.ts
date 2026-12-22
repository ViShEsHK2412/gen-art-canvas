import { expect, test } from '@playwright/test';
import { cdp, loadDoc, record, waitForHooks, waitForPictures } from './lib';

// S2 (1.15): dragging a vector object on doc L follows the pointer, with ≤ 8 ms of main-thread work per
// frame. The whole of L opens (50 sketch layers and 10,000 Shapes), which is also the boot check that
// e2e runs without the Shapes on SwiftShader: on a GPU, no layer may stop booting.
// The drag runs in the page, one document change per display frame, the way a pointer gesture would.

type Ev = { settled(): { live: { id: string; matrix: number[] }[]; runs: { id: string }[] }; display: { setLive(ids: string[]): void } };
type DocStore = { getState(): { doc: { objects: Record<string, { kind: string; transform: { x: { value: number } } }> } }; gesture(id: string): { update(r: (s: { doc: { objects: Record<string, { transform: { x: { value: number } } }> } }) => void): void; commit(): void } };

test('S2: dragging a Shape on doc L, and L opening with no layer stopped', async ({ page }) => {
  test.setTimeout(600_000);
  await page.goto('/');
  await waitForHooks(page);
  const renderer = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    return info ? String(gl!.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'unknown';
  });
  console.log(`[perf] WebGL renderer: ${renderer}`);
  await page.evaluate(d => window.__gac.openProject(d), loadDoc('l'));
  await waitForPictures(page, 300_000);
  const stopped = await page.evaluate(() => Object.entries(window.__gac.snapshot().statuses).filter(([, s]) => s.kind === 'hung' || s.kind === 'error').map(([id, s]) => `${id}: ${s.kind}`));
  expect(stopped, 'every sketch layer of L booted').toEqual([]);
  await page.evaluate(() => window.__gac.transport.pause());
  await page.waitForFunction(() => ((window.__gac as unknown as { evaluator?: Ev }).evaluator?.settled() as unknown as { runs: unknown[] })?.runs.length > 0, undefined, { timeout: 120_000 });
  await page.waitForTimeout(1500);

  const s = await cdp(page);
  await s.send('Performance.enable');
  const task = async () => ((await s.send('Performance.getMetrics')).metrics.find(m => m.name === 'TaskDuration')!.value * 1000);

  // Make the Shape nearest the artboard's centre live, then wait for the live layer to hold it.
  const id = await page.evaluate(() => {
    const g = window.__gac as unknown as { evaluator: Ev; store: { doc: DocStore } };
    const objects = g.store.doc.getState().doc.objects;
    const id = Object.keys(objects).find(k => objects[k]!.kind === 'shape')!;
    g.evaluator.display.setLive([id]);
    return id;
  });
  await page.waitForFunction(id => (window.__gac as unknown as { evaluator: Ev }).evaluator.settled().live.some(l => l.id === id), id, { timeout: 60_000 });

  // Paused sketch layers may still be delivering their last pictures (L's are 3840 × 2160 each): start
  // once 30 frames in a row are calm, so the drag is measured, not the end of opening.
  await page.evaluate(
    () =>
      new Promise<void>(resolve => {
        let calm = 0, last = 0;
        const tick = (now: number) => {
          calm = last && now - last < 20 ? calm + 1 : 0;
          last = now;
          if (calm >= 30) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );
  const t0 = await task();
  const out = await page.evaluate(
    id =>
      new Promise<{ frames: number[]; lag: number[]; swaps: number[] }>(resolve => {
        const g = window.__gac as unknown as { evaluator: Ev; store: { doc: DocStore } };
        const store = g.store.doc;
        const x0 = store.getState().doc.objects[id]!.transform.x.value;
        const tx0 = g.evaluator.settled().live.find(l => l.id === id)!.matrix[4]!;
        const gesture = store.gesture(id);
        const N = 120, STEP = 3;
        const frames: number[] = [], lag: number[] = [], swaps: number[] = [];
        let ids = g.evaluator.settled().runs.map(r => r.id).join();
        let i = 0, last = 0;
        const tick = (now: number) => {
          if (last) frames.push(now - last);
          last = now;
          // How many frames behind the pointer the shape on screen is.
          const tx = g.evaluator.settled().live.find(l => l.id === id)?.matrix[4] ?? tx0;
          const shown = Math.round((tx - tx0) / STEP);
          if (i > 0) lag.push(i - shown);
          // A frame whose settled runs changed: new pictures to upload, which a drag should never cause.
          const now2 = g.evaluator.settled().runs.map(r => r.id).join();
          if (now2 !== ids) swaps.push(i);
          ids = now2;
          if (i < N) {
            i++;
            gesture.update(s => {
              s.doc.objects[id]!.transform.x.value = x0 + i * STEP;
            });
            requestAnimationFrame(tick);
          } else {
            gesture.commit();
            g.evaluator.display.setLive([]);
            resolve({ frames, lag, swaps });
          }
        };
        requestAnimationFrame(tick);
      }),
    id,
  );
  const work = ((await task()) - t0) / out.frames.length;
  const sorted = (xs: number[]) => [...xs].sort((a, b) => a - b);
  const p95 = (xs: number[]) => sorted(xs)[Math.floor(xs.length * 0.95)] ?? 0;
  // The first frames wait for the first answer; the steady drag is what a hand feels.
  const steady = out.lag.slice(10);
  console.log(`[perf] S2 drag on L: ${out.frames.length} frames, p95 frame ${p95(out.frames).toFixed(1)} ms, main-thread work ${work.toFixed(2)} ms/frame, lag p50 ${sorted(steady)[steady.length >> 1]} p95 ${p95(steady)} frames`);
  // Where the slow frames fall: a few at the start (the first answers) read differently from a steady cost.
  console.log(`[perf] S2 frames where the settled runs changed: ${out.swaps.join(', ') || 'none'}`);
  console.log(`[perf] S2 slowest frames: ${out.frames.map((ms, i) => [i, ms] as const).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([i, ms]) => `#${i} ${ms.toFixed(0)} ms`).join(', ')}`);
  record('drag.l.main-per-frame', work, 'ms', 8, 'Phase 1');
  record('drag.l.frame.p95', p95(out.frames), 'ms', 16.7, 'Phase 1');
  record('drag.l.lag.p95', p95(steady), 'count', 1, 'Phase 1');
});
