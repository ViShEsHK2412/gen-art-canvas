// The transform handles' geometry (1.15), in screen space and snapped to device pixels, with their hit
// testing and drag maths. Pure, so the sizes and snapping are tested without a GPU; `overlay.ts` draws it.
// Same behaviour as the SVG handles it replaces: drag inside to move (Shift: along one axis), a corner to
// scale about the anchor, the round handle to rotate (Shift: 15° steps); arrows nudge 1 (Shift: 10).
import type { LayerTransform } from '@/lib/transform';

/** Handle squares, CSS px. */
export const HANDLE = 8;
/** The rotate stem's length from the top edge, CSS px (temporary: step 2.10 replaces it with rotate zones). */
export const STEM = 24;
/** The rotate knob's radius, CSS px. */
export const KNOB = 4.5;
/** Extra reach around every handle for the pointer, CSS px. */
export const HIT = 4.5;
/** The anchor cross's half length, CSS px. */
export const CROSS = 5;

export type Point = readonly [number, number];

/**
 * A coordinate on a device-pixel line: whole device pixels, plus half a device pixel for odd widths so a
 * 1-device-px line covers one row of pixels instead of two half-lit ones.
 */
export function snap(v: number, dpr: number, deviceWidth = 1): number {
  const base = Math.round(v * dpr) / dpr;
  return deviceWidth % 2 ? base + 0.5 / dpr : base;
}

export const snapPoint = (p: Point, dpr: number): [number, number] => [snap(p[0], dpr), snap(p[1], dpr)];

export interface HandleLayout {
  dpr: number;
  /** The box's corners, snapped, clockwise from the layer's top left. */
  box: [number, number][];
  /** Corner squares: their snapped top-left and size in CSS px (one device px stroke inside). */
  corners: { x: number; y: number; size: number }[];
  /** The rotate stem from the top edge's middle, outward along the layer's own "up", and its knob. */
  stem: { from: [number, number]; to: [number, number] };
  knob: { x: number; y: number; r: number };
  anchor: [number, number];
  locked: boolean;
}

/**
 * Lays the handles out from the box's four corners and the anchor, in screen CSS px. A box smaller than
 * the handles keeps its handles full size (they overlap; the hit order picks rotate, then corners).
 */
export function layout(corners: readonly Point[], anchor: Point, dpr: number, locked = false): HandleLayout {
  const [tl, tr, br, bl] = corners as [Point, Point, Point, Point];
  const topMid: Point = [(tl[0] + tr[0]) / 2, (tl[1] + tr[1]) / 2];
  const bottomMid: Point = [(bl[0] + br[0]) / 2, (bl[1] + br[1]) / 2];
  let ux = topMid[0] - bottomMid[0], uy = topMid[1] - bottomMid[1];
  const len = Math.hypot(ux, uy);
  // A box with no height still has an "up": the edge's normal.
  if (len < 1e-9) {
    const ex = tr[0] - tl[0], ey = tr[1] - tl[1], el = Math.hypot(ex, ey) || 1;
    ux = ey / el;
    uy = -ex / el;
  } else {
    ux /= len;
    uy /= len;
  }
  const from = snapPoint(topMid, dpr);
  const to = snapPoint([topMid[0] + ux * STEM, topMid[1] + uy * STEM], dpr);
  // Squares: whole device pixels for the edge, so the 1-device-px outline is crisp on every side.
  const size = Math.round(HANDLE * dpr) / dpr;
  return {
    dpr,
    box: corners.map(p => snapPoint(p, dpr)),
    corners: corners.map(p => ({ x: Math.round((p[0] - size / 2) * dpr) / dpr, y: Math.round((p[1] - size / 2) * dpr) / dpr, size })),
    stem: { from, to },
    knob: { x: to[0], y: to[1], r: KNOB },
    anchor: snapPoint(anchor, dpr),
    locked,
  };
}

export type Grip = 'rotate' | 'scale' | 'move';

function inside(poly: readonly Point[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!, [xj, yj] = poly[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** What the pointer at (x, y) grabs: rotate knob, then a corner, then the box; null outside. Locked: nothing. */
export function hitTest(l: HandleLayout, x: number, y: number): Grip | null {
  if (l.locked) return null;
  if (Math.hypot(x - l.knob.x, y - l.knob.y) <= l.knob.r + HIT) return 'rotate';
  for (const c of l.corners) {
    const m = HIT;
    if (x >= c.x - m && x <= c.x + c.size + m && y >= c.y - m && y <= c.y + c.size + m) return 'scale';
  }
  return inside(l.box, x, y) ? 'move' : null;
}

export type Drag =
  | { kind: 'move'; x0: number; y0: number; t0: LayerTransform }
  | { kind: 'scale'; ax: number; ay: number; d0: number; t0: LayerTransform }
  | { kind: 'rotate'; ax: number; ay: number; a0: number; t0: LayerTransform };

/** Starts a drag at the pointer (artboard units), with the anchor in artboard units. */
export function startDrag(kind: Grip, p: Point, anchor: Point, t0: LayerTransform): Drag {
  if (kind === 'move') return { kind, x0: p[0], y0: p[1], t0 };
  if (kind === 'scale') return { kind, ax: anchor[0], ay: anchor[1], d0: Math.max(1e-6, Math.hypot(p[0] - anchor[0], p[1] - anchor[1])), t0 };
  return { kind, ax: anchor[0], ay: anchor[1], a0: Math.atan2(p[1] - anchor[1], p[0] - anchor[0]), t0 };
}

/** The transform change for the pointer now (artboard units). */
export function dragTo(d: Drag, p: Point, shift: boolean): Partial<LayerTransform> {
  const [px, py] = p;
  if (d.kind === 'move') {
    let dx = px - d.x0, dy = py - d.y0;
    if (shift) {
      if (Math.abs(dx) > Math.abs(dy)) dy = 0;
      else dx = 0;
    }
    return { x: Math.round(d.t0.x + dx), y: Math.round(d.t0.y + dy) };
  }
  if (d.kind === 'scale') {
    const k = Math.hypot(px - d.ax, py - d.ay) / d.d0;
    return { scale: Math.round(Math.max(0.01, d.t0.scale * k) * 1000) / 1000 };
  }
  let deg = d.t0.rotation + ((Math.atan2(py - d.ay, px - d.ax) - d.a0) * 180) / Math.PI;
  deg = shift ? Math.round(deg / 15) * 15 : Math.round(deg * 10) / 10;
  return { rotation: deg };
}

/** Arrow keys: 1 artboard px, 10 with Shift; null for any other key. */
export function nudge(key: string, shift: boolean, t: LayerTransform): Partial<LayerTransform> | null {
  const step = shift ? 10 : 1;
  const dir: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
  const d = dir[key];
  return d ? { x: t.x + d[0], y: t.y + d[1] } : null;
}
