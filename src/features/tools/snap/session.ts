// A snapping session for one gesture (2.11): Excalidraw's searches (geometry/ports/excalidraw-snapping)
// over targets gathered once at the start, with Graphite's feel on top (geometry/ports/graphite-snap-
// tunables): a snap catches at 8 screen px, holds to 12, and a rival must be 2 px nearer to take over;
// nothing new catches while the pointer moves faster than 0.5 px/ms. Each axis is held on its own.
//
// It takes the moving point set as input (a moved selection's box points, or one resize handle), so a
// later step can hand it a chosen base point instead.
import { createSnapCache, nearestSnaps, round, snapLinesAt, type Bounds, type Point, type SnapBox, type SnapCache, type SnapLine } from '@/features/geometry/ports/excalidraw-snapping';
import { holds, TUNABLES, unseats } from '@/features/geometry/ports/graphite-snap-tunables';

/** Faster than this (screen px per ms, smoothed), no new snap catches. */
export const SNAP_SPEED_LIMIT = 0.5;
const SMOOTHING = 0.3;

/** The points of a box that snap: corners, edge midpoints, centre. */
export function boxPoints(b: Bounds): Point[] {
  const [x0, y0, x1, y1] = b;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [cx, y0], [x1, cy], [cx, y1], [x0, cy], [cx, cy]];
}
export const snapBox = (b: Bounds): SnapBox => ({ bounds: b, points: boxPoints(b) });

/** A measured distance to the nearest neighbour on one side, world units. */
export interface DistanceMark {
  from: Point;
  to: Point;
  value: number;
}

export interface SnapResult {
  /** Add to the drag: where the selection snaps to (world units). */
  offset: { x: number; y: number };
  lines: SnapLine[];
  distances: DistanceMark[];
}

export interface SnapFrame {
  /** Camera zoom: screen px per world unit. */
  zoom: number;
  /** Snapping on (the View menu switch, inverted while Ctrl or ⌘ is held). */
  enabled: boolean;
  /** The pointer, screen px, and the time (ms), for the speed gate. */
  pointer: { x: number; y: number };
  now: number;
  /** The axes that may snap (default both): a Shift lock or a side handle moves on one only. */
  axes?: { x: boolean; y: boolean };
}

export interface SnapSession {
  /** The snap for the selection dragged by `drag` (world units, after any Shift lock). */
  update(drag: { x: number; y: number }, f: SnapFrame): SnapResult;
  /** The smoothed pointer speed, screen px per ms. */
  readonly speed: number;
}

export interface SnapOptions {
  /** Search gaps (equal spacing) as well as points: a move does, a resize handle does not. */
  gaps?: boolean;
  /** Boxes that take part in snapping but not in gaps or distances (the artboard). */
  pointsOnly?: readonly SnapBox[];
  /** Measure the distances to the neighbours (default true; a resize handle does not). */
  distances?: boolean;
  /** Ruler guides (2.12), art px: x positions of vertical guides, y of horizontal ones. */
  guides?: { x: readonly number[]; y: readonly number[] };
}

/** Within this many screen px of an object snap, a guide loses the tie: the object is the more specific kind. */
const TIE = TUNABLES.tie;

/** The offset from any moved point to the nearest guide on one axis, or undefined. */
function nearestGuide(points: readonly Point[], d: number, axis: 0 | 1, guides: readonly number[]): number | undefined {
  let best: number | undefined;
  for (const p of points) {
    const v = p[axis] + d;
    for (const g of guides) {
      const off = g - v;
      if (best === undefined || Math.abs(off) < Math.abs(best)) best = off;
    }
  }
  return best;
}

type Held = { target: number } | null;

export function createSnapSession(selection: SnapBox, reference: readonly SnapBox[], o: SnapOptions = {}): SnapSession {
  const gaps = o.gaps ?? true;
  const measure = (at: { x: number; y: number }) => (o.distances ?? true ? distancesAt(selection.bounds, at, reference) : []);
  const cache: SnapCache = createSnapCache([...reference, ...(o.pointsOnly ?? [])], reference);
  const held: { x: Held; y: Held } = { x: null, y: null };
  /** The last snapped place and what it gave: the lines and distances depend on nothing else. */
  let memo: { x: number; y: number; snapped: boolean; lines: SnapResult['lines']; distances: SnapResult['distances'] } | null = null;
  let speed = 0;
  let last: { x: number; y: number; t: number } | null = null;

  const axis = (key: 'x' | 'y', drag: number, nearest: number | undefined, k: number, fast: boolean): number => {
    const h = held[key];
    const rival = nearest === undefined ? null : { distance: Math.abs(nearest) * k, tier: 0 };
    if (h) {
      const own = { distance: Math.abs(h.target - drag) * k, tier: 0 };
      if (holds(own)) {
        if (rival && rival.distance <= TUNABLES.reach && unseats(rival, own)) held[key] = { target: round(drag + nearest!) };
        return held[key]!.target - drag;
      }
      held[key] = null;
    }
    if (rival && !fast && rival.distance <= TUNABLES.reach) {
      // The snapped place is rounded (to 1e-6, as Excalidraw rounds), not the offset: drag + offset
      // then lands exactly on it.
      held[key] = { target: round(drag + nearest!) };
      return held[key]!.target - drag;
    }
    return 0;
  };

  return {
    update(drag, f) {
      if (last) {
        const dt = Math.max(f.now - last.t, 1);
        const v = Math.hypot(f.pointer.x - last.x, f.pointer.y - last.y) / dt;
        speed = speed * (1 - SMOOTHING) + v * SMOOTHING;
      }
      last = { ...f.pointer, t: f.now };
      if (!f.enabled) {
        held.x = held.y = null;
        return { offset: { x: 0, y: 0 }, lines: [], distances: measure(drag) };
      }
      const axes = f.axes ?? { x: true, y: true };
      if (!axes.x) held.x = null;
      if (!axes.y) held.y = null;
      const fast = speed > SNAP_SPEED_LIMIT;
      const reach = TUNABLES.release / f.zoom;
      const near = nearestSnaps(selection, drag, cache, { x: reach, y: reach }, gaps);
      // An object snap, unless a guide is nearer by more than the tie.
      const pick = (obj: number | undefined, guide: number | undefined) =>
        guide === undefined || Math.abs(guide) > reach ? obj : obj === undefined || Math.abs(guide) * f.zoom + TIE < Math.abs(obj) * f.zoom ? guide : obj;
      const gx = o.guides?.x.length ? nearestGuide(selection.points, drag.x, 0, o.guides.x) : undefined;
      const gy = o.guides?.y.length ? nearestGuide(selection.points, drag.y, 1, o.guides.y) : undefined;
      const offset = {
        x: axes.x ? axis('x', drag.x, pick(near.x[0]?.offset, gx), f.zoom, fast) : 0,
        y: axes.y ? axis('y', drag.y, pick(near.y[0]?.offset, gy), f.zoom, fast) : 0,
      };
      const at = { x: round(drag.x + offset.x), y: round(drag.y + offset.y) };
      const snapped = !!(offset.x || offset.y || held.x || held.y);
      // Held on a snap, the place stays put frame after frame: the same lines, as the same arrays, so
      // the canvas need not draw them again.
      if (!memo || memo.x !== at.x || memo.y !== at.y || memo.snapped !== snapped) {
        memo = { x: at.x, y: at.y, snapped, lines: snapped ? snapLinesAt(selection, at, cache, gaps) : [], distances: measure(at) };
      }
      return { offset, lines: memo.lines, distances: memo.distances };
    },
    get speed() {
      return speed;
    },
  };
}

/** The distance from the moved box to its nearest neighbour on each side that overlaps it across. */
export function distancesAt(b: Bounds, d: { x: number; y: number }, reference: readonly SnapBox[]): DistanceMark[] {
  const [x0, y0, x1, y1] = [b[0] + d.x, b[1] + d.y, b[2] + d.x, b[3] + d.y];
  const best: (DistanceMark | null)[] = [null, null, null, null];
  for (const r of reference) {
    const [rx0, ry0, rx1, ry1] = r.bounds;
    const acrossY = Math.max(y0, ry0) <= Math.min(y1, ry1), acrossX = Math.max(x0, rx0) <= Math.min(x1, rx1);
    const my = (Math.max(y0, ry0) + Math.min(y1, ry1)) / 2, mx = (Math.max(x0, rx0) + Math.min(x1, rx1)) / 2;
    const offer = (i: number, m: DistanceMark) => {
      if (m.value > 0 && (!best[i] || m.value < best[i]!.value)) best[i] = m;
    };
    if (acrossY && rx1 <= x0) offer(0, { from: [rx1, my], to: [x0, my], value: x0 - rx1 });
    if (acrossY && rx0 >= x1) offer(1, { from: [x1, my], to: [rx0, my], value: rx0 - x1 });
    if (acrossX && ry1 <= y0) offer(2, { from: [mx, ry1], to: [mx, y0], value: y0 - ry1 });
    if (acrossX && ry0 >= y1) offer(3, { from: [mx, y1], to: [mx, ry0], value: ry0 - y1 });
  }
  return best.filter((m): m is DistanceMark => !!m);
}

/**
 * Alt with a selection, hovering another object (Figma, Graphite): the distances between the two
 * boxes. Apart on an axis: the gap between the facing edges. One inside the other on an axis: from
 * each inner edge out to the outer one.
 */
export function measureBetween(a: Bounds, b: Bounds): DistanceMark[] {
  const out: DistanceMark[] = [];
  const [ax0, ay0, ax1, ay1] = a, [bx0, by0, bx1, by1] = b;
  const my = (Math.max(ay0, by0) + Math.min(ay1, by1)) / 2, mx = (Math.max(ax0, bx0) + Math.min(ax1, bx1)) / 2;
  const cy = Math.max(ay0, by0) <= Math.min(ay1, by1) ? my : (ay0 + ay1) / 2;
  const cx = Math.max(ax0, bx0) <= Math.min(ax1, bx1) ? mx : (ax0 + ax1) / 2;
  const push = (m: DistanceMark) => {
    if (m.value > 1e-9) out.push({ ...m, value: round(m.value) });
  };
  if (ax1 <= bx0) push({ from: [ax1, cy], to: [bx0, cy], value: bx0 - ax1 });
  else if (bx1 <= ax0) push({ from: [bx1, cy], to: [ax0, cy], value: ax0 - bx1 });
  else {
    const [i0, i1, o0, o1] = ax0 >= bx0 && ax1 <= bx1 ? [ax0, ax1, bx0, bx1] : bx0 >= ax0 && bx1 <= ax1 ? [bx0, bx1, ax0, ax1] : [NaN, NaN, NaN, NaN];
    if (!Number.isNaN(i0)) {
      push({ from: [o0, cy], to: [i0, cy], value: i0 - o0 });
      push({ from: [i1, cy], to: [o1, cy], value: o1 - i1 });
    }
  }
  if (ay1 <= by0) push({ from: [cx, ay1], to: [cx, by0], value: by0 - ay1 });
  else if (by1 <= ay0) push({ from: [cx, by1], to: [cx, ay0], value: ay0 - by1 });
  else {
    const [i0, i1, o0, o1] = ay0 >= by0 && ay1 <= by1 ? [ay0, ay1, by0, by1] : by0 >= ay0 && by1 <= ay1 ? [by0, by1, ay0, ay1] : [NaN, NaN, NaN, NaN];
    if (!Number.isNaN(i0)) {
      push({ from: [cx, o0], to: [cx, i0], value: i0 - o0 });
      push({ from: [cx, i1], to: [cx, o1], value: o1 - i1 });
    }
  }
  return out;
}
