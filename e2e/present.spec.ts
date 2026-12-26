import { expect, test, type Page } from '@playwright/test';
import './gac';
import { stillDoc } from './display-doc';
import { openStarter } from './helpers';

/** The editor grid's panel sizes, as the layout sets them. */
const panels = (page: Page) =>
  page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('[style*="--bottom"]')!;
    return { left: el.style.getPropertyValue('--left'), right: el.style.getPropertyValue('--right'), bottom: el.style.getPropertyValue('--bottom') };
  });
const cam = (page: Page) => page.evaluate(() => window.__gac.camera.get());
const seeds = (page: Page) => page.evaluate(() => window.__gac.store.getState().layers.map(l => l.seed));

/**
 * Every pixel of a screenshot outside the fitted artboard (1 px of edge allowed) must be the ground
 * colour exactly: no handles, label, badge, outline, cursor or transport left on screen.
 */
async function strayPixels(page: Page, shot: Buffer) {
  return page.evaluate(async b64 => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = new OffscreenCanvas(img.width, img.height);
    const ctx = c.getContext('2d')!;
    // The ground, as the browser paints it.
    const root = document.querySelector<HTMLElement>('.canvas-frame')!;
    ctx.fillStyle = getComputedStyle(root).backgroundColor;
    ctx.fillRect(0, 0, 1, 1);
    const g = ctx.getImageData(0, 0, 1, 1).data;
    ctx.drawImage(img, 0, 0);
    const px = ctx.getImageData(0, 0, img.width, img.height).data;
    const t = window.__gac.camera.get();
    const host = document.querySelector('.canvas-host')!.getBoundingClientRect();
    const { width: AW, height: AH } = window.__gac.readComposite()!.artboard;
    const s = img.width / window.innerWidth;
    const x0 = (host.left + t.x) * s - 1, y0 = (host.top + t.y) * s - 1;
    const x1 = (host.left + t.x + AW * t.k) * s + 1, y1 = (host.top + t.y + AH * t.k) * s + 1;
    let stray = 0;
    let first = '';
    for (let y = 0; y < img.height; y++)
      for (let x = 0; x < img.width; x++) {
        if (x >= x0 && x < x1 && y >= y0 && y < y1) continue;
        const i = (y * img.width + x) * 4;
        if (px[i] !== g[0] || px[i + 1] !== g[1] || px[i + 2] !== g[2]) {
          stray++;
          first ||= `${x},${y}: ${px[i]} ${px[i + 1]} ${px[i + 2]} (ground ${g[0]} ${g[1]} ${g[2]})`;
        }
      }
    return { stray, first, size: [img.width, img.height], art: [x0, y0, x1, y1].map(Math.round) };
  }, shot.toString('base64'));
}

test('V12: Present shows only the artwork and the ground, and Esc restores the camera and panels', async ({ page }) => {
  await openStarter(page);
  // A view that is not the fit, so restoring it means something.
  await page.evaluate(() => window.__gac.camera.set({ x: 37, y: -12, k: 0.42 }));
  await page.waitForTimeout(100);
  const before = { camera: await cam(page), panels: await panels(page) };
  await page.keyboard.press('KeyF');
  await expect(page.locator('.canvas-frame[data-present]')).toHaveCount(1);
  const mode = await page.locator('.canvas-frame').getAttribute('data-present');
  console.log(`[present] mode: ${mode}`);
  await page.mouse.move(200, 200);
  await page.mouse.move(210, 205);
  await expect(page.locator('.present-transport[data-shown]')).toHaveCount(1);
  await page.waitForTimeout(2100);
  await expect(page.locator('.present-transport[data-shown]')).toHaveCount(0);
  await expect(page.locator('.canvas-frame[data-idle]')).toHaveCount(1);
  const box = (await page.locator('.canvas-frame').boundingBox())!;
  const vp = page.viewportSize()!;
  expect([Math.round(box.width), Math.round(box.height)]).toEqual([vp.width, vp.height]);
  const res = await strayPixels(page, await page.screenshot());
  console.log(`[present] ${JSON.stringify(res)}`);
  expect(res.stray, res.first).toBe(0);

  await page.keyboard.press('Escape');
  await expect(page.locator('.canvas-frame[data-present]')).toHaveCount(0);
  await page.waitForTimeout(700);
  expect(await cam(page)).toEqual(before.camera);
  expect(await panels(page)).toEqual(before.panels);
  await expect(page.locator('.artboard-label')).toBeVisible();
});

test('Present falls back to the whole window when fullscreen is refused', async ({ page }) => {
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = () => Promise.reject(new TypeError('Permissions check failed'));
  });
  await openStarter(page);
  const before = await cam(page);
  await page.getByRole('button', { name: 'Present' }).click();
  await expect(page.locator('.canvas-frame[data-present="window"]')).toHaveCount(1);
  const box = (await page.locator('.canvas-frame').boundingBox())!;
  const vp = page.viewportSize()!;
  expect([box.x, box.y, Math.round(box.width), Math.round(box.height)]).toEqual([0, 0, vp.width, vp.height]);
  await page.waitForTimeout(2100);
  const res = await strayPixels(page, await page.screenshot());
  expect(res.stray, res.first).toBe(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('.canvas-frame[data-present]')).toHaveCount(0);
  await page.waitForTimeout(700);
  expect(await cam(page)).toEqual(before);
});

test('R in Present reseeds every unlocked layer, and one undo restores them all', async ({ page }) => {
  // Three layers, the middle one locked.
  const doc = stillDoc('Three', '128');
  const one = doc.layers[0]!;
  doc.layers = [0, 1, 2].map(i => ({ ...one, id: `l${i}`, name: `Layer ${i}`, seed: 10 + i, locked: i === 1 }));
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.openProject && !!window.__gac.camera);
  await page.evaluate(d => window.__gac.openProject(d), doc);
  await page.waitForFunction(() => window.__gac.store.getState().layers.length === 3);
  const locked = await page.evaluate(() => window.__gac.store.getState().layers.map(l => l.locked));
  expect(locked.filter(Boolean)).toHaveLength(1);
  const before = await seeds(page);
  const rev = await page.evaluate(() => window.__gac.store.getHistory().revision);
  await page.keyboard.press('KeyF');
  await expect(page.locator('.canvas-frame[data-present]')).toHaveCount(1);
  await page.keyboard.press('KeyR');
  await expect.poll(() => seeds(page)).not.toEqual(before);
  const after = await seeds(page);
  after.forEach((s, i) => (locked[i] ? expect(s).toBe(before[i]) : expect(s).not.toBe(before[i])));
  expect(await page.evaluate(() => window.__gac.store.getHistory().revision)).toBe(rev + 1);
  await page.keyboard.press('Escape');
  await expect(page.locator('.canvas-frame[data-present]')).toHaveCount(0);
  await page.keyboard.press('Control+KeyZ');
  expect(await seeds(page)).toEqual(before);
});

test('Ctrl+\\ hides every panel; again restores the sizes; Esc does not leave it', async ({ page }) => {
  await openStarter(page);
  await page.getByRole('button', { name: 'Code and timeline', pressed: false }).click();
  const before = await panels(page);
  expect(before.bottom).not.toBe('0px');
  await page.keyboard.press('Control+Backslash');
  expect(await panels(page)).toEqual({ left: '0px', right: '0px', bottom: '0px' });
  await page.keyboard.press('Escape');
  expect(await panels(page)).toEqual({ left: '0px', right: '0px', bottom: '0px' });
  await page.keyboard.press('Control+Backslash');
  expect(await panels(page)).toEqual(before);
});

test('a fresh profile starts with the code and timeline panel closed: four regions', async ({ page }) => {
  await openStarter(page);
  const p = await panels(page);
  expect(p.bottom).toBe('0px');
  expect(p.left).not.toBe('0px');
  expect(p.right).not.toBe('0px');
  await expect(page.getByRole('button', { name: 'Code and timeline', pressed: false })).toBeVisible();
  // Showing it gives it a useful size.
  await page.getByRole('button', { name: 'Code and timeline', pressed: false }).click();
  expect((await panels(page)).bottom).toBe('240px');
});
