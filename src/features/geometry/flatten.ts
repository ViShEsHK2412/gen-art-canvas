// Curves to polylines (1.8), by adaptive halving: flat parts get few points, tight bends many. The tolerance follows the zoom, in power-of-two buckets, so a shape
// is not flattened again on every zoom step.
import { points, type Cubic, type PathData } from './path';

/** How far a flattened line may stray from the curve, in screen pixels. */
export const SCREEN_TOLERANCE = 0.25;
/** Export flattens to 0.1 px at the export scale. */
export const EXPORT_TOLERANCE = 0.1;

/**
 * The flattening tolerance in document units for a zoom and device pixel ratio: 0.25 screen px,
 * rounded down to a power of two. Every zoom inside one 2× band, (2^k, 2^(k+1)], gets the same one.
 */
export function toleranceFor(zoom: number, dpr = 1): number {
  const pixels = zoom * dpr;
  if (!(pixels > 0) || !Number.isFinite(pixels)) return SCREEN_TOLERANCE;
  const q = SCREEN_TOLERANCE / pixels;
  // log2 can round at a band's edge; doubling and halving are exact, so settle the last step with them.
  let t = 2 ** Math.floor(Math.log2(q));
  while (t > q) t /= 2;
  while (t * 2 <= q) t *= 2;
  return t;
}

/** The tolerance in document units for an export drawn at `scale` output px per document unit. */
export const exportTolerance = (scale: number) => EXPORT_TOLERANCE / scale;

/** The distance from (px, py) to the segment (ax, ay)–(bx, by). */
function toSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/** Deep enough for a 2^24 split of any curve; past it a piece is far below any tolerance we use. */
const MAX_DEPTH = 24;

/**
 * One cubic's points after its start (the start is the previous segment's end), by halving until
 * flat. The test is exact, not a heuristic: a cubic lies inside the hull of its control points,
 * and the distance to a segment is convex, so it is largest at a hull corner. When both controls
 * are within `tolerance` of the chord segment, the whole piece is.
 */
function cubicInto(x0: number, y0: number, c1x: number, c1y: number, c2x: number, c2y: number, x1: number, y1: number, tolerance: number, out: number[], depth = 0): void {
  if (depth >= MAX_DEPTH || (toSegment(c1x, c1y, x0, y0, x1, y1) <= tolerance && toSegment(c2x, c2y, x0, y0, x1, y1) <= tolerance)) {
    out.push(x1, y1);
    return;
  }
  // de Casteljau at t = 0.5.
  const ax = (x0 + c1x) / 2, ay = (y0 + c1y) / 2, bx = (c1x + c2x) / 2, by = (c1y + c2y) / 2, cx = (c2x + x1) / 2, cy = (c2y + y1) / 2;
  const dx = (ax + bx) / 2, dy = (ay + by) / 2, ex = (bx + cx) / 2, ey = (by + cy) / 2;
  const mx = (dx + ex) / 2, my = (dy + ey) / 2;
  cubicInto(x0, y0, ax, ay, dx, dy, mx, my, tolerance, out, depth + 1);
  cubicInto(mx, my, ex, ey, cx, cy, x1, y1, tolerance, out, depth + 1);
}

export interface Polyline {
  /** x0, y0, x1, y1, … */
  xy: Float64Array;
  closed: boolean;
}

/** A path as one polyline. A closed path does not repeat its first point at the end. */
export function flattenPath(path: PathData, tolerance: number): Polyline {
  const all = points(path);
  const xy: number[] = [];
  if (all.length) xy.push(all[0]!.x, all[0]!.y);
  const t = Math.max(tolerance, 1e-6);
  for (let i = 0; i < all.length - 1 + (path.closed ? 1 : 0); i++) {
    const a = all[i]!, b = all[(i + 1) % all.length]!;
    cubicInto(a.x, a.y, a.x + (a.out?.[0] ?? 0), a.y + (a.out?.[1] ?? 0), b.x + (b.in?.[0] ?? 0), b.y + (b.in?.[1] ?? 0), b.x, b.y, t, xy);
  }
  if (path.closed && xy.length >= 4 && xy[xy.length - 2] === xy[0] && xy[xy.length - 1] === xy[1]) xy.length -= 2;
  return { xy: Float64Array.from(xy), closed: path.closed };
}

/** Several paths at one tolerance. */
export const flatten = (paths: readonly PathData[], tolerance: number): Polyline[] => paths.map(p => flattenPath(p, tolerance));

/** A cubic's point at t. */
export function cubicAt(c: Cubic, t: number): [number, number] {
  const u = 1 - t;
  const a = u * u * u, b = 3 * u * u * t, d = 3 * u * t * t, e = t * t * t;
  return [a * c[0] + b * c[2] + d * c[4] + e * c[6], a * c[1] + b * c[3] + d * c[5] + e * c[7]];
}
