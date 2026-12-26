// Safe areas (2.12): the 90% (action) and 80% (title) boxes centred on the artboard, and on a 9:16
// artboard the 4:5 and 1:1 crops a feed shows of it, centred, each edge one device pixel at 50%.
import type { Graphics as PixiGraphics } from 'pixi.js';
import type { OverlayColors } from '../overlay';
import { deviceLine } from './lines';
import type { GridsDraw } from './view-grids';

/** The boxes to draw, art px [x0, y0, x1, y1]. */
export function safeBoxes(W: number, H: number): [number, number, number, number][] {
  const box = (f: number): [number, number, number, number] => [(W * (1 - f)) / 2, (H * (1 - f)) / 2, (W * (1 + f)) / 2, (H * (1 + f)) / 2];
  const out = [box(0.9), box(0.8)];
  // A 9:16 artboard (within 1%): the 4:5 and 1:1 crops, full width, centred.
  if (Math.abs(W / H - 9 / 16) < 0.01 * (9 / 16)) {
    for (const ratio of [4 / 5, 1]) {
      const h = W / ratio;
      out.push([0, (H - h) / 2, W, (H + h) / 2]);
    }
  }
  return out;
}

export function drawSafeAreas(g: PixiGraphics, d: GridsDraw, dpr: number, c: OverlayColors): void {
  const { k, x, y } = d.cam;
  for (const [x0, y0, x1, y1] of safeBoxes(d.artboard.width, d.artboard.height)) {
    const l = x0 * k + x, r = x1 * k + x, t = y0 * k + y, b = y1 * k + y;
    deviceLine(g, 'x', l, t, b, dpr, c.ink, 0.5);
    deviceLine(g, 'x', r, t, b, dpr, c.ink, 0.5);
    deviceLine(g, 'y', t, l, r, dpr, c.ink, 0.5);
    deviceLine(g, 'y', b, l, r, dpr, c.ink, 0.5);
  }
}
