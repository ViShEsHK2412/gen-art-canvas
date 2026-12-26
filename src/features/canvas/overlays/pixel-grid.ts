// The pixel grid (2.12): from 400% up (where 0.10 switches the art to nearest-neighbour), a line on
// every art pixel boundary inside the artboard, one device pixel, the overlay ink at 10%.
import type { Graphics as PixiGraphics } from 'pixi.js';
import type { OverlayColors } from '../overlay';
import { deviceLine } from './lines';
import type { GridsDraw } from './view-grids';

export const PIXEL_GRID_MIN_ZOOM = 4;
export const PIXEL_GRID_ALPHA = 0.1;

export function drawPixelGrid(g: PixiGraphics, d: GridsDraw, dpr: number, c: OverlayColors): void {
  const { k, x, y } = d.cam;
  if (k < PIXEL_GRID_MIN_ZOOM) return;
  const { w, h } = d.viewport;
  // Only the art pixels on screen and inside the artboard.
  const x0 = Math.max(0, Math.ceil(-x / k)), x1 = Math.min(d.artboard.width, Math.floor((w - x) / k));
  const y0 = Math.max(0, Math.ceil(-y / k)), y1 = Math.min(d.artboard.height, Math.floor((h - y) / k));
  if (x0 > x1 || y0 > y1) return;
  const top = Math.max(0, y), bottom = Math.min(h, d.artboard.height * k + y);
  const left = Math.max(0, x), right = Math.min(w, d.artboard.width * k + x);
  for (let i = x0; i <= x1; i++) deviceLine(g, 'x', i * k + x, top, bottom, dpr, c.ink, PIXEL_GRID_ALPHA);
  for (let j = y0; j <= y1; j++) deviceLine(g, 'y', j * k + y, left, right, dpr, c.ink, PIXEL_GRID_ALPHA);
}
