import { test } from '@playwright/test';
import { cdp, record, waitForCalm, waitForHooks } from './lib';
import { openPoster, taskMs } from './poster';

// Scrubbing the Phase 2 poster with 200 of its 2,000 shapes animated: one seek per display frame,
// across the whole timeline and back. Budget: 60 fps, so ≤ 16.7 ms of main-thread work a frame.
// The frame times are printed too; on SwiftShader they also hold the software GPU's drawing.

test('scrubbing the animated poster', async ({ page }) => {
  await page.goto('/');
  await waitForHooks(page);
  await openPoster(page, true);
  await page.evaluate(() => window.__gac.transport.pause());
  const s = await cdp(page);
  await waitForCalm(page);
  const t0 = await taskMs(s);
  const frames = await page.evaluate(
    () =>
      new Promise<number[]>(resolve => {
        const out: number[] = [];
        let i = 0, last = 0;
        const tick = (now: number) => {
          if (last) out.push(now - last);
          last = now;
          if (i >= 240) return resolve(out);
          window.__gac.transport.seek(i < 120 ? i : 239 - i);
          i++;
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );
  const work = ((await taskMs(s)) - t0) / frames.length;
  const sorted = [...frames].sort((a, b) => a - b);
  console.log(`[perf] scrub poster: ${work.toFixed(2)} ms main-thread work a frame, frame p50 ${sorted[sorted.length >> 1]!.toFixed(1)} p95 ${sorted[Math.floor(sorted.length * 0.95)]!.toFixed(1)} ms`);
  record('scrub.poster.main-per-frame', work, 'ms', 16.7, 'the Phase 2 gate');
});
