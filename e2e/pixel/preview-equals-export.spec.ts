import { expect, test } from '@playwright/test';
import pixelmatch from 'pixelmatch';
import '../gac';
import { openStarter, psnr, psnrLuma, readComposite, requireWebGL, rgbaOf } from '../helpers';

// The starter project at frame 0: what the canvas shows must be what every export writes.
test.describe('preview equals export', () => {
  test.beforeEach(async ({ page }) => {
    // Wide enough to show the 1080² artboard whole at 100%.
    await page.setViewportSize({ width: 2400, height: 1600 });
    await requireWebGL(page);
    await openStarter(page);
  });

  test('PNG matches the canvas at 100%, pixel for pixel', async ({ page }) => {
    // The camera at 100% with the artboard centred on whole pixels.
    await page.evaluate(() => {
      const g = window.__gac;
      const a = g.readComposite()!.artboard;
      const host = document.querySelector('canvas')!.parentElement!;
      g.camera.set({ k: 1, x: Math.round((host.clientWidth - a.width) / 2), y: Math.round((host.clientHeight - a.height) / 2) });
    });
    await page.waitForTimeout(200);
    const shown = await readComposite(page);
    expect(shown.zoom).toBe(1);
    expect(shown.whole, 'the whole artboard is in view').toBe(true);
    const png = await page.evaluate(([w, h, a]) => window.__gac.exportFile('png', { width: w, height: h, artboard: a }), [shown.width, shown.height, shown.artboard] as const);
    const a = await rgbaOf(page, shown.png, shown.width, shown.height);
    const b = await rgbaOf(page, png, shown.width, shown.height);
    expect(pixelmatch(a, b, undefined, shown.width, shown.height, { threshold: 0 })).toBe(0);
  });

  test('GIF, video and SVG match the PNG export', async ({ page }) => {
    const { artboard } = await readComposite(page);
    const W = 512;
    const H = Math.round((W * artboard.height) / artboard.width);
    const exportAs = (format: string) => page.evaluate(([f, w, h, a]) => (window as unknown as { __gac: { exportFile(f: string, s: object): Promise<string> } }).__gac.exportFile(f, { width: w, height: h, artboard: a, quality: 'best' }), [format, W, H, artboard] as const);
    const png = await rgbaOf(page, await exportAs('png'), W, H);

    // GIF: one palette of 256 colours for the whole GIF, so a small loss.
    expect(psnr(await rgbaOf(page, await exportAs('gif'), W, H), png)).toBeGreaterThanOrEqual(30);

    // MP4 (H.264) and WebM (VP9): the first frame. Video keeps brightness at full resolution but colour
    // at half (4:2:0), so thin coloured lines lose colour detail even at the best quality: brightness
    // must match closely (the right frame, not shifted), colour only roughly (channels not broken).
    for (const format of ['mp4', 'webm']) {
      const video = await exportAs(format);
      const first = await page.evaluate(url => (window as unknown as { __gac: { firstVideoFrame(u: string): Promise<string> } }).__gac.firstVideoFrame(url), video);
      const frame = await rgbaOf(page, first, W, H);
      console.log(`[pixel] ${format}: psnr ${psnr(frame, png).toFixed(1)} dB, luma ${psnrLuma(frame, png).toFixed(1)} dB`);
      expect(psnrLuma(frame, png), `${format} brightness`).toBeGreaterThanOrEqual(35);
      expect(psnr(frame, png), `${format} colour`).toBeGreaterThanOrEqual(25);
    }

    // SVG drawn through <img>: anti-aliasing differs, so a small share of pixels may differ.
    const svg = await page.evaluate(([w, h]) => (window as unknown as { __gac: { exportSvg(w: number, h: number): Promise<string> } }).__gac.exportSvg(w, h), [artboard.width, artboard.height] as const);
    const svgPixels = await rgbaOf(page, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, W, H);
    const differing = pixelmatch(svgPixels, png, undefined, W, H, { threshold: 0.2 });
    expect(differing / (W * H)).toBeLessThanOrEqual(0.005);
  });
});
