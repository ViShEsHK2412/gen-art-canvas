import { expect, type Page } from '@playwright/test';

// What the app exposes on window.__gac in development builds (src/lib/dev-hook.ts).
export interface Composite {
  png: string;
  zoom: number;
  width: number;
  height: number;
  artboard: { width: number; height: number };
  whole: boolean;
}

/** Opens the app on the starter project (the Flow lines example; a first open is empty since 2.19), paused at frame 0. */
export async function openStarter(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => {
    const g = (window as unknown as { __gac?: Record<string, unknown> }).__gac;
    return !!g?.readComposite && !!g.store && !!g.transport && !!g.loadStarter;
  });
  await page.evaluate(() => {
    const g = (window as unknown as { __gac: { loadStarter(): void; transport: { pause(): void; seek(f: number): void } } }).__gac;
    g.loadStarter();
    g.transport.pause();
    g.transport.seek(0);
  });
  await settle(page);
}

/** Waits until every layer has its picture for this frame and two reads 300 ms apart are identical. */
export async function settle(page: Page): Promise<void> {
  let last = '';
  await expect
    .poll(
      async () => {
        const now = await page.evaluate(() => {
          const g = (window as unknown as { __gac: { snapshot(): { refining: Set<string>; hosts: Map<string, unknown> }; readComposite(): { png: string } | null } }).__gac;
          const snap = g.snapshot();
          // A stopped layer will never settle: say so instead of timing out on a blank canvas.
          const stopped = Object.values((snap as unknown as { statuses: Record<string, { kind: string }> }).statuses).find(st => st.kind === 'hung' || st.kind === 'error');
          if (stopped) throw new Error(`a layer ${stopped.kind === 'hung' ? 'stopped responding' : 'failed'} before the canvas settled (often a starved machine)`);
          if (snap.refining.size > 0 || snap.hosts.size === 0) return '';
          return g.readComposite()?.png ?? '';
        });
        const same = now !== '' && now === last;
        last = now;
        return same;
      },
      { timeout: 30_000, intervals: [300] },
    )
    .toBe(true);
}

export const readComposite = (page: Page) => page.evaluate(() => (window as unknown as { __gac: { readComposite(): Composite } }).__gac.readComposite());

/** Decodes any image data URL (PNG, GIF, SVG) in the page and returns its RGBA bytes at w × h. */
export async function rgbaOf(page: Page, url: string, w: number, h: number): Promise<Buffer> {
  const b64 = await page.evaluate(
    async ({ url, w, h }) => {
      const img = new Image();
      img.src = url;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const bytes = ctx.getImageData(0, 0, w, h).data;
      let s = '';
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(s);
    },
    { url, w, h },
  );
  return Buffer.from(b64, 'base64');
}

/** Peak signal-to-noise ratio in dB over RGB (alpha ignored). Identical pictures give Infinity. */
/** PSNR of brightness alone (BT.601 luma): video stores colour at half resolution (4:2:0), brightness in full. */
export function psnrLuma(a: Buffer, b: Buffer): number {
  let sum = 0;
  let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    const d = 0.299 * (a[i]! - b[i]!) + 0.587 * (a[i + 1]! - b[i + 1]!) + 0.114 * (a[i + 2]! - b[i + 2]!);
    sum += d * d;
    n++;
  }
  return sum === 0 ? Infinity : 10 * Math.log10((255 * 255) / (sum / n));
}

export function psnr(a: Buffer, b: Buffer): number {
  let sum = 0;
  let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const d = a[i + c]! - b[i + c]!;
      sum += d * d;
      n++;
    }
  }
  return sum === 0 ? Infinity : 10 * Math.log10((255 * 255) / (sum / n));
}

/** Fails the test unless the page has WebGL (SwiftShader in headless runs): pixel results need it. */
export async function requireWebGL(page: Page): Promise<void> {
  const renderer = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return null;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'unknown';
  });
  expect(renderer, 'WebGL is missing, so pixel tests cannot run').not.toBeNull();
}

