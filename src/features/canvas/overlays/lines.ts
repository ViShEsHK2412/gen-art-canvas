// One-device-pixel lines for the overlay (1.15): axis-aligned lines as filled rectangles exactly one
// device pixel thick (nothing for antialiasing to smear), turned lines as Pixi's `pixelLine` strokes.
import type { Graphics as PixiGraphics } from 'pixi.js';

const AXIS = 1e-6;

/** A line one device pixel thick from a to b (snapped points: whole device pixels plus half). */
export function line(g: PixiGraphics, a: readonly [number, number], b: readonly [number, number], dpr: number, color: string, alpha = 1): void {
  const px = 1 / dpr;
  if (Math.abs(a[1] - b[1]) < AXIS) {
    g.rect(Math.min(a[0], b[0]) - px / 2, a[1] - px / 2, Math.abs(b[0] - a[0]) + px, px).fill({ color, alpha });
  } else if (Math.abs(a[0] - b[0]) < AXIS) {
    g.rect(a[0] - px / 2, Math.min(a[1], b[1]) - px / 2, px, Math.abs(b[1] - a[1]) + px).fill({ color, alpha });
  } else {
    g.moveTo(a[0], a[1]).lineTo(b[0], b[1]).stroke({ color, alpha, width: 1, pixelLine: true });
  }
}

/** 3 px on, 3 px off, as the SVG box did when locked. */
export function dashed(g: PixiGraphics, a: readonly [number, number], b: readonly [number, number], dpr: number, color: string): void {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (len < 1e-9) return;
  const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
  for (let s = 0; s < len; s += 6) {
    const e = Math.min(len, s + 3);
    const p: [number, number] = [a[0] + ux * s, a[1] + uy * s], q: [number, number] = [a[0] + ux * e, a[1] + uy * e];
    // Keep axis-aligned dashes on the snapped line.
    if (Math.abs(a[1] - b[1]) < AXIS) p[1] = q[1] = a[1];
    if (Math.abs(a[0] - b[0]) < AXIS) p[0] = q[0] = a[0];
    line(g, p, q, dpr, color);
  }
}

/** A filled strip one device pixel wide on the boundary nearest screen x (vertical) or y (horizontal). */
export function deviceLine(g: PixiGraphics, axis: 'x' | 'y', at: number, from: number, to: number, dpr: number, color: string, alpha: number): void {
  const b = Math.round(at * dpr) / dpr, px = 1 / dpr;
  if (axis === 'x') g.rect(b, from, px, to - from).fill({ color, alpha });
  else g.rect(from, b, to - from, px).fill({ color, alpha });
}
