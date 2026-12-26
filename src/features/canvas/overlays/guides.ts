// Ruler guides (2.12): a line right across the canvas at each guide, one device pixel, the overlay ink
// at 45%; the one being dragged or under the pointer at full strength.
import type { Graphics as PixiGraphics } from 'pixi.js';
import type { OverlayColors } from '../overlay';
import { deviceLine } from './lines';
import type { GridsDraw } from './view-grids';

export const GUIDE_ALPHA = 0.45;

export function drawGuides(g: PixiGraphics, d: GridsDraw, dpr: number, c: OverlayColors): void {
  const { k, x, y } = d.cam;
  const { w, h } = d.viewport;
  for (const gd of d.guides) {
    const alpha = gd.id === d.hot ? 1 : GUIDE_ALPHA;
    if (gd.axis === 'x') {
      const s = gd.at * k + x;
      if (s >= -1 && s <= w + 1) deviceLine(g, 'x', s, 0, h, dpr, c.ink, alpha);
    } else {
      const s = gd.at * k + y;
      if (s >= -1 && s <= h + 1) deviceLine(g, 'y', s, 0, w, dpr, c.ink, alpha);
    }
  }
}
