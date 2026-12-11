import { expect, test } from '@playwright/test';
import './gac';
import { openStarter } from './helpers';

// V7: the canvas follows the screen density when it changes (another screen, page zoom). A real
// change fires the media query's change event; headless emulation changes devicePixelRatio without
// firing it, so the test moves the camera and checks the next frame picks the new density up.
test('the canvas backing store follows a DPR change from 1 to 2 by the next frame', async ({ page }) => {
  await openStarter(page);
  const cdp = await page.context().newCDPSession(page);
  const size = page.viewportSize()!;
  const backing = () =>
    page.evaluate(() => {
      const c = document.querySelector('.canvas-host canvas') as HTMLCanvasElement;
      return { w: c.width, css: c.clientWidth };
    });
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: 1, mobile: false });
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  let b = await backing();
  expect(b.w).toBe(Math.round(b.css * 1));
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: 2, mobile: false });
  await page.evaluate(() => {
    const t = window.__gac.camera.get();
    window.__gac.camera.set({ ...t, x: t.x + 1 });
    return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
  b = await backing();
  expect(b.w).toBe(Math.round(b.css * 2));
});
