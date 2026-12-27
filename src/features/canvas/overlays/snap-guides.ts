// Snap guides (2.11): the lines Excalidraw's second pass finds at the snapped place, in canvas px. One
// device pixel, the overlay ink at 60% (DESIGN §6.25); point lines carry a 2.5 px × on every point they
// pass through, gap lines a tick at each end. Distance marks are drawn as lines here and labelled by
// `distance-pills.ts`.
import type { Graphics as PixiGraphics } from 'pixi.js';
import type { OverlayColors } from '../overlay';
import { line } from './lines';

export type Pt = readonly [number, number];

export interface SnapDraw {
  /** Lines through snapped points: every point on one shared x or y. */
  points: readonly (readonly Pt[])[];
  /** Equal-gap lines, each from one edge to the next. */
  gaps: readonly { from: Pt; to: Pt }[];
  /** The distance to the nearest neighbour on each side, with its value in art px. */
  distances: readonly { from: Pt; to: Pt; value: number }[];
}

export const GUIDE_ALPHA = 0.6;
const CROSS = 2.5;
const TICK = 4;

const snap = (v: number, dpr: number) => (Math.round(v * dpr - 0.5) + 0.5) / dpr;
const sp = (p: Pt, dpr: number): [number, number] => [snap(p[0], dpr), snap(p[1], dpr)];

/** Traces a × at `p`; the caller strokes every × at once. */
function cross(g: PixiGraphics, p: Pt, dpr: number): void {
  const [x, y] = sp(p, dpr);
  g.moveTo(x - CROSS, y - CROSS).lineTo(x + CROSS, y + CROSS).moveTo(x + CROSS, y - CROSS).lineTo(x - CROSS, y + CROSS);
}

/** A line with a short tick across each end. */
function ticked(g: PixiGraphics, a: Pt, b: Pt, dpr: number, color: string): void {
  const [ax, ay] = sp(a, dpr), [bx, by] = sp(b, dpr);
  line(g, [ax, ay], [bx, by], dpr, color, GUIDE_ALPHA);
  const across = Math.abs(ay - by) < 1e-6;
  for (const [x, y] of [[ax, ay], [bx, by]] as const) {
    if (across) line(g, [x, y - TICK], [x, y + TICK], dpr, color, GUIDE_ALPHA);
    else line(g, [x - TICK, y], [x + TICK, y], dpr, color, GUIDE_ALPHA);
  }
}

/** Draws the guides into `g` (cleared first). */
export function drawSnapGuides(g: PixiGraphics, d: SnapDraw, dpr: number, c: OverlayColors): void {
  g.clear();
  for (const pts of d.points) {
    if (pts.length < 2) continue;
    line(g, sp(pts[0]!, dpr), sp(pts[pts.length - 1]!, dpr), dpr, c.ink, GUIDE_ALPHA);
  }
  // One stroke for every ×, in one colour: a line through 40 shapes of the poster made 120 strokes a
  // frame, and Pixi built each as its own batch. The pixels are the same (one ink, one alpha).
  let crosses = 0;
  for (const pts of d.points) {
    if (pts.length < 2) continue;
    for (const p of pts) cross(g, p, dpr);
    crosses += pts.length;
  }
  if (crosses) g.stroke({ color: c.ink, alpha: GUIDE_ALPHA, width: 1, pixelLine: true });
  for (const l of d.gaps) ticked(g, l.from, l.to, dpr, c.ink);
  for (const m of d.distances) ticked(g, m.from, m.to, dpr, c.ink);
}
