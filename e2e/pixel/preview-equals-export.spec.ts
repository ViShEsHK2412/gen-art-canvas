import { expect, test } from '@playwright/test';
import pixelmatch from 'pixelmatch';
import { openStarter, psnr, readComposite, requireWebGL, rgbaOf } from '../helpers';

// The starter project at frame 0: what the canvas shows must be what every export writes.
// Until the camera can show 100% (step 0.8), the preview is fitted, so its pixels are a resampled
// copy of the export's and PNG is compared by PSNR. Step 0.8 tightens PNG to 0 differing pixels.
test.describe('preview equals export', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 1200 });
    await requireWebGL(page);
    await openStarter(page);
  });

  test('PNG matches the canvas', async ({ page }) => {
    const shown = await readComposite(page);
    const png = await page.evaluate(([w, h, a]) => (window as unknown as { __gac: { exportFile(f: string, s: object): Promise<string> } }).__gac.exportFile('png', { width: w, height: h, artboard: a }), [shown.width, shown.height, shown.artboard] as const);
    const a = await rgbaOf(page, shown.png, shown.width, shown.height);
    const b = await rgbaOf(page, png, shown.width, shown.height);
    if (shown.zoom === 1) expect(pixelmatch(a, b, undefined, shown.width, shown.height, { threshold: 0 })).toBe(0);
    else expect(psnr(a, b)).toBeGreaterThanOrEqual(30);
  });

  test('GIF, video and SVG match the PNG export', async ({ page }) => {
    const { artboard } = await readComposite(page);
    const W = 512;
    const H = Math.round((W * artboard.height) / artboard.width);
    const exportAs = (format: string) => page.evaluate(([f, w, h, a]) => (window as unknown as { __gac: { exportFile(f: string, s: object): Promise<string> } }).__gac.exportFile(f, { width: w, height: h, artboard: a, quality: 'best' }), [format, W, H, artboard] as const);
    const png = await rgbaOf(page, await exportAs('png'), W, H);

    // GIF: 256 colours per frame, so a small loss.
    expect(psnr(await rgbaOf(page, await exportAs('gif'), W, H), png)).toBeGreaterThanOrEqual(30);

    // MP4 (H.264) and WebM (VP9): the first frame, decoded exactly.
    for (const format of ['mp4', 'webm']) {
      const video = await exportAs(format);
      const first = await page.evaluate(url => (window as unknown as { __gac: { firstVideoFrame(u: string): Promise<string> } }).__gac.firstVideoFrame(url), video);
      expect(psnr(await rgbaOf(page, first, W, H), png), format).toBeGreaterThanOrEqual(35);
    }

    // SVG drawn through <img>: anti-aliasing differs, so a small share of pixels may differ.
    const svg = await page.evaluate(([w, h]) => (window as unknown as { __gac: { exportSvg(w: number, h: number): Promise<string> } }).__gac.exportSvg(w, h), [artboard.width, artboard.height] as const);
    const svgPixels = await rgbaOf(page, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, W, H);
    const differing = pixelmatch(svgPixels, png, undefined, W, H, { threshold: 0.2 });
    expect(differing / (W * H)).toBeLessThanOrEqual(0.005);
  });
});
