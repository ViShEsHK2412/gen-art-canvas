import { expect, test } from '@playwright/test';
import { cdp, heapUsed, loadDoc, record, waitForHooks, waitForPictures, workerCount } from './lib';

// Opening and closing things must give their memory back (AC §9).
test('no leaks from panels, dialogs and layers', async ({ page }) => {
  await page.goto('/');
  await waitForHooks(page);
  await page.evaluate(d => window.__gac.openProject(d), loadDoc('m'));
  await waitForPictures(page);
  const s = await cdp(page);

  const exportDialog = async (n: number) => {
    for (let i = 0; i < n; i++) {
      await page.getByRole('button', { name: 'Export', exact: true }).click();
      await page.getByRole('dialog').waitFor();
      await page.keyboard.press('Escape');
      await page.getByRole('dialog').waitFor({ state: 'detached' });
    }
  };
  const tabs = async (n: number) => {
    // The code and timeline panel starts closed (0.13).
    const show = page.getByRole('button', { name: 'Code and timeline', pressed: false });
    if (await show.isVisible()) await show.click();
    for (const tab of ['Timeline', 'Nodes']) {
      for (let i = 0; i < n; i++) {
        await page.getByRole('tab', { name: tab }).click();
        await page.getByRole('tab', { name: 'Code' }).click();
      }
    }
  };
  const layers = async (n: number) => {
    for (let i = 0; i < n; i++) {
      await page.evaluate(() => window.__gac.store.dispatch({ type: 'add', preset: { id: 'blank-canvas', name: 'Leak test', runtime: 'canvas', description: '', code: 'export function draw({ ctx, width, height }) { ctx.fillRect(0, 0, width / 2, height / 2); }' } }));
      await waitForPictures(page);
      await page.evaluate(() => {
        const g = window.__gac;
        g.store.dispatch({ type: 'remove', id: g.store.getState().selectedId! });
      });
    }
  };

  // Warm-up rounds: first opens load code and fill caches once, and V8 compiles hot code over the
  // first rounds, which is not a leak. A heap-snapshot diff (0.25) showed tab switching after one
  // round growing by compiled code (InstructionStream etc., ~1 MB over 40 rounds) and the browser's
  // performance entries, with no app objects; five rounds let that settle before the baseline.
  await exportDialog(5);
  await tabs(5);
  await layers(5);
  await page.waitForTimeout(1500);
  const ctx0 = await page.evaluate(() => window.__gac.perf.contexts.live());
  const workers0 = await workerCount(page);
  const heap0 = await heapUsed(s);

  const parts: Array<[string, () => Promise<void>]> = [
    ['export-dialog', () => exportDialog(20)],
    ['tabs', () => tabs(20)],
    ['layers', () => layers(20)],
  ];
  let before = heap0;
  for (const [name, run] of parts) {
    await run();
    await page.waitForTimeout(1000);
    const after = await heapUsed(s);
    console.log(`[perf] heap after 20× ${name}: ${((after - before) / 1024 / 1024).toFixed(2)} MB`);
    before = after;
  }
  await page.waitForTimeout(1500);
  const heap1 = await heapUsed(s);
  const grew = (heap1 - heap0) / 1024 / 1024;
  record('leak.m.heap-growth', Math.max(0, grew), 'MB', 2);
  expect(await page.evaluate(() => window.__gac.perf.contexts.live()), 'WebGL contexts back to the start').toBe(ctx0);
  expect(await workerCount(page), 'workers back to the start').toBe(workers0);

  // An export of M, Shapes included (1.21: the export worker draws them with an evaluator of its
  // own), so its worker, kept for the next export, is in the baseline the reopens are held to.
  const exportM = () => page.evaluate(() => window.__gac.exportFile('png', { width: 960, height: 540, artboard: { width: 1920, height: 1080 } }).then(u => u.length));
  // Warm-up, as above: the first exports load and compile the export's code (measured: ~9% of the
  // heap in the first rounds, then 0.04 MB over 10 exports and 0.3 MB over 10 reopens).
  for (let i = 0; i < 3; i++) {
    expect(await exportM()).toBeGreaterThan(1000);
    await page.evaluate(d => window.__gac.openProject(d), loadDoc('m'));
    await waitForPictures(page);
  }
  await page.waitForTimeout(1500);
  const textures1 = await page.evaluate(() => window.__gac.snapshots.gpuTextures());
  const workers1 = await workerCount(page);
  const heap1b = await heapUsed(s);

  // Open and close (replace) the project 10 times, exporting each time: the heap may grow at most
  // 10%, and WebGL contexts, workers and GPU textures come back to where they were (1.21).
  for (let i = 0; i < 10; i++) {
    await page.evaluate(d => window.__gac.openProject(d), loadDoc('m'));
    await waitForPictures(page);
    await exportM();
  }
  await page.waitForTimeout(1500);
  const heap2 = await heapUsed(s);
  record('leak.m.reopen-x10-growth', Math.max(0, ((heap2 - heap1b) / heap1b) * 100), '%', 10);
  expect(await page.evaluate(() => window.__gac.perf.contexts.live()), 'WebGL contexts back after 10 reopens').toBe(ctx0);
  expect(await workerCount(page), 'workers back after 10 reopens').toBe(workers1);
  expect(await page.evaluate(() => window.__gac.snapshots.leakedGpu()), 'no dropped snapshot holds a GPU texture').toBe(0);
  expect(await page.evaluate(() => window.__gac.snapshots.gpuTextures()), 'GPU textures back after 10 reopens').toBeLessThanOrEqual(textures1);
});
