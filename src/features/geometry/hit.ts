// Hit testing on flattened curves (2.6, 16 §2.5): point in a shape by its fill rule, distance to its
// outline, and the area used when several hollow shapes hold the point. Plain arithmetic over the
// polylines `flatten.ts` makes, so hover stays synchronous and loads none of the kernel's libraries.
import type { Polyline } from './flatten';
import type { Rect } from './scene-index';

export type FillRule = 'nonzero' | 'evenodd';

/** Winding count over the polylines (open ones close back to their start, as a fill does). */
export function containsPoint(lines: readonly Polyline[], x: number, y: number, rule: FillRule): boolean {
  let winding = 0;
  for (const { xy } of lines) {
    const n = xy.length / 2;
    if (n < 3) continue;
    for (let i = 0; i < n; i++) {
      const ax = xy[2 * i]!, ay = xy[2 * i + 1]!;
      const j = (i + 1) % n;
      const bx = xy[2 * j]!, by = xy[2 * j + 1]!;
      // Half-open on y, so a vertex on the ray counts once.
      if (ay <= y) {
        if (by > y && (bx - ax) * (y - ay) - (x - ax) * (by - ay) > 0) winding++;
      } else if (by <= y && (bx - ax) * (y - ay) - (x - ax) * (by - ay) < 0) winding--;
    }
  }
  return rule === 'evenodd' ? (winding & 1) === 1 : winding !== 0;
}

/** Distance from the point to the nearest outline segment (an open path has no closing segment). */
export function distanceToOutline(lines: readonly Polyline[], x: number, y: number): number {
  let best = Infinity;
  for (const { xy, closed } of lines) {
    const n = xy.length / 2;
    if (n === 1) best = Math.min(best, Math.hypot(xy[0]! - x, xy[1]! - y));
    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const ax = xy[2 * i]!, ay = xy[2 * i + 1]!;
      const j = (i + 1) % n;
      const dx = xy[2 * j]! - ax, dy = xy[2 * j + 1]! - ay;
      const len2 = dx * dx + dy * dy;
      const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2)) : 0;
      const d = Math.hypot(ax + t * dx - x, ay + t * dy - y);
      if (d < best) best = d;
    }
  }
  return best;
}

/** The area the polylines enclose (absolute, summed per polyline): which hollow shape is smallest. */
export function enclosedArea(lines: readonly Polyline[]): number {
  let total = 0;
  for (const { xy } of lines) {
    const n = xy.length / 2;
    let a = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      a += xy[2 * i]! * xy[2 * j + 1]! - xy[2 * j]! * xy[2 * i + 1]!;
    }
    total += Math.abs(a) / 2;
  }
  return total;
}

/** The hover margin in world units: 4.5 screen px (4 on a coarse pointer), never below 0.63 px (Excalidraw's floor). */
export function hitMargin(zoom: number, coarse = false): number {
  return Math.max(coarse ? 4 : 4.5, 0.63) / zoom;
}

/** A shape as hit testing sees it, in world space. */
export interface HitShape {
  id: string;
  lines: readonly Polyline[];
  /** A fill item is on: the inside hits. */
  filled: boolean;
  fillRule: FillRule;
  /** The widest visible stroke, world units (0 without one). */
  strokeWidth: number;
  /** The outline's box (no stroke), for the quick reject. */
  bbox: Rect;
}

/** A sketch layer as hit testing sees it: a quarter-resolution alpha mask placed in world space. */
export interface HitMask {
  id: string;
  alpha: Uint8Array;
  w: number;
  h: number;
  /** World point → mask pixel: [a, b, c, d, tx, ty] (x' = a·x + c·y + tx, y' = b·x + d·y + ty). */
  toMask: readonly [number, number, number, number, number, number];
  /** Mask pixels per world unit, to turn the margin into pixels. */
  scale: number;
}

/** Alpha above 8/255 within the margin (in mask pixels, at least the pixel under the point). */
export function maskHit(m: HitMask, x: number, y: number, margin: number): boolean {
  const [a, b, c, d, tx, ty] = m.toMask;
  const mx = a * x + c * y + tx, my = b * x + d * y + ty;
  const r = Math.max(0, Math.ceil(margin * m.scale));
  const x0 = Math.max(0, Math.floor(mx - r)), x1 = Math.min(m.w - 1, Math.floor(mx + r));
  const y0 = Math.max(0, Math.floor(my - r)), y1 = Math.min(m.h - 1, Math.floor(my + r));
  for (let py = y0; py <= y1; py++) {
    for (let px = x0; px <= x1; px++) {
      if ((px + 0.5 - mx) ** 2 + (py + 0.5 - my) ** 2 > (r + 0.71) ** 2) continue;
      if (m.alpha[py * m.w + px]! > 8) return true;
    }
  }
  return false;
}

export type HitCandidate = ({ kind: 'shape' } & HitShape) | ({ kind: 'mask' } & HitMask);

export interface HitOptions {
  /** World units around the point that still hit (hitMargin). */
  margin: number;
  /** The viewport's area in world units: a hollow shape larger than it is skipped. */
  viewportArea: number;
}

/**
 * The object under the point, from candidates ordered top to bottom (16 §2.5):
 * - an outline within margin + strokeWidth/2 hits at once, filled or not;
 * - a filled shape hits inside, by its fill rule;
 * - a sketch layer hits where its alpha is above 8/255 within the margin;
 * - a hollow shape holding the point is only a fallback: what shows through it (an outline, a
 *   filled shape, sketch pixels) wins, even below it; with nothing else, the smallest hollow shape
 *   holding the point wins, and one larger than the viewport is skipped.
 * Groups, locked and hidden objects are never candidates: the caller leaves them out.
 */
export function pickAt(candidates: readonly HitCandidate[], x: number, y: number, o: HitOptions): string | null {
  let hollow: { id: string; area: number } | null = null;
  for (const c of candidates) {
    if (c.kind === 'mask') {
      if (maskHit(c, x, y, o.margin)) return c.id;
      continue;
    }
    const reach = o.margin + c.strokeWidth / 2;
    const b = c.bbox;
    // Grown by the reach, so a line of zero width or height still passes (tldraw's note).
    if (x < b.x - reach || x > b.x + b.w + reach || y < b.y - reach || y > b.y + b.h + reach) continue;
    if (distanceToOutline(c.lines, x, y) <= reach) return c.id;
    if (!containsPoint(c.lines, x, y, c.fillRule)) continue;
    if (c.filled) return c.id;
    const area = enclosedArea(c.lines);
    if (area <= o.viewportArea && (!hollow || area < hollow.area)) hollow = { id: c.id, area };
  }
  return hollow?.id ?? null;
}
