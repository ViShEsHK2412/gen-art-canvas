import { expect, test } from '@playwright/test';
import './gac';
import { openStarter } from './helpers';

// The page itself never scrolls: each panel scrolls its own content. Found at the Phase 1 gate's
// break-ui pass: a selected layer's inspector taller than the window let its visually-hidden text
// (the Libraries rows' descriptions, positioned absolutely with nothing positioned above them) escape
// every clip and stretch the page by 144 px.
test.use({ viewport: { width: 1280, height: 420 } });

test('a tall inspector scrolls inside its panel; the page does not scroll', async ({ page }) => {
  await openStarter(page);
  await page.evaluate(() => window.__gac.store.dispatch({ type: 'select', id: window.__gac.store.getState().layers[0]!.id }));
  const inspector = page.getByRole('region', { name: 'Inspector' });
  // Every fold open, so the Libraries switches (and their hidden descriptions) are laid out.
  await inspector.locator('details.more').evaluateAll(ds => ds.forEach(d => ((d as HTMLDetailsElement).open = true)));
  const body = inspector.locator('.panel__body');
  await expect.poll(() => body.evaluate(b => b.scrollHeight - b.clientHeight)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBe(0);
});
