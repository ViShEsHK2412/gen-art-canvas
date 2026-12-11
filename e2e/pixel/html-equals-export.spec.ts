import { expect, test } from '@playwright/test';
import pixelmatch from 'pixelmatch';
import { openStarter, readComposite, requireWebGL, rgbaOf } from '../helpers';

// The web page, opened paused (#paused), shows document frame 0: it must match the PNG export.
test('the web page shows the same first frame as the PNG export', async ({ page, context }) => {
  await requireWebGL(page);
  await openStarter(page);
  const { artboard: a } = await readComposite(page);
  const html = await page.evaluate(([w, h]) => (window as unknown as { __gac: { exportHtml(w: number, h: number): Promise<string> } }).__gac.exportHtml(w, h), [a.width, a.height] as const);
  const png = await page.evaluate(([w, h]) => (window as unknown as { __gac: { exportFile(f: string, s: object): Promise<string> } }).__gac.exportFile('png', { width: w, height: h, artboard: { width: w, height: h } }), [a.width, a.height] as const);

  const exported = await context.newPage();
  await exported.setViewportSize({ width: a.width, height: a.height }); // the stage at scale 1
  await exported.route('http://export.test/', r => r.fulfill({ body: html, contentType: 'text/html' }));
  await exported.goto('http://export.test/#paused');
  await exported.waitForFunction(() => [...document.querySelectorAll('iframe')].every(f => (f.contentWindow as unknown as { __ready?: unknown })?.__ready));
  await exported.waitForTimeout(1000);
  const shot = `data:image/png;base64,${(await exported.locator('#stage').screenshot()).toString('base64')}`;

  const A = await rgbaOf(page, shot, a.width, a.height);
  const B = await rgbaOf(page, png, a.width, a.height);
  const differing = pixelmatch(A, B, undefined, a.width, a.height, { threshold: 0.1 });
  console.log(`web page vs PNG: ${differing} of ${a.width * a.height} pixels differ`);
  expect(differing / (a.width * a.height)).toBeLessThanOrEqual(0.001);
});
