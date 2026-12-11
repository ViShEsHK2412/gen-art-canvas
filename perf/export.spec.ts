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
