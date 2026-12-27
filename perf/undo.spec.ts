import { test } from '@playwright/test';
import { median, record, waitForCalm, waitForHooks } from './lib';
import { openPoster } from './poster';

// Undo and redo of a shape move on the Phase 2 poster (2,000 shapes) reach the new settled picture
// within 100 ms: from the call to the first frame after the evaluator's answer (19 §3.3).

type Ev = { settled(): { result: unknown } };

test('undo and redo on the poster reach the settled picture in 100 ms', async ({ page }) => {
  await page.goto('/');
  await waitForHooks(page);
  await openPoster(page);
  await page.evaluate(() => window.__gac.transport.pause());
  await page.evaluate(() => {
    const d = window.__gac.store.doc as unknown as { apply(r: (s: { doc: { objects: Record<string, { transform: { x: { value: number } } }> } }) => void): void };
    d.apply(s => {
      s.doc.objects['s20-25']!.transform.x.value += 50;
    });
  });
  await waitForCalm(page);
  const timed = (step: 'undo' | 'redo') =>
    page.evaluate(
      step =>
        new Promise<number>(resolve => {
          const ev = (window.__gac as unknown as { evaluator: Ev }).evaluator;
          const was = ev.settled().result;
          const t0 = performance.now();
          (window.__gac.store.doc as unknown as Record<'undo' | 'redo', () => void>)[step]();
          const look = () => (ev.settled().result !== was ? requestAnimationFrame(() => resolve(performance.now() - t0)) : requestAnimationFrame(look));
          look();
        }),
      step,
    );
  const times: number[] = [];
  const value = await median(5, async i => {
    const t = await timed(i % 2 ? 'redo' : 'undo');
    times.push(t);
    await waitForCalm(page);
    return t;
  });
  console.log(`[perf] undo/redo on the poster: ${times.map(t => t.toFixed(0)).join(', ')} ms`);
  record('undo.poster.settled', value, 'ms', 100, 'the Phase 2 gate');
});
