import { test } from '@playwright/test';
import { cdp, median, record, throttle, waitForCalm, waitForHooks } from './lib';
import { onPage, openPoster, posterCell, posterColor } from './poster';

// Selecting on the Phase 2 poster (2,000 shapes): from the press on a shape to the first frame drawn
// after every view shows it (the selection outline and handles, the Inspector showing its fill). Budget
// ≤ 100 ms (19 §3.3), also at 4× CPU slow-down.

test('selecting a shape on the poster updates every view in 100 ms', async ({ page }) => {
  await page.goto('/');
  await waitForHooks(page);
  await openPoster(page);
  await page.evaluate(() => window.__gac.transport.pause());
  const s = await cdp(page);
  await waitForCalm(page);
  const cells: [number, number][] = [[5, 5], [10, 40], [30, 12], [35, 30], [15, 22], [25, 45], [2, 30]];
  /** ms from pointerdown to the frame after the Inspector shows the shape's fill. */
  const timed = async (r: number, c: number) => {
    const id = `s${r}-${c}`;
    const at = await onPage(page, ...posterCell(r, c));
    const want = { id, color: posterColor(r, c) };
    // Armed before the click, and the click sent only once it is armed: under CPU slow-down the
    // browser can handle queued input before a script sent ahead of it.
    await page.evaluate(({ id, color }) => {
      const w = window as unknown as { __selected?: Promise<number> };
      w.__selected = new Promise<number>(resolve => {
        let t0 = 0;
        addEventListener('pointerdown', () => (t0 = performance.now()), { capture: true, once: true });
        const look = () => {
          const shown = t0 && window.__gac.store.getState().selection.join() === id && document.querySelector('section[aria-label="Inspector"]')?.textContent?.includes(color);
          if (shown) requestAnimationFrame(() => resolve(performance.now() - t0));
          else requestAnimationFrame(look);
        };
        look();
      });
    }, want);
    await page.mouse.click(...at);
    const ms = await page.evaluate(() => (window as unknown as { __selected: Promise<number> }).__selected);
    await page.keyboard.press('Escape');
    // A fixed pause, not waitForCalm: at 4× slow-down on SwiftShader frames never get calm enough.
    await page.waitForTimeout(600);
    return ms;
  };
  const fast = await median(5, i => timed(...cells[i]!));
  await throttle(s, 4);
  const slow = await median(3, i => timed(...cells[i + 4] ?? cells[i]!));
  await throttle(s, 1);
  console.log(`[perf] select a shape on the poster: ${fast.toFixed(0)} ms (4×: ${slow.toFixed(0)} ms)`);
  record('select.poster', fast, 'ms', 100);
  record('select.poster.4x', slow, 'ms', 100, 'the Phase 2 gate');
});
