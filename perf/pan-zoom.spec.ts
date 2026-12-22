import { expect, test } from '@playwright/test';
import { loadDoc, record, waitForHooks, waitForPictures } from './lib';

// V1: panning and zooming stays smooth and never re-renders React. Four layers of the L document on
// its 3840 × 2160 artboard, at DPR 2. A 5 s burst of Ctrl+wheel zooms and middle-button drags.
// The real-GPU run (perf/gpu.config.ts) sets PERF_DPR to 1.25, as README §3 asks.
test.use({ deviceScaleFactor: Number(process.env.PERF_DPR ?? 2) });

test('pan and zoom: frame time, main-thread work, long frames and React commits', async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto('/');
  await waitForHooks(page);
  // The first four canvas or p5 sketches of L, as in Phase 0 (L's Shapes are left out: this measures the camera).
  const doc = loadDoc('l') as { root: string[]; objects: Record<string, { kind: string; runtime?: string }> };
  const keep = doc.root.filter(id => doc.objects[id]!.kind === 'sketch' && doc.objects[id]!.runtime !== 'pixi').slice(0, 4);
  await page.evaluate(d => window.__gac.openProject(d), { ...doc, root: keep, objects: Object.fromEntries(keep.map(id => [id, doc.objects[id]])) });
  await waitForPictures(page, 240_000);
  // Paused, so the only frames drawn are the camera's.
  await page.evaluate(() => window.__gac.transport.pause());
  await page.waitForTimeout(1000);

  const canvas = (await page.locator('canvas').first().boundingBox())!;
  const cx = Math.round(canvas.x + canvas.width / 2), cy = Math.round(canvas.y + canvas.height / 2);
  await page.evaluate(() => {
    const w = window as unknown as { __loaf: number[]; __raf: number[]; __moves: number; __stop: boolean };
    w.__loaf = [];
    w.__raf = [];
    w.__moves = 0;
    w.__stop = false;
    window.__gac.camera.subscribe(() => w.__moves++);
    // Every display frame during the gesture, as the browser delivers them.
    let last = 0;
    const tick = (now: number) => {
      if (last) w.__raf.push(now - last);
      last = now;
      if (!w.__stop) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) w.__loaf.push(e.duration);
    }).observe({ type: 'long-animation-frame', buffered: false });
    window.__gac.perf.frameDeltas.clear();
    window.__gac.perf.frameWork.clear();
  });
  const commitsBefore = await page.evaluate(() => ({ ...window.__gac.perf.commits }));

  const end = Date.now() + 5000;
  await page.mouse.move(cx, cy);
  let i = 0;
  while (Date.now() < end) {
    if (i % 2 === 0) {
      // A trackpad-style pinch: small pixel deltas, zooming in then out.
      await page.keyboard.down('Control');
      for (let j = 0; j < 10; j++) await page.mouse.wheel(0, i % 4 === 0 ? -8 : 8);
      await page.keyboard.up('Control');
    } else {
      // A middle-button drag.
      await page.mouse.down({ button: 'middle' });
      for (let j = 0; j < 10; j++) await page.mouse.move(cx + (j - 5) * 12, cy + Math.sin(j) * 20);
      await page.mouse.up({ button: 'middle' });
      await page.mouse.move(cx, cy);
    }
    i++;
  }
  await page.waitForTimeout(300);

  const out = await page.evaluate(() => {
    const p = window.__gac.perf;
    const w = window as unknown as { __loaf: number[]; __raf: number[]; __moves: number; __stop: boolean };
    w.__stop = true;
    const raf = [...w.__raf].sort((a, b) => a - b);
    return { p95: raf[Math.floor(raf.length * 0.95)] ?? 0, frames: raf.length, moves: w.__moves, work: p.frameWork.percentile(95), loaf: w.__loaf.filter(d => d > 50).length, commits: { ...p.commits } };
  });
  console.log(`[perf] pan/zoom: ${out.moves} camera moves over ${out.frames} display frames, p95 frame ${out.p95.toFixed(1)} ms, p95 draw work ${out.work.toFixed(1)} ms, long frames > 50 ms: ${out.loaf}`);
  // No React commit at all during the gesture: the camera never goes through React state.
  expect(out.commits).toEqual(commitsBefore);
  expect(out.moves, 'the gesture moved the camera').toBeGreaterThanOrEqual(5);
  record('panzoom.p95', out.p95, 'ms', 16.7, 'Phase 1');
  record('panzoom.work.p95', out.work, 'ms', 8, 'Phase 1');
  // Long frames as a share of the display frames: a raw count rises with how many frames a run paints
  // (18 of 36 at the Phase 0 gate, 28 of 64 on its rerun, the better run), so it flagged noise.
  record('panzoom.loaf-share', out.frames ? (out.loaf / out.frames) * 100 : 0, '%', 0, 'Phase 1');
});
