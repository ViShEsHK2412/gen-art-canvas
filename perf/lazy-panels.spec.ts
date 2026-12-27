import { test } from '@playwright/test';
import { median, record, waitForHooks, waitForPictures } from './lib';

// The heavy panels load on demand and are prefetched on idle after the first pictures. Once that
// prefetch is done, opening a panel must still feel instant: ≤ 150 ms from the click to the panel.
// Timed in the page (click to the panel's content), so Playwright's own overhead is not counted.
const PANELS = [
  { tab: 'Code', ready: '.cm-editor' },
  { tab: 'Timeline', ready: 'section[aria-label="Timeline"] [role="slider"]' },
  { tab: 'Nodes', ready: 'section[aria-label="Nodes"] .empty, section[aria-label="Nodes"] .react-flow' }, // the starter has no node layer: its empty state
] as const;

test('opening a lazy panel after the first load', async ({ page }) => {
  await page.goto('/');
  await waitForHooks(page);
  // The app opens on an empty artboard (2.19): the Flow lines example gives the panels something to show.
  await page.evaluate(() => window.__gac.loadStarter());
  await waitForPictures(page);
  // The idle prefetch has loaded every panel.
  await page.waitForFunction(() => performance.getEntriesByType('resource').some(r => /xyflow|node-editor/.test(r.name)), undefined, { timeout: 15_000 });
  await page.waitForTimeout(1000);
  await page.getByRole('button', { name: 'Code and timeline', pressed: false }).click();
  for (const { tab, ready } of PANELS) {
    const ms = await median(3, async () => {
      // Away to another tab first, so each run mounts the panel afresh.
      const away = tab === 'Code' ? 'Timeline' : 'Code';
      await page.getByRole('tab', { name: new RegExp(`^${away}`) }).click();
      return page.evaluate(
        ([name, selector]) =>
          new Promise<number>(resolve => {
            const tabEl = [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find(t => t.textContent?.startsWith(name))!;
            const t0 = performance.now();
            tabEl.click();
            const check = () => (document.querySelector(selector) ? resolve(performance.now() - t0) : requestAnimationFrame(check));
            check();
          }),
        [tab, ready] as const,
      );
    });
    record(`panel.open.${tab.toLowerCase()}`, ms, 'ms', 150);
  }
  // The export dialog, on its first open.
  const exportMs = await page.evaluate(
    () =>
      new Promise<number>(resolve => {
        const button = [...document.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent?.trim() === 'Export')!;
        const t0 = performance.now();
        button.click();
        const check = () => (document.querySelector('dialog[open], [role="dialog"]') ? resolve(performance.now() - t0) : requestAnimationFrame(check));
        check();
      }),
  );
  record('panel.open.export', exportMs, 'ms', 150);
});
