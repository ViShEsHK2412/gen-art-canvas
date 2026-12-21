import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import './gac';

type Gac = { exportSvg(w: number, h: number): Promise<string>; exportHtml(w: number, h: number): Promise<string>; openProject(raw: unknown): Promise<void> };

// A node layer made before FastNoiseLite keeps geo.noise; the same graph in a new layer
// (nodes.runner({ noise: 2 })) draws with FastNoiseLite, which the worker fetches on first use.
test('a new node layer draws with FastNoiseLite, in the app and in the web page export', async ({ page, context }) => {
  const old = JSON.parse(readFileSync('tests/fixtures/projects/composite-node-layer.json', 'utf8')) as { layers: Array<{ code: string }> };
  const fresh = structuredClone(old);
  for (const l of fresh.layers) l.code = l.code.replace('nodes.runner();', 'nodes.runner({ noise: 2 });');
  expect(JSON.stringify(fresh)).not.toBe(JSON.stringify(old));

  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.openProject);
  const svgOf = async (raw: unknown) => {
    await page.evaluate(r => (window.__gac as unknown as Gac).openProject(r), raw);
    return page.evaluate(() => (window.__gac as unknown as Gac).exportSvg(540, 540));
  };
  const before = await svgOf(old);
  const after = await svgOf(fresh);
  expect(before).toContain('<path');
  expect(after).toContain('<path');
  expect(after).not.toBe(before);
  expect(await svgOf(old)).toBe(before); // the old layer still draws exactly as it did

  await page.evaluate(r => (window.__gac as unknown as Gac).openProject(r), fresh);
  const html = await page.evaluate(() => (window.__gac as unknown as Gac).exportHtml(512, 512));
  expect(html).toContain('class FastNoiseLite');
  const exported = await context.newPage();
  const errors: string[] = [];
  exported.on('pageerror', e => errors.push(e.message));
  exported.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await exported.setContent(html);
  await expect(exported.locator('#stage iframe').first()).toBeAttached();
  await exported.waitForTimeout(1500);
  expect(errors).toEqual([]);
});
