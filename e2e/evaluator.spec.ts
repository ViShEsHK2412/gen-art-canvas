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
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await page.waitForFunction(() => Object.keys((window.__gac as unknown as Gac).evaluator?.settled().result?.timings ?? {}).filter(k => k.startsWith('o-')).length === 1);
});

test('the M and L documents open with their Shapes evaluated, and the cache stays within its cap', async ({ page }) => {
  test.setTimeout(240_000);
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
});

// The boot queue (1.14): L's 50 sketch layers start at most four at a time, and none hits the setup
// watchdog. L's Shapes are left out here: the test browser draws on the CPU (SwiftShader), and 51
// full-screen vector runs composited in software starve the booting workers; the real GPU run is 1.15's.
test('the L document’s 50 sketch layers boot with none stopped by the watchdog', async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.openProject);
  const doc = JSON.parse(readFileSync('tests/fixtures/reference-docs/l.json', 'utf8')) as { root: string[]; objects: Record<string, { kind: string }> };
  const keep = doc.root.filter(id => doc.objects[id]!.kind !== 'shape');
  expect(keep).toHaveLength(50);
  await page.evaluate(d => (window.__gac as unknown as Gac).openProject(d), { ...doc, root: keep, objects: Object.fromEntries(keep.map(id => [id, doc.objects[id]])) });
  type Pool = { store: { getState(): { layers: { id: string; visible: boolean; runnable: string }[] } }; snapshot(): { statuses: Record<string, { kind: string }> } };
  await page.waitForFunction(
    () => {
      const g = window.__gac as unknown as Pool;
      const st = g.snapshot().statuses;
      return g.store.getState().layers.filter(l => l.visible && l.runnable).every(l => st[l.id] && st[l.id]!.kind !== 'booting');
    },
    undefined,
    { timeout: 240_000 },
  );
  const stopped = await page.evaluate(() => JSON.stringify(Object.entries((window.__gac as unknown as Pool).snapshot().statuses).filter(([, s]) => s.kind === 'hung' || s.kind === 'error')));
  expect(stopped).toBe('[]');
});
