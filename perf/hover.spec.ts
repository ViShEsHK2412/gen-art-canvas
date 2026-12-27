import { expect, test } from '@playwright/test';
import { cdp, record, throttle, waitForCalm, waitForHooks } from './lib';
import { onPage, openPoster, posterCell, taskMs } from './poster';

// Hover on the Phase 2 poster: the pointer crossing 2,000 shapes, one move a frame, with the hover
// outline following. Budget: ≤ 1 ms of main-thread work per pointer move for the hit test (19 §3.3).
// What is recorded is the Select tool's share of each move (point search, hit test, the outline drawn):
// the same sweep with the Hand tool, which hovers nothing, sets the floor (the driver's input events,
// the browser's own pointer handling, the frame).

test('hover across 2,000 shapes', async ({ page }) => {
  await page.goto('/');
  await waitForHooks(page);
  await openPoster(page);
  await page.evaluate(() => window.__gac.transport.pause());
  const s = await cdp(page);
  await waitForCalm(page);
  const [x0, y] = await onPage(page, ...posterCell(18, 2));
  const [x1] = await onPage(page, ...posterCell(18, 47));
  const frame = () => page.evaluate(() => new Promise(r => requestAnimationFrame(r)));
  const sweep = async (n: number) => {
    let hovered = 0;
    const t0 = await taskMs(s);
    for (let i = 0; i <= n; i++) {
      await s.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0 + ((x1 - x0) * i) / n, y });
      await frame();
      if (i % 10 === 0 && (await page.evaluate(() => window.__gac.select.hover))) hovered++;
    }
    return { per: ((await taskMs(s)) - t0) / (n + 1), hovered };
  };
  const tool = (t: 'select' | 'hand') => page.evaluate(t => window.__gac.tools.set(t), t);
  // Nothing selected: a selection's handles are their own cost, measured by the drag.
  await page.keyboard.press('Escape');
  await sweep(20);
  const fast = await sweep(150);
  expect(fast.hovered, 'the hover outline found shapes along the way').toBeGreaterThan(5);
  await tool('hand');
  const floor = await sweep(150);
  await throttle(s, 4);
  const floor4 = await sweep(80);
  await tool('select');
  const slow = await sweep(80);
  await throttle(s, 1);
  const per = Math.max(0, fast.per - floor.per), per4 = Math.max(0, slow.per - floor4.per);
  console.log(`[perf] hover poster: ${per.toFixed(2)} ms per move over the Hand tool's ${floor.per.toFixed(2)} (4×: ${per4.toFixed(2)} over ${floor4.per.toFixed(2)})`);
  record('hover.poster.main-per-move', per, 'ms', 1, 'the Phase 2 gate');
  record('hover.poster.main-per-move.4x', per4, 'ms', 1, 'the Phase 2 gate');
});
