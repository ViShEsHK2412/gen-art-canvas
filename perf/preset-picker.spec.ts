import { expect, test, type Page } from '@playwright/test';
import { median, note, record, waitForHooks } from './lib';

// The preset picker: rendering thumbnails into a cold cache must not stall the page, and with a warm
// cache (pictures in IndexedDB) it opens with every visible thumbnail shown in at most 150 ms.

/** Thumbnails of cards in the visible part of the list that are still loading. */
const loadingInView = (page: Page) =>
  page.evaluate(() => {
    const box = document.querySelector('.preset-picker')?.getBoundingClientRect();
    if (!box) return -1;
    return [...document.querySelectorAll('.preset-card__thumb[data-state="loading"]')].filter(t => {
      const r = t.getBoundingClientRect();
      return r.bottom > box.top && r.top < box.bottom;
    }).length;
  });

const open = async (page: Page) => {
  await page.getByRole('button', { name: 'Add layer' }).first().click();
  await expect(page.locator('.preset-picker')).toBeVisible();
};
const close = async (page: Page) => {
  await page.keyboard.press('Escape');
  await expect(page.locator('.preset-picker')).toBeHidden();
};

test('cold thumbnail cache: typing is never held up while thumbnails render', async ({ page }) => {
  await page.goto('/');
  await waitForHooks(page);
  await page.waitForTimeout(1000); // past start-up, whose own long frames are measured elsewhere
  // Opening the dialog is the warm test's measure; this one watches the thumbnails render after it.
  await open(page);
  await page.evaluate(() => {
    type Loaf = PerformanceEntry & { scripts: { duration: number }[] };
    const w = window as unknown as { __loaf: { ms: number; script: number }[]; __input: number[] };
    w.__loaf = [];
    w.__input = [];
    const from = performance.now();
    new PerformanceObserver(list => {
      // Only frames that began after this point: one still running from start-up is not the picker's.
      for (const e of list.getEntries() as Loaf[]) if (e.startTime >= from) w.__loaf.push({ ms: e.duration, script: e.scripts.reduce((n, s) => n + s.duration, 0) });
    }).observe({ type: 'long-animation-frame', buffered: false });
    // How long each key press waited before its handler ran: the page being busy shows up here.
    new PerformanceObserver(list => {
      for (const e of list.getEntries() as PerformanceEventTiming[]) if (e.name === 'keydown') w.__input.push(e.processingStart - e.startTime);
    }).observe({ type: 'event', durationThreshold: 16, buffered: false } as PerformanceObserverInit);
    addEventListener('keydown', () => {}, { capture: true });
  });
  const search = page.getByRole('searchbox', { name: 'Search presets' });
  // Type while the visible thumbnails render, then clear it so they all show.
  for (const ch of 'lines') {
    await search.press(ch);
    await page.waitForTimeout(250);
  }
  await search.fill('');
  await expect.poll(() => loadingInView(page), { timeout: 60_000 }).toBe(0);
  expect(await page.evaluate(() => window.__gac.thumbnails.renders)).toBeGreaterThanOrEqual(3);
  const { loaf, input } = await page.evaluate(() => {
    const w = window as unknown as { __loaf: { ms: number; script: number }[]; __input: number[] };
    return { loaf: w.__loaf, input: w.__input };
  });
  // Key presses are only reported when slow (16 ms or more); none reported means none was held up.
  record('picker.cold.inputDelay', Math.max(0, ...input), 'ms', 50);
  record('picker.cold.longFrameScript', Math.max(0, ...loaf.map(l => l.script)), 'ms', 50);
  // The test browser draws WebGL in software, on the GPU the sketch workers keep busy, so frames can
  // wait on it with the page idle: recorded, not judged.
  note('picker.cold.longFrames', loaf.length, 'count');
});

test('warm thumbnail cache: the picker opens with its thumbnails in 150 ms', async ({ page }) => {
  await page.goto('/');
  await waitForHooks(page);
  // Fill the cache once.
  await open(page);
  await expect.poll(() => loadingInView(page), { timeout: 60_000 }).toBe(0);
  await close(page);
  // Timed inside the page (click to the frame where every visible thumbnail shows), so the test
  // tool's own round trips are not counted.
  const ms = await median(5, async () => {
    const t = await page.evaluate(
      () =>
        new Promise<number>(resolve => {
          const button = [...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === 'Add layer' || b.textContent?.trim() === 'Add layer')!;
          const start = performance.now();
          button.click();
          const tick = () => {
            const box = document.querySelector('.preset-picker')?.getBoundingClientRect();
            const waiting =
              !box ||
              box.height === 0 ||
              [...document.querySelectorAll('.preset-card__thumb[data-state="loading"]')].some(el => {
                const r = el.getBoundingClientRect();
                return r.bottom > box.top && r.top < box.bottom;
              });
            if (waiting) requestAnimationFrame(tick);
            else resolve(performance.now() - start);
          };
          requestAnimationFrame(tick);
        }),
    );
    await close(page);
    return t;
  });
  expect(await page.evaluate(() => window.__gac.thumbnails.hits)).toBeGreaterThanOrEqual(3);
  // Judged on the real GPU (Phase 1 gate): 184–247 ms under SwiftShader, 134 ms there.
  record('picker.warm.open', ms, 'ms', 150, process.env.PERF_GPU === '1' ? undefined : 'the real-GPU run (npm run perf:gpu)');
});
