// The layout grid (2.12): columns and rows inside the margin with gutters between (filled faintly, edged
// at 30%), the rule of thirds and the centre cross (at 40%), all over the artboard.
import type { Graphics as PixiGraphics } from 'pixi.js';
import type { LayoutGrid } from '@/features/document/types';
import type { OverlayColors } from '../overlay';
import { deviceLine } from './lines';
import type { GridsDraw } from './view-grids';

/** The bands of `n` tracks across `size` with `margin` at each end and `gutter` between, art px. */
export function tracks(size: number, n: number, margin: number, gutter: number): [number, number][] {
  if (n <= 0) return [];
  const inner = size - 2 * margin - (n - 1) * gutter;
  if (inner <= 0) return [];
  const t = inner / n;
  return Array.from({ length: n }, (_, i) => [margin + i * (t + gutter), margin + i * (t + gutter) + t]);
}

export function drawLayoutGrid(g: PixiGraphics, d: GridsDraw, lg: LayoutGrid, dpr: number, c: OverlayColors): void {
  const { k, x, y } = d.cam;
  const W = d.artboard.width, H = d.artboard.height;
  const sx = (v: number) => v * k + x, sy = (v: number) => v * k + y;
  for (const [a, b] of tracks(W, lg.columns, lg.margin, lg.gutter)) {
    g.rect(sx(a), sy(0), (b - a) * k, H * k).fill({ color: c.ink, alpha: 0.05 });
    deviceLine(g, 'x', sx(a), sy(0), sy(H), dpr, c.ink, 0.3);
    deviceLine(g, 'x', sx(b), sy(0), sy(H), dpr, c.ink, 0.3);
  }
  for (const [a, b] of tracks(H, lg.rows, lg.margin, lg.gutter)) {
    g.rect(sx(0), sy(a), W * k, (b - a) * k).fill({ color: c.ink, alpha: 0.05 });
    deviceLine(g, 'y', sy(a), sx(0), sx(W), dpr, c.ink, 0.3);
    deviceLine(g, 'y', sy(b), sx(0), sx(W), dpr, c.ink, 0.3);
  }
  if (lg.thirds) {
    for (const f of [1 / 3, 2 / 3]) {
      deviceLine(g, 'x', sx(W * f), sy(0), sy(H), dpr, c.ink, 0.4);
      deviceLine(g, 'y', sy(H * f), sx(0), sx(W), dpr, c.ink, 0.4);
    }
  }
  if (lg.centre) {
    deviceLine(g, 'x', sx(W / 2), sy(0), sy(H), dpr, c.ink, 0.4);
    deviceLine(g, 'y', sy(H / 2), sx(0), sx(W), dpr, c.ink, 0.4);
  }
}
