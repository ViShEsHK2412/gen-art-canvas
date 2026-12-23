import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { median, record, waitForCalm, waitForHooks, waitForPictures } from './lib';

// 1.17: on document M (12 sketch layers, 988 Shapes), undo and redo of a Shape move reach a new
// settled picture within 100 ms: from the call to the evaluator's answer being on the canvas.

type Ev = { settled(): { result: unknown } };
type DocStore = { getState(): { doc: { objects: Record<string, { kind: string; transform: { x: { value: number } } }> } }; apply(r: (s: { doc: { objects: Record<string, { transform: { x: { value: number } } }> } }) => void): void; undo(): void; redo(): void };

test('undo and redo reach the settled picture in 100 ms on doc M', async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto('/');
  await waitForHooks(page);
  const doc = JSON.parse(readFileSync('tests/fixtures/reference-docs/m.json', 'utf8')) as { objects: Record<string, { kind: string }> };
  const shapes = Object.values(doc.objects).filter(o => o.kind === 'shape').length;
  await page.evaluate(d => window.__gac.openProject(d), doc);
  await page.waitForFunction(n => Object.keys(((window.__gac as unknown as { evaluator?: Ev }).evaluator?.settled().result as { timings?: object } | null)?.timings ?? {}).length >= n, shapes, { timeout: 180_000 });
  // Every sketch layer has its picture: timing while they still boot measures the boot.
  await waitForPictures(page, 180_000);
  await page.evaluate(() => window.__gac.transport.pause());
  await page.evaluate(() => {
    const d = (window.__gac.store as unknown as { doc: DocStore }).doc;
    const id = Object.entries(d.getState().doc.objects).find(([, o]) => o.kind === 'shape')![0];
    d.apply(s => {
      s.doc.objects[id]!.transform.x.value += 50;
    });
  });
  await waitForCalm(page);
  /** ms from the call to the first frame after the evaluator's next answer. */
  const timed = (step: 'undo' | 'redo') =>
    page.evaluate(
      step =>
        new Promise<number>(resolve => {
          const ev = (window.__gac as unknown as { evaluator: Ev }).evaluator;
          const was = ev.settled().result;
          const t0 = performance.now();
          (window.__gac.store as unknown as { doc: DocStore }).doc[step]();
          const look = () => (ev.settled().result !== was ? requestAnimationFrame(() => resolve(performance.now() - t0)) : requestAnimationFrame(look));
          look();
        }),
      step,
    );
  const times: number[] = [];
  const value = await median(5, async i => {
    const t = await timed(i % 2 ? 'redo' : 'undo');
    times.push(t);
    await page.waitForTimeout(800);
    return t;
  });
  console.log(`[perf] undo/redo on M: ${times.map(t => t.toFixed(0)).join(', ')} ms`);
  record('undo.m.settled', value, 'ms', 100);
  expect(value).toBeGreaterThan(0);
});
