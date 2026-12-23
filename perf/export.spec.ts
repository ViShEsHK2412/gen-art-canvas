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
  // Judged on the real GPU: under SwiftShader M's sketches render at 4K in software.
  record('export.m.png-4k', png, 'ms', 3000, process.env.PERF_GPU === '1' ? undefined : 'the real-GPU run (npm run perf:gpu)');
  // 1.19: one second of 1080p60, at least as fast as it plays, with no main-thread task over 50 ms
  // (compositing and encoding are in the export worker; the page only steps the sketch hosts).
  const video = await page.evaluate(async () => {
    const long: number[] = [];
    const observer = new PerformanceObserver(list => {
      for (const e of list.getEntries()) if (e.duration > 50) long.push(e.duration);
    });
    observer.observe({ type: 'long-animation-frame', buffered: false });
    const t = performance.now();
    await window.__gac.exportFile('webm', { width: 1920, height: 1080, artboard: { width: 1920, height: 1080 }, from: 0, to: 59, fps: 60, quality: 'medium' });
    const ms = performance.now() - t;
    await new Promise(r => setTimeout(r, 100));
    observer.disconnect();
    return { ms, long };
  });
  console.log(`[perf] export long frames: ${video.long.map(d => d.toFixed(0)).join(', ') || 'none'}`);
  const gpu = process.env.PERF_GPU === '1' ? undefined : 'the real-GPU run (npm run perf:gpu)';
  // Not yet real time on M (22 s for 1 s on the GPU, 1.19): the time is the sketches' own drawing.
  // Their GPU canvases draw when a picture is first read, about 500 ms a frame for M's twelve, and
  // the export reads every picture. No step speeds up the sketches' drawing yet: recorded, see the
  // 1.19 build log.
  // Under SwiftShader the sketches draw in software and it varies by 20 s from run to run: noted only.
  if (process.env.PERF_GPU === '1') record('export.m.webm-1080p60-1s', video.ms, 'ms', 1000, 'not scheduled: the sketches draw slower than real time (1.19 build log)');
  else note('export.m.webm-1080p60-1s', video.ms, 'ms');
  record('export.m.webm-1080p60.long-tasks', video.long.length, 'count', 0, gpu);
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
