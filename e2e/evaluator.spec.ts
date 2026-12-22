import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import './gac';

type Settled = { frame: number; runs: { cacheKey: string; below: string; above: string }[]; result: { timings: Record<string, unknown> } | null };
type Gac = { openProject(raw: unknown): Promise<void>; evaluator?: { settled(): Settled; cache: { bytes: number; cap: number } } };

// 1.14: the evaluator worker starts once the document holds a Shape, answers with one settled run per
// stretch of Shapes, keeps it in the picture cache, and the HUD shows its slowest object.
test('“Add test shape” runs the evaluator worker; the HUD shows its time and the cache its bytes', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.openProject);
  expect(await page.evaluate(() => !!(window.__gac as unknown as Gac).evaluator)).toBe(false); // no Shape, no worker

  await page.getByRole('button', { name: 'Add test shape' }).click();
  await page.waitForFunction(() => ((window.__gac as unknown as Gac).evaluator?.settled().runs.length ?? 0) === 1);
  await page.getByRole('button', { name: 'Add test shape' }).click();
  await page.waitForFunction(() => {
    const s = (window.__gac as unknown as Gac).evaluator?.settled();
    return !!s && Object.keys(s.result?.timings ?? {}).filter(k => k.startsWith('o-')).length === 2;
  });
  const settled = await page.evaluate(() => (window.__gac as unknown as Gac).evaluator!.settled());
  // Two Shapes above the starting sketch layer: one run.
  expect(settled.runs).toHaveLength(1);
  expect(await page.evaluate(() => (window.__gac as unknown as Gac).evaluator!.cache.bytes)).toBeGreaterThan(0);

  await page.keyboard.press('Alt+h');
  const line = page.locator('.hud dt', { hasText: 'Evaluator' }).locator('xpath=following-sibling::dd[1]');
  await expect(line).toHaveText(/ms · Test shape/);
  // Undo removes the second Shape: the evaluator answers again, with one Shape (the sketch layer is timed too).
  await page.getByRole('button', { name: /^Undo/ }).click();
  await page.waitForFunction(() => Object.keys((window.__gac as unknown as Gac).evaluator?.settled().result?.timings ?? {}).filter(k => k.startsWith('o-')).length === 1);
});

test('the M and L documents open with their Shapes evaluated, and the cache stays within its cap', async ({ page }) => {
  test.setTimeout(420_000);
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.openProject);
  for (const name of ['m', 'l']) {
    const doc = JSON.parse(readFileSync(`tests/fixtures/reference-docs/${name}.json`, 'utf8')) as { objects: Record<string, { kind: string }> };
    const shapes = Object.values(doc.objects).filter(o => o.kind === 'shape').length;
    await page.evaluate(d => (window.__gac as unknown as Gac).openProject(d), doc);
    await page.waitForFunction(n => Object.keys((window.__gac as unknown as Gac).evaluator?.settled().result?.timings ?? {}).length >= n, shapes, { timeout: 120_000 });
    const { bytes, cap } = await page.evaluate(() => { const c = (window.__gac as unknown as Gac).evaluator!.cache; return { bytes: c.bytes, cap: c.cap }; });
    expect(bytes).toBeGreaterThan(0);
    expect(bytes).toBeLessThanOrEqual(cap);
  }
  // L's 50 sketch layers boot at most four at a time: none hits the setup watchdog.
  type Pool = { store: { getState(): { layers: { id: string; visible: boolean; runnable: string }[] } }; snapshot(): { statuses: Record<string, { kind: string }> } };
  await page.waitForFunction(
    () => {
      const g = window.__gac as unknown as Pool;
      const st = g.snapshot().statuses;
      return g.store.getState().layers.filter(l => l.visible && l.runnable).every(l => st[l.id] && st[l.id]!.kind !== 'booting');
    },
    undefined,
    { timeout: 180_000 },
  );
  const stopped = await page.evaluate(() => Object.values((window.__gac as unknown as Pool).snapshot().statuses).filter(s => s.kind === 'hung' || s.kind === 'error').length);
  expect(stopped).toBe(0);
});
