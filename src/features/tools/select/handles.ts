// The select tool's transform handles on screen (2.10): where they sit around the selection's frame,
// which one a point grabs, and how they thin out on small selections (Graphite). Screen px throughout.
import { HANDLES, type Frame, type Handle } from '@/features/geometry/resize';

export const HANDLE_PX = 8;
/** S7: a handle grabs this far past its square's edge (as the 1.15 layer handles do). */
export const HIT_PX = 4.5;
/** Side targets: this thick along each edge. */
const EDGE_PX = 8;
/**
 * Rotate zones: squares this size diagonally outside each corner. The corner handle takes the first
 * 8.5 px (S7), so the band that rotates stays 10 px wide.
 */
export const ROTATE_ZONE_PX = 18.5;
const PIVOT_PX = 8;

export type Grab = { kind: 'resize'; handle: Handle; name: string } | { kind: 'rotate'; corner: Handle } | { kind: 'pivot' };

export interface HandleLayout {
  /** The frame on screen: centre, size and turn (degrees). */
  frame: Frame;
  /** The squares drawn: name and screen point. */
  squares: { name: string; x: number; y: number; handle: Handle }[];
  /** Side handles are off (a sketch layer can only scale evenly, or the frame is too small). */
  sides: boolean;
  corners: boolean;
  pivot: [number, number] | null;
}

const rad = (deg: number) => (deg * Math.PI) / 180;
const toScreen = (f: Frame, u: number, v: number): [number, number] => {
  const c = Math.cos(rad(f.rotation)), s = Math.sin(rad(f.rotation));
  return [f.cx + u * c - v * s, f.cy + u * s + v * c];
};
const toLocal = (f: Frame, x: number, y: number): [number, number] => {
  const c = Math.cos(rad(f.rotation)), s = Math.sin(rad(f.rotation));
  const dx = x - f.cx, dy = y - f.cy;
  return [dx * c + dy * s, -dx * s + dy * c];
};

/**
 * The handles for a frame already on screen. Midpoints hide below 20 px a side, corners below 12;
 * `even` (a sketch layer in the selection) hides the sides.
 */
export function layoutHandles(f: Frame, even: boolean, pivot: [number, number] | null): HandleLayout {
  const small = Math.min(Math.abs(f.w), Math.abs(f.h));
  const corners = small >= 12;
  const sides = !even && small >= 20;
  const squares = HANDLES.filter(h => (h.hx && h.hy ? corners : sides)).map(h => {
    const [x, y] = toScreen(f, (h.hx * f.w) / 2, (h.hy * f.h) / 2);
    return { name: h.name, x, y, handle: { hx: h.hx, hy: h.hy } };
  });
  return { frame: f, squares, sides: !even, corners, pivot };
}

/** What the point (screen px) grabs, if anything: the pivot, a handle square, an edge, a rotate zone. */
export function grabAt(l: HandleLayout, x: number, y: number, altKey: boolean): Grab | null {
  if (altKey && l.pivot && Math.hypot(x - l.pivot[0], y - l.pivot[1]) <= PIVOT_PX) return { kind: 'pivot' };
  const f = l.frame;
  const [u, v] = toLocal(f, x, y);
  const hw = Math.abs(f.w) / 2, hh = Math.abs(f.h) / 2;
  // The margin reaches outward only: inside the frame a handle takes just its square, so a small
  // selection can still be moved by its middle. The nearest square wins where they overlap.
  const reach = HANDLE_PX / 2 + (Math.abs(u) > hw || Math.abs(v) > hh ? HIT_PX : 0);
  let best: (typeof l.squares)[number] | null = null, bestD = Infinity;
  for (const s of l.squares) {
    const d = Math.max(Math.abs(x - s.x), Math.abs(y - s.y));
    if (d <= reach && d < bestD) {
      best = s;
      bestD = d;
    }
  }
  if (best) return { kind: 'resize', handle: best.handle, name: best.name };
  const du = Math.abs(u) - hw, dv = Math.abs(v) - hh;
  // Below 10 px the edges win over the corners; below 40 px only the outside of the box resizes.
  const tiny = Math.min(hw, hh) * 2 < 40;
  const near = (d: number) => (tiny ? d >= 0 && d <= EDGE_PX : Math.abs(d) <= EDGE_PX / 2);
  if (l.sides || l.corners) {
    const onU = near(du) && dv <= EDGE_PX / 2, onV = near(dv) && du <= EDGE_PX / 2;
    const hx = (u < 0 ? -1 : 1) as -1 | 1, hy = (v < 0 ? -1 : 1) as -1 | 1;
    if (onU && onV && l.corners) return { kind: 'resize', handle: { hx, hy }, name: name(hx, hy) };
    if (l.sides && onU && !onV) return { kind: 'resize', handle: { hx, hy: 0 }, name: name(hx, 0) };
    if (l.sides && onV && !onU) return { kind: 'resize', handle: { hx: 0, hy }, name: name(0, hy) };
  }
  if (du > 0 && dv > 0 && du <= ROTATE_ZONE_PX && dv <= ROTATE_ZONE_PX) return { kind: 'rotate', corner: { hx: u < 0 ? -1 : 1, hy: v < 0 ? -1 : 1 } };
  return null;
}

const name = (hx: number, hy: number) => HANDLES.find(h => h.hx === hx && h.hy === hy)!.name;

/** The screen angle a handle's resize arrow points along (degrees), for its cursor. */
export function handleAngle(f: Frame, h: Handle): number {
  const base = h.hx && h.hy ? (h.hx === h.hy ? 45 : -45) : h.hx ? 0 : 90;
  return base + f.rotation;
}
