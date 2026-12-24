// Cost badges (1.22, AD §9): a layer shows its time in the Layers panel only when it takes more than
// 8 ms per frame; a quick layer shows none.
import { expect, test } from '@playwright/test';
import './gac';

// `new Date()` is real time in a sketch (performance.now follows the host's clock).
const slow = "export function draw({ ctx, width, height }) {\n  const end = +new Date() + 15;\n  while (+new Date() < end) {}\n  ctx.fillStyle = '#fff';\n  ctx.fillRect(0, 0, width / 4, height / 4);\n}\n";
const quick = "export function draw({ ctx, width, height }) {\n  ctx.fillStyle = '#888';\n  ctx.fillRect(width / 2, 0, width / 4, height / 4);\n}\n";

test('a badge appears only on the layer that takes over 8 ms per frame', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.store && !!window.__gac.transport);
  for (const [name, code] of [
    ['Slow layer', slow],
    ['Quick layer', quick],
  ] as const) {
    await page.evaluate(([name, code]) => window.__gac.store.dispatch({ type: 'add', preset: { id: 'blank-canvas', name, runtime: 'canvas', description: '', code } }), [name, code] as const);
  }
  const row = (name: string) => page.locator('[data-layer]').filter({ hasText: name });
  await expect(row('Slow layer')).toBeVisible();
  await expect(row('Slow layer').locator('[data-cost]')).toHaveCount(0);

  await page.evaluate(() => window.__gac.transport.play());
  await expect(row('Slow layer').locator('[data-cost]')).toBeVisible({ timeout: 10_000 });
  await expect(row('Slow layer').locator('[data-cost]')).toHaveText(/^\d+ ms$/);
  const ms = Number((await row('Slow layer').locator('[data-cost]').textContent())!.match(/(\d+) ms/)![1]);
  expect(ms).toBeGreaterThan(8);
  await expect(row('Quick layer').locator('[data-cost]')).toHaveCount(0);
  await page.evaluate(() => window.__gac.transport.pause());
});
