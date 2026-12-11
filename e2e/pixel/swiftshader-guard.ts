import { chromium } from '@playwright/test';
import { SWIFTSHADER_ARGS } from '../browser-args';

/** Global setup: pixel and speed results need WebGL. Without it the whole run fails, never skips. */
export default async function swiftshaderGuard(): Promise<void> {
  const browser = await chromium.launch({ args: process.env.GAC_NO_WEBGL ? ['--disable-webgl', '--disable-3d-apis'] : SWIFTSHADER_ARGS });
  try {
    const page = await browser.newPage();
    const renderer = await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return null;
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      return info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'unknown';
    });
    if (!renderer) throw new Error('WebGL is not available in the test browser, so pixel tests cannot run. Run `npx playwright install chromium`.');
    console.log(`WebGL renderer: ${renderer}`);
  } finally {
    await browser.close();
  }
}
