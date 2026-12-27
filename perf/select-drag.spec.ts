import { expect, test } from '@playwright/test';
import { cdp, record, throttle, waitForCalm, waitForHooks } from './lib';
import { frameDrag, idleFrameMs, onPage, openPoster, posterCell } from './poster';

// S2 on the Phase 2 poster (2,000 shapes): dragging one shape with the Select tool, the real mouse
// path (pointer events, the select machine, snapping against 2,000 boxes, the live layer). Budget:
// ≤ 8 ms of main-thread work per frame, and the shape on screen at most 1 frame behind the pointer.
// The work is measured again at 4× CPU slow-down (the gate's row for interface work). The shape now
// follows within the frame; the work is still over budget (9–10 ms a frame on the GPU, 27 on
// SwiftShader): recorded as a breach for the Phase 2 gate, not failed.

test('S2: dragging a shape among 2,000 on the poster', async ({ page }) => {
  await page.goto('/');
  await waitForHooks(page);
  await openPoster(page);
  await page.evaluate(() => window.__gac.transport.pause());
  const at = await onPage(page, ...posterCell(20, 25));
  await page.mouse.click(...at);
  await expect.poll(() => page.evaluate(() => window.__gac.store.getState().selection)).toEqual(['s20-25']);
  const s = await cdp(page);
  await waitForCalm(page);
  const idle = await idleFrameMs(page, s);

  // With Ctrl (no snapping) the shape should sit exactly under the pointer: that pass measures the follow.
  const follow = await frameDrag(page, s, 's20-25', at, 60, 3, true);
  // Frames the live layer held the shape; a drag it never caught up with trails by the whole drag.
  const lag = follow.lagged >= 40 ? follow.lagP95 : 60;
  console.log(`[perf] S2 follow: in the live layer for ${follow.lagged} of 60 frames`);
  await page.keyboard.press('Control+z');
  await waitForCalm(page);
  // Snapping on: the full cost of a drag.
  const snap = await frameDrag(page, s, 's20-25', at, 60, 3, false);
  await page.keyboard.press('Control+z');
  await waitForCalm(page);
  await throttle(s, 4);
  const idle4 = await idleFrameMs(page, s, 30);
  const slow = await frameDrag(page, s, 's20-25', at, 40, 3, false);
  await throttle(s, 1);
  // The harness awaits each frame through the driver; what it costs an idle frame is not the drag's.
  const work = Math.max(0, snap.work - idle), work4 = Math.max(0, slow.work - idle4);
  console.log(`[perf] S2 poster: work ${work.toFixed(2)} ms/frame above idle ${idle.toFixed(2)} (4×: ${work4.toFixed(2)} above ${idle4.toFixed(2)}), frame p95 ${snap.frameP95.toFixed(1)} ms, lag p95 ${lag} frames`);
  record('drag.poster.main-per-frame', work, 'ms', 8, 'the Phase 2 gate');
  record('drag.poster.main-per-frame.4x', work4, 'ms', 8, 'the Phase 2 gate');
  record('drag.poster.lag.p95', lag, 'count', 1, 'the Phase 2 gate');
});
