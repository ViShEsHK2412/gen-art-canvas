import { expect, test } from '@playwright/test';
import { openStarter } from './helpers';
import './gac';

/** The heavy libraries, as they appear in request URLs (dev: /node_modules/.vite/deps/…; build: named chunks). */
const HEAVY = { codemirror: /codemirror/i, xyflow: /xyflow|node-editor/i, mediabunny: /mediabunny/i };

// The browser keeps 250 resource entries by default; the dev server serves more modules than that at
// startup, so later ones (the prefetch) would be dropped. Room for all of them, before the page loads.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => performance.setResourceTimingBufferSize(5000));
});

const resources = (page: import('@playwright/test').Page) => page.evaluate(() => performance.getEntriesByType('resource').map(r => ({ name: r.name, start: r.startTime })));

test('startup loads no CodeMirror, xyflow or mediabunny; the idle prefetch loads them after the first pictures', async ({ page }) => {
  await openStarter(page);
  // Within 3 s of idle after the first pictures, all three have been fetched.
  await expect
    .poll(async () => {
      const names = (await resources(page)).map(r => r.name);
      return Object.values(HEAVY).every(re => names.some(n => re.test(n)));
    }, { timeout: 3_000 })
    .toBe(true);
  const times = await page.evaluate(() => ({ ...window.__gac.prefetch }));
  expect(times.requested, 'the prefetch was asked for').toBeDefined();
  expect(times.started!, 'and began on idle, after it was asked for').toBeGreaterThanOrEqual(times.requested!);
  // The italic font (code strings) is fetched on first use only: prefetching the code panel's code
  // draws nothing, so it is not fetched yet.
  expect((await resources(page)).filter(r => /InterVariable-Italic/.test(r.name)), 'the italic font').toEqual([]);
  // Nothing heavy began loading before the prefetch did: startup itself never asked for it.
  for (const [lib, re] of Object.entries(HEAVY)) {
    const first = Math.min(...(await resources(page)).filter(r => re.test(r.name)).map(r => r.start));
    expect(first, `${lib} first requested at ${first.toFixed(0)} ms, the prefetch began at ${times.started!.toFixed(0)} ms`).toBeGreaterThanOrEqual(times.started! - 1);
  }
});

test('the export worker is made on the first export, not before, and kept for the next', async ({ page }) => {
  await openStarter(page);
  // The idle prefetch has loaded the export panel by now; it makes no worker.
  await expect.poll(async () => (await resources(page)).some(r => HEAVY.mediabunny.test(r.name)), { timeout: 3_000 }).toBe(true);
  expect(await page.evaluate(() => window.__gac.exportWorkers())).toBe(0);
  const png = await page.evaluate(() => window.__gac.exportFile('png', { width: 64, height: 64 }));
  expect(png.startsWith('data:image/png')).toBe(true);
  expect(await page.evaluate(() => window.__gac.exportWorkers())).toBe(1);
  await page.evaluate(() => window.__gac.exportFile('gif', { width: 64, height: 64, to: 6 }));
  expect(await page.evaluate(() => window.__gac.exportWorkers())).toBe(1);
});

test('a lazy panel keeps its panel and tabs while it loads, then shows the panel', async ({ page }) => {
  // Loading held back, so the fallback can be seen: the node editor's code waits until released.
  let release = () => {};
  const held = new Promise<void>(r => (release = r));
  await page.route(/node-editor|xyflow/i, async route => {
    await held;
    await route.continue();
  });
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.store);
  await page.getByRole('button', { name: 'Code and timeline', pressed: false }).click();
  await page.getByRole('tablist', { name: 'Bottom panel' }).getByRole('tab', { name: 'Nodes' }).click();
  const loading = page.getByRole('status', { name: 'Loading the nodes' });
  await expect(loading).toBeAttached();
  // The panel and its tabs are already there, so nothing moves when the editor arrives.
  const box = await page.getByRole('region', { name: 'Nodes' }).boundingBox();
  await expect(page.getByRole('tablist', { name: 'Bottom panel' })).toBeVisible();
  release();
  await expect(loading).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByRole('region', { name: 'Nodes' }).getByRole('button', { name: /add/i }).first()).toBeVisible();
  expect(await page.getByRole('region', { name: 'Nodes' }).boundingBox()).toEqual(box);
});
