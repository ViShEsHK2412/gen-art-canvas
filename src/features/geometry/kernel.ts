// The geometry kernel (1.9): one API over the picked libraries.
// - Paper.js 1.0 (rc.1) does booleans, offsets and outlines on curves, keeping them curves;
// - Clipper2 does the same on polygons: the generative work, and the check and fallback below;
// - bezier-js finds the nearest point on a curve.
//
// The guard (S12): after every Paper boolean, offset or outline, every number must be finite and
// the area must agree with Clipper2 on flattened copies (and, for booleans, make sense against the
// operands). If not, or if Paper throws, Clipper2's result is refitted into curves and returned with
// `approximated: true`. Nothing here throws on awkward input.
import { Bezier } from 'bezier-js';
import { areaPathsD, differenceD, EndType, FillRule as ClipperRule, inflatePathsD, intersectD, JoinType, simplifyPathsD, unionD, xorD, type PathsD } from 'clipper2-ts';
import { exclude as paperExclude, intersect as paperIntersect, subtract as paperSubtract, unite as paperUnite, type PathValues, type RegionValues } from 'paper/boolean';
import { offset as paperOffset, outline as paperOutline, type ProfilePath } from 'paper/offset';
import { simplify as paperSimplify } from 'paper/smoothing';
import type { WidthProfile } from '@/features/document/types';
import { flatten } from './flatten';
import { createPath, points, toCubics, toSegmentValues, type Cubic, type NewPoint, type PathData } from './path';
import type { Rect } from './scene-index';

export type FillRule = 'nonzero' | 'evenodd';
export type BooleanOp = 'unite' | 'subtract' | 'intersect' | 'exclude';
export type Join = 'miter' | 'round' | 'bevel';
export type Cap = 'butt' | 'round' | 'square';

export interface KernelResult {
  paths: PathData[];
  /** How the paths fill (a boolean's holes run against its outlines, so nonzero is usual). */
  fillRule: FillRule;
  /** True when Paper's curves failed the guard and Clipper2's polygons, refitted, were used instead. */
  approximated: boolean;
}

export interface OutlineOptions {
  width: number;
  cap: Cap;
  join: Join;
  miterLimit: number;
  dash?: { array: number[]; offset: number };
  profile?: WidthProfile;
}

export interface GeometryKernel {
  boolean(op: BooleanOp, a: PathData[], b: PathData[], fillRule: FillRule): KernelResult;
  offset(paths: PathData[], d: number, o: { join: Join; miterLimit: number }): KernelResult;
  outline(paths: PathData[], o: OutlineOptions): KernelResult;
  simplify(paths: PathData[], tolerance: number): PathData[];
  /** Polygons as flat x, y arrays (generative work). */
  polyBoolean(op: BooleanOp, a: Float64Array[], b: Float64Array[], rule: FillRule): Float64Array[];
  polyOffset(polys: Float64Array[], d: number, join: Join, end: 'polygon' | 'joined' | Cap, miterLimit: number, arcTolerance: number): Float64Array[];
  area(paths: PathData[], rule?: FillRule): number;
  bounds(paths: PathData[]): Rect;
  nearest(path: PathData, pt: [number, number]): { t: number; seg: number; d: number };
  contains(paths: PathData[], pt: [number, number], rule: FillRule): boolean;
}

// ---- Conversions ------------------------------------------------------------------------------------

const toPaper = (p: PathData): PathValues => ({ segments: toSegmentValues(p), closed: p.closed });
const region = (paths: readonly PathData[], fillRule: FillRule): RegionValues => ({ paths: paths.map(toPaper), fillRule });

const handle = (h: number[] | null | undefined): [number, number] | null => (h && (h[0] !== 0 || h[1] !== 0) ? [h[0]!, h[1]!] : null);

let made = 0;
/** A result path from Paper's values. Its points are corners: their handles are kept as they are. */
function fromPaper(p: PathValues): PathData {
  const pts: NewPoint[] = p.segments.map(seg => {
    const triple = Array.isArray(seg[0]);
    const pt = (triple ? seg[0] : seg) as number[];
    return { x: pt[0]!, y: pt[1]!, in: triple ? handle(seg[1] as number[] | null) : null, out: triple ? handle(seg[2] as number[] | null) : null, mode: 'corner' };
  });
  return createPath(`k${(made++).toString(36)}`, pts, p.closed);
}

const toPathD = (xy: ArrayLike<number>) => {
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i + 1 < xy.length; i += 2) out.push({ x: xy[i]!, y: xy[i + 1]! });
  return out;
};
const fromPathD = (p: readonly { x: number; y: number }[]) => {
  const xy = new Float64Array(p.length * 2);
  p.forEach((q, i) => {
    xy[2 * i] = q.x;
    xy[2 * i + 1] = q.y;
  });
  return xy;
};

/** Polygons of paths at a tolerance (an open path fills as if closed, as a canvas fill does). */
/**
 * Polygons of paths for Clipper2 checks. Each path is flattened at least as finely as its own size
 * asks: a small circle far from the others would otherwise be flattened at the whole set's tolerance
 * and lose area (a radius-1 circle 150 units from another lost 0.1%, past the guard's 1e-3).
 */
const polys = (paths: readonly PathData[], tolerance: number): PathsD =>
  paths
    .flatMap(p => flatten([p], Math.min(tolerance, checkTolerance(extent([p]).diag))))
    .map(l => toPathD(l.xy))
    .filter(p => p.length >= 3);

const RULE: Record<FillRule, ClipperRule> = { nonzero: ClipperRule.NonZero, evenodd: ClipperRule.EvenOdd };
const JOIN: Record<Join, JoinType> = { miter: JoinType.Miter, round: JoinType.Round, bevel: JoinType.Bevel };

// ---- Scale ------------------------------------------------------------------------------------------

function extent(paths: readonly PathData[]): { diag: number; maxAbs: number } {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of paths)
    for (const q of points(p))
      for (const [x, y] of [[q.x, q.y], [q.x + (q.in?.[0] ?? 0), q.y + (q.in?.[1] ?? 0)], [q.x + (q.out?.[0] ?? 0), q.y + (q.out?.[1] ?? 0)]] as const) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
  if (minX > maxX) return { diag: 1, maxAbs: 1 };
  return { diag: Math.hypot(maxX - minX, maxY - minY) || 1, maxAbs: Math.max(Math.abs(minX), Math.abs(minY), Math.abs(maxX), Math.abs(maxY)) };
}

/** Fine enough that flattening changes an area far less than the guard's 1e-3. */
const checkTolerance = (diag: number) => Math.max(diag * 1e-5, 1e-9);

/**
 * Clipper2 rounds to integers after scaling by 10^precision. Keep scaled coordinates under 10^12, so
 * its exact arithmetic stays well inside the safe integer range, and use at most 8 decimals.
 */
const precisionFor = (maxAbs: number) => Math.max(0, Math.min(8, Math.floor(12 - Math.log10(Math.max(maxAbs, 1e-12)))));

const polyMaxAbs = (list: readonly ArrayLike<number>[]) => {
  let m = 0;
  for (const xy of list) for (let i = 0; i < xy.length; i++) m = Math.max(m, Math.abs(xy[i]!));
  return m;
};

// ---- The guard --------------------------------------------------------------------------------------

function finite(region: RegionValues): boolean {
  for (const p of region.paths)
    for (const seg of p.segments)
      for (const part of Array.isArray(seg[0]) ? (seg as (number[] | null | undefined)[]) : [seg as number[]])
        if (part) for (const n of part) if (!Number.isFinite(n)) return false;
  return true;
}

/** The area a set of polygons covers under a fill rule. */
const coverArea = (p: PathsD, rule: FillRule, precision: number) => (p.length ? Math.abs(areaPathsD(unionD(p, RULE[rule], precision))) : 0);

function clipperOp(op: BooleanOp, a: PathsD, b: PathsD, rule: FillRule, precision: number): PathsD {
  const r = RULE[rule];
  switch (op) {
    case 'unite':
      return unionD(a, b, r, precision);
    case 'intersect':
      return intersectD(a, b, r, precision);
    case 'subtract':
      return differenceD(a, b, r, precision);
    default:
      return xorD(a, b, r, precision);
  }
}

/** Whether a boolean's area is possible at all, given its operands' areas. */
function sensible(op: BooleanOp, area: number, a: number, b: number, slack: number): boolean {
  switch (op) {
    case 'unite':
      return area >= Math.max(a, b) - slack && area <= a + b + slack;
    case 'intersect':
      return area <= Math.min(a, b) + slack;
    case 'subtract':
      return area <= a + slack;
    default:
      return area <= a + b + slack;
  }
}

/**
 * Clipper2's polygons refitted into curves (Paper's curve fitter), for an approximated result. The
 * fitter checks its error only at the input points, so at a sharp corner a curve can bulge between
 * them (5% too much area was seen where a circle meets a square). A refit that changes the area by
 * more than 1e-3 is not used: the polygon is, thinned to `tolerance` by Clipper2's own simplify.
 */
function refit(p: PathsD, tolerance: number, precision: number): PathData[] {
  const want = Math.abs(areaPathsD(p));
  try {
    const fitted = p.map(poly => fromPaper(paperSimplify({ segments: poly.map(q => [q.x, q.y]), closed: true }, { tolerance })));
    const { diag } = extent(fitted);
    const area = coverArea(polys(fitted, checkTolerance(diag)), 'nonzero', precision);
    if (fitted.every(f => points(f).every(q => Number.isFinite(q.x) && Number.isFinite(q.y))) && Math.abs(area - want) <= 1e-3 * Math.max(want, Number.MIN_VALUE)) return fitted;
  } catch {
    // The polygon below.
  }
  return simplifyPathsD(p, tolerance, true).map(poly => fromPaper({ segments: poly.map(q => [q.x, q.y]), closed: true }));
}

/** How the guard judged the last call: for tests and the cost display. */
export const guardLog: { op: string; reason: 'ok' | 'threw' | 'not-finite' | 'area' }[] = [];
const note = (op: string, reason: 'ok' | 'threw' | 'not-finite' | 'area') => {
  guardLog.push({ op, reason });
  if (guardLog.length > 1000) guardLog.splice(0, guardLog.length - 1000);
};

// ---- Booleans ---------------------------------------------------------------------------------------

function booleanOp(op: BooleanOp, a: PathData[], b: PathData[], fillRule: FillRule): KernelResult {
  const { diag, maxAbs } = extent([...a, ...b]);
  const tol = checkTolerance(diag);
  const precision = precisionFor(maxAbs);
  const A = polys(a, tol), B = polys(b, tol);
  const reference = clipperOp(op, A, B, fillRule, precision);
  const areaA = coverArea(A, fillRule, precision), areaB = coverArea(B, fillRule, precision);
  const slack = 1e-3 * Math.max(areaA, areaB, Number.MIN_VALUE);
  try {
    const ra = region(a, fillRule), rb = region(b, fillRule);
    const r = op === 'unite' ? paperUnite([ra, rb]) : op === 'intersect' ? paperIntersect(ra, rb) : op === 'subtract' ? paperSubtract(ra, rb) : paperExclude(ra, rb);
    if (!finite(r)) note(op, 'not-finite');
    else {
      const paths = r.paths.map(fromPaper);
      const area = coverArea(polys(paths, tol), r.fillRule, precision);
      const want = Math.abs(areaPathsD(reference));
      if (sensible(op, area, areaA, areaB, slack) && Math.abs(area - want) <= slack) {
        note(op, 'ok');
        return { paths, fillRule: r.fillRule, approximated: false };
      }
      note(op, 'area');
    }
  } catch {
    note(op, 'threw');
  }
  return { paths: refit(reference, diag * 1e-4, precision), fillRule: 'nonzero', approximated: true };
}

// ---- Offset and outline -----------------------------------------------------------------------------

/** Offsets and outlines join corners slightly differently in the two libraries (Clipper squares a
 * miter past its limit where Paper bevels it), so their areas are compared a little more loosely. */
const STROKE_SLACK = 5e-3;

function offsetOp(paths: PathData[], d: number, o: { join: Join; miterLimit: number }): KernelResult {
  const { diag, maxAbs } = extent(paths);
  const tol = checkTolerance(diag);
  const precision = precisionFor(maxAbs + Math.abs(d));
  const P = polys(paths, tol);
  // Clipper offsets one outline at a time; the shape first becomes non-overlapping outlines.
  const reference = inflatePathsD(unionD(P, ClipperRule.NonZero, precision), d, JOIN[o.join], EndType.Polygon, o.miterLimit, precision, tol);
  try {
    const r = paperOffset(region(paths, 'nonzero'), d, { join: o.join, miterLimit: o.miterLimit });
    if (!finite(r)) note('offset', 'not-finite');
    else {
      const out = r.paths.map(fromPaper);
      const area = coverArea(polys(out, tol), r.fillRule, precision);
      const want = Math.abs(areaPathsD(reference));
      if (Math.abs(area - want) <= STROKE_SLACK * Math.max(want, coverArea(P, 'nonzero', precision), Number.MIN_VALUE)) {
        note('offset', 'ok');
        return { paths: out, fillRule: r.fillRule, approximated: false };
      }
      note('offset', 'area');
    }
  } catch {
    note('offset', 'threw');
  }
  return { paths: refit(reference, diag * 1e-4, precision), fillRule: 'nonzero', approximated: true };
}

/** A flattened polyline cut into dashes. */
function dashPolyline(xy: Float64Array, closed: boolean, array: number[], offset: number): Float64Array[] {
  const pattern = array.filter(n => n > 0);
  const total = pattern.reduce((s, n) => s + n, 0);
  if (!total) return [xy];
  const pts: [number, number][] = [];
  for (let i = 0; i < xy.length; i += 2) pts.push([xy[i]!, xy[i + 1]!]);
  if (closed && pts.length) pts.push(pts[0]!);
  const out: Float64Array[] = [];
  let k = 0, left = 0, on = true;
  // Start `offset` into the pattern.
  let skip = ((offset % total) + total) % total;
  while (skip >= pattern[k]!) {
    skip -= pattern[k]!;
    k = (k + 1) % pattern.length;
    on = !on;
  }
  left = pattern[k]! - skip;
  let current: number[] = on && pts.length ? [pts[0]![0], pts[0]![1]] : [];
  for (let i = 0; i < pts.length - 1; i++) {
    let [x, y] = pts[i]!;
    const [x1, y1] = pts[i + 1]!;
    let len = Math.hypot(x1 - x, y1 - y);
    while (len > 0) {
      const step = Math.min(len, left);
      const t = step / len;
      x += (x1 - x) * t;
      y += (y1 - y) * t;
      len -= step;
      left -= step;
      if (on) current.push(x, y);
      if (left <= 1e-12) {
        if (on && current.length >= 4) out.push(Float64Array.from(current));
        on = !on;
        k = (k + 1) % pattern.length;
        left = pattern[k]!;
        current = on ? [x, y] : [];
      }
    }
  }
  if (on && current.length >= 4) out.push(Float64Array.from(current));
  return out;
}

const END: Record<Cap, EndType> = { butt: EndType.Butt, round: EndType.Round, square: EndType.Square };

function outlineOp(paths: PathData[], o: OutlineOptions): KernelResult {
  const { diag, maxAbs } = extent(paths);
  const tol = checkTolerance(diag);
  const precision = precisionFor(maxAbs + o.width);
  const lines = flatten(paths, tol);
  const reference: PathsD = [];
  for (const l of lines) {
    const pieces = o.dash ? dashPolyline(l.xy, l.closed, o.dash.array, o.dash.offset) : [l.xy];
    const whole = !o.dash && l.closed;
    const end = whole ? EndType.Joined : END[o.cap];
    reference.push(...inflatePathsD(pieces.map(toPathD), o.width / 2, JOIN[o.join], end, o.miterLimit, precision, tol));
  }
  const merged = reference.length ? unionD(reference, ClipperRule.NonZero, precision) : [];
  try {
    const input: ProfilePath[] = paths.map(p => {
      const v: ProfilePath = toPaper(p);
      // 6.15 settles what a profile means; until then its widths are left + right, along the path.
      if (o.profile?.length) v.profile = o.profile.map(e => ({ offset: e.t, width: e.left + e.right }));
      return v;
    });
    const r = paperOutline(input, { width: o.width, cap: o.cap, join: o.join, miterLimit: o.miterLimit, ...(o.dash ? { dashArray: o.dash.array, dashOffset: o.dash.offset } : {}) });
    if (!finite(r)) note('outline', 'not-finite');
    else {
      const out = r.paths.map(fromPaper);
      // A variable width has no Clipper2 counterpart: only finiteness is checked for it.
      if (o.profile?.length) {
        note('outline', 'ok');
        return { paths: out, fillRule: r.fillRule, approximated: false };
      }
      const area = coverArea(polys(out, tol), r.fillRule, precision);
      const want = Math.abs(areaPathsD(merged));
      if (Math.abs(area - want) <= STROKE_SLACK * Math.max(want, Number.MIN_VALUE)) {
        note('outline', 'ok');
        return { paths: out, fillRule: r.fillRule, approximated: false };
      }
      note('outline', 'area');
    }
  } catch {
    note('outline', 'threw');
  }
  return { paths: refit(merged, diag * 1e-4, precision), fillRule: 'nonzero', approximated: true };
}

// ---- Measuring --------------------------------------------------------------------------------------

/** The exact bounds of cubics: their ends and the roots of their derivatives. */
function cubicBounds(cubics: readonly Cubic[]): Rect {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const take = (x: number, y: number) => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };
  const at = (p0: number, p1: number, p2: number, p3: number, t: number) => {
    const u = 1 - t;
    return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
  };
  for (const c of cubics) {
    take(c[0], c[1]);
    take(c[6], c[7]);
    for (const axis of [0, 1]) {
      const p0 = c[axis]!, p1 = c[2 + axis]!, p2 = c[4 + axis]!, p3 = c[6 + axis]!;
      // B'(t)/3 = a t² + b t + c
      const a = -p0 + 3 * p1 - 3 * p2 + p3, b = 2 * (p0 - 2 * p1 + p2), k = p1 - p0;
      const roots: number[] = [];
      if (Math.abs(a) < 1e-12) {
        if (Math.abs(b) > 1e-12) roots.push(-k / b);
      } else {
        const disc = b * b - 4 * a * k;
        if (disc >= 0) roots.push((-b + Math.sqrt(disc)) / (2 * a), (-b - Math.sqrt(disc)) / (2 * a));
      }
      for (const t of roots)
        if (t > 0 && t < 1) {
          const v = at(p0, p1, p2, p3, t);
          // Only this axis's extreme matters; the other coordinate (an end's) is already inside.
          if (axis === 0) take(v, c[1]);
          else take(c[0], v);
        }
    }
  }
  if (minX > maxX) return { x: 0, y: 0, w: 0, h: 0 };
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

function bounds(paths: PathData[]): Rect {
  const cubics: Cubic[] = [];
  for (const p of paths) {
    const pts = points(p);
    if (pts.length === 1) cubics.push([pts[0]!.x, pts[0]!.y, pts[0]!.x, pts[0]!.y, pts[0]!.x, pts[0]!.y, pts[0]!.x, pts[0]!.y]);
    cubics.push(...toCubics(p));
  }
  return cubicBounds(cubics);
}

/** Winding count over flattened segments, so the fill rule decides. */
function contains(paths: PathData[], [px, py]: [number, number], rule: FillRule): boolean {
  const { diag } = extent(paths);
  let winding = 0;
  for (const line of flatten(paths, checkTolerance(diag))) {
    const xy = line.xy;
    const n = xy.length / 2;
    if (n < 2) continue;
    for (let i = 0; i < n; i++) {
      const ax = xy[2 * i]!, ay = xy[2 * i + 1]!;
      const j = (i + 1) % n;
      const bx = xy[2 * j]!, by = xy[2 * j + 1]!;
      // Half-open rule on y, so a vertex on the ray counts once.
      if (ay <= py) {
        if (by > py && (bx - ax) * (py - ay) - (px - ax) * (by - ay) > 0) winding++;
      } else if (by <= py && (bx - ax) * (py - ay) - (px - ax) * (by - ay) < 0) winding--;
    }
  }
  return rule === 'evenodd' ? (winding & 1) === 1 : winding !== 0;
}

function nearest(path: PathData, [x, y]: [number, number]): { t: number; seg: number; d: number } {
  const cubics = toCubics(path);
  if (!cubics.length) {
    const p = points(path)[0];
    return { t: 0, seg: 0, d: p ? Math.hypot(p.x - x, p.y - y) : Infinity };
  }
  let best = { t: 0, seg: 0, d: Infinity };
  cubics.forEach((c, seg) => {
    const r = new Bezier(...c).project({ x, y });
    if (r.d < best.d) best = { t: r.t, seg, d: r.d };
  });
  return best;
}

// ---- The kernel -------------------------------------------------------------------------------------

export const kernel: GeometryKernel = {
  boolean: booleanOp,
  offset: offsetOp,
  outline: outlineOp,
  simplify: (paths, tolerance) => paths.map(p => fromPaper(paperSimplify(toPaper(p), { tolerance }))),
  polyBoolean(op, a, b, rule) {
    const precision = precisionFor(polyMaxAbs([...a, ...b]));
    return clipperOp(op, a.map(toPathD), b.map(toPathD), rule, precision).map(fromPathD);
  },
  polyOffset(list, d, join, end, miterLimit, arcTolerance) {
    const precision = precisionFor(polyMaxAbs(list) + Math.abs(d));
    const e = end === 'polygon' ? EndType.Polygon : end === 'joined' ? EndType.Joined : END[end];
    return inflatePathsD(list.map(toPathD), d, JOIN[join], e, miterLimit, precision, arcTolerance).map(fromPathD);
  },
  area(paths, rule = 'nonzero') {
    const { diag, maxAbs } = extent(paths);
    return coverArea(polys(paths, checkTolerance(diag)), rule, precisionFor(maxAbs));
  },
  bounds,
  nearest,
  contains,
};
