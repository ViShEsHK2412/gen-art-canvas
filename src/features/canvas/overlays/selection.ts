// The selection overlay (2.8): the hover outline, each selected object's outline, the marquee and the
// objects it would select, in screen space under the handles. One device pixel lines throughout.
import type { Graphics as PixiGraphics } from 'pixi.js';
import type { OverlayColors } from '../overlay';
import { dashed, line } from './lines';

/** A closed or open polyline in canvas CSS px. */
export interface ScreenLine {
  xy: ArrayLike<number>;
  closed: boolean;
}

export interface SelectionDraw {
  hover: readonly ScreenLine[];
  selected: readonly ScreenLine[];
  /** The box around a selection of two or more. */
  bounds: { x: number; y: number; w: number; h: number } | null;
  /** What the marquee would select now: drawn as the hover outline. */
  preview: readonly ScreenLine[];
  marquee: { x: number; y: number; w: number; h: number; touch: boolean } | null;
  /** The artboard on screen: a selected outline that matches it is drawn 1 px inside, so it shows. */
  artboard: { x: number; y: number; w: number; h: number } | null;
  /** The select tool's transform handles (2.10): the frame's corners, the squares, the pivot cross. */
  handles?: { corners: readonly [number, number][]; squares: readonly { x: number; y: number }[]; pivot: [number, number] | null } | null;
  /** A live shape's setting dots (2.14): corner radius, arc ends, sides, inner depth. */
  dots?: readonly [number, number][];
}

export const NO_SELECTION: SelectionDraw = { hover: [], selected: [], bounds: null, preview: [], marquee: null, artboard: null };

/** Snaps to the device pixel grid's centres, so axis-aligned lines are one sharp device pixel. */
const snap = (v: number, dpr: number) => (Math.round(v * dpr - 0.5) + 0.5) / dpr;

function polyline(g: PixiGraphics, l: ScreenLine, dpr: number, color: string, alpha = 1): void {
  const n = l.xy.length / 2;
  if (n < 2) return;
  // Long outlines (a flattened curve) go as one path; boxes as snapped one-pixel rectangles.
  if (n > 8) {
    g.moveTo(l.xy[0]!, l.xy[1]!);
    for (let i = 1; i < n; i++) g.lineTo(l.xy[2 * i]!, l.xy[2 * i + 1]!);
    if (l.closed) g.closePath();
    g.stroke({ color, alpha, width: 1, pixelLine: true });
    return;
  }
  for (let i = 0; i < n - (l.closed ? 0 : 1); i++) {
    const j = (i + 1) % n;
    line(g, [snap(l.xy[2 * i]!, dpr), snap(l.xy[2 * i + 1]!, dpr)], [snap(l.xy[2 * j]!, dpr), snap(l.xy[2 * j + 1]!, dpr)], dpr, color, alpha);
  }
}

type Box = { x: number; y: number; w: number; h: number };
const boxLine = (r: Box): ScreenLine => ({ xy: [r.x, r.y, r.x + r.w, r.y, r.x + r.w, r.y + r.h, r.x, r.y + r.h], closed: true });

/** An axis-aligned rectangle outline equal (to half a pixel) to `r`. */
function sameBox(l: ScreenLine, r: Box): boolean {
  if (l.xy.length !== 8 || !l.closed) return false;
  const xs = [l.xy[0]!, l.xy[2]!, l.xy[4]!, l.xy[6]!], ys = [l.xy[1]!, l.xy[3]!, l.xy[5]!, l.xy[7]!];
  const near = (a: number, b: number) => Math.abs(a - b) <= 0.5;
  return near(Math.min(...xs), r.x) && near(Math.max(...xs), r.x + r.w) && near(Math.min(...ys), r.y) && near(Math.max(...ys), r.y + r.h)
    && xs.every(x => near(x, r.x) || near(x, r.x + r.w)) && ys.every(y => near(y, r.y) || near(y, r.y + r.h));
}

const inset = (r: Box, by: number): Box => ({ x: r.x + by, y: r.y + by, w: r.w - 2 * by, h: r.h - 2 * by });

/** Draws the selection overlay into `g` (cleared first). */
export function drawSelection(g: PixiGraphics, d: SelectionDraw, dpr: number, c: OverlayColors): void {
  g.clear();
  for (const l of [...d.hover, ...d.preview]) polyline(g, l, dpr, c.ink);
  for (const l of d.selected) polyline(g, d.artboard && sameBox(l, d.artboard) ? boxLine(inset(d.artboard, 1)) : l, dpr, c.ink);
  if (d.bounds) polyline(g, boxLine(d.bounds), dpr, c.ink, 0.6);
  const h = d.handles;
  if (h) {
    polyline(g, { xy: h.corners.flat(), closed: true }, dpr, c.ink);
    // 8 px squares on whole device pixels, filled with the surface, one-pixel ink edge.
    const half = 4;
    for (const s of h.squares) {
      const x = Math.round((s.x - half) * dpr) / dpr, y = Math.round((s.y - half) * dpr) / dpr;
      g.rect(x, y, 2 * half, 2 * half).fill({ color: c.fill });
      g.rect(x + 0.5 / dpr, y + 0.5 / dpr, 2 * half - 1 / dpr, 2 * half - 1 / dpr).stroke({ color: c.ink, width: 1 / dpr });
    }
    if (h.pivot) {
      const [px, py] = [snap(h.pivot[0], dpr), snap(h.pivot[1], dpr)];
      line(g, [px - 5, py], [px + 5, py], dpr, c.ink);
      line(g, [px, py - 5], [px, py + 5], dpr, c.ink);
      g.circle(px, py, 2.5).stroke({ color: c.ink, width: 1 / dpr });
    }
  }
  // 8 px dots, filled with the surface, one-pixel ink ring: round, so they never read as resize squares.
  for (const [x, y] of d.dots ?? []) g.circle(x, y, 4).fill({ color: c.fill }).circle(x, y, 4 - 0.5 / dpr).stroke({ color: c.ink, width: 1 / dpr });
  const m = d.marquee;
  if (m && m.w > 0 && m.h > 0) {
    g.rect(m.x, m.y, m.w, m.h).fill({ color: c.ink, alpha: 0.06 });
    const r = { x: snap(m.x, dpr), y: snap(m.y, dpr), w: snap(m.x + m.w, dpr) - snap(m.x, dpr), h: snap(m.y + m.h, dpr) - snap(m.y, dpr) };
    const pts: [number, number][] = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
    for (let i = 0; i < 4; i++) {
      if (m.touch) dashed(g, pts[i]!, pts[(i + 1) % 4]!, dpr, c.ink);
      else line(g, pts[i]!, pts[(i + 1) % 4]!, dpr, c.ink);
    }
  }
}
