import { test } from '@playwright/test';
import { loadDoc, median, note, record, waitForHooks, waitForPictures } from './lib';

test('export M as a 4K PNG, and one second of 1080p60 video', async ({ page }) => {
  await page.goto('/');
  await waitForHooks(page);
  await page.evaluate(d => window.__gac.openProject(d), loadDoc('m'));
  await waitForPictures(page);
  const png = await median(3, () =>
    page.evaluate(async () => {
      const t = performance.now();
      await window.__gac.exportFile('png', { width: 3840, height: 2160, artboard: { width: 1920, height: 1080 } });
      return performance.now() - t;
    }),
  );
  record('export.m.png-4k', png, 'ms', 3000, 'Phase 1 (export off the main thread)');
  const video = await page.evaluate(async () => {
    const t = performance.now();
    await window.__gac.exportFile('webm', { width: 1920, height: 1080, artboard: { width: 1920, height: 1080 }, from: 0, to: 59, fps: 60, quality: 'medium' });
    return performance.now() - t;
  });
  // Measured only: encoding moves off the main thread in Phase 1.
  note('export.m.webm-1080p60-1s', video, 'ms');
});

test('export M as one second of 1080p GIF at 20 fps', async ({ page }) => {
  await page.goto('/');
  await waitForHooks(page);
  await page.evaluate(d => window.__gac.openProject(d), loadDoc('m'));
  await waitForPictures(page);
  // One run: a run takes over a minute here, and rendering (the same in every export) varies by
  // 15 s from run to run, so it is noted rather than held to a baseline, like the video.
  test.setTimeout(300_000);
  const gif = await page.evaluate(async () => {
    const t = performance.now();
    await window.__gac.exportFile('gif', { width: 1920, height: 1080, artboard: { width: 1920, height: 1080 }, from: 0, to: 57, fps: 20 });
    return performance.now() - t;
  });
  note('export.m.gif-1080p20-1s', gif, 'ms');
});
