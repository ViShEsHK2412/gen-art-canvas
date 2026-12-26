// Live shapes (2.13): a rectangle, ellipse, polygon or star's Params as paths, in the shape's local
// units with its box at [0, w] × [0, h]. Every renderer, hit test and snap reads the same paths, so the
// worker and the canvas draw the same outline. Ids are stable: path `${objId}:${index}`, points 0…n−1
// in order (references to them hold while the Params stay the same).
import { contextAt, resolveParam, type ResolveContext } from '@/features/document/resolve';
import { PRIMITIVE_META } from '@/features/document/meta-registry';
import type { Param, ParamValue, PathData, PrimitiveKind, ShapeObject, ShapeSource } from '@/features/document/types';
import { createPath, type NewPoint, type Vec } from './path';

export type CornerKind = 'round' | 'inverted' | 'chamfer';
type Values = Readonly<Record<string, ParamValue>>;

const num = (v: ParamValue | undefined, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const cornerKind = (v: ParamValue | undefined): CornerKind => (v === 'inverted' || v === 'chamfer' ? v : 'round');
/** The handle length, per unit radius, of one cubic drawing a circular arc through `angle` radians. */
const kappa = (angle: number) => (4 / 3) * Math.tan(angle / 4);

/** A new live shape's source with each Param at its default, or as `values` says. */
export function primitiveSource(kind: PrimitiveKind, values: Values = {}): ShapeSource {
  const meta = PRIMITIVE_META[kind];
  const params: Record<string, Param> = {};
  for (const [key, m] of Object.entries(meta)) params[key] = { value: values[key] ?? m.default, main: { kind: 'fixed' }, extras: [] };
  return { kind, params };
}

/** Whether the outline can change from frame to frame (a Param is keyed or driven). */
export function sourceStill(source: ShapeSource): boolean {
  if (source.kind === 'path') return true;
  return Object.values(source.params).every(p => p.main.kind === 'fixed' && p.extras.length === 0);
}

/** A live shape's Params at `ctx`, each limited to its range. */
export function primitiveValues(source: Exclude<ShapeSource, { kind: 'path' }>, ctx: ResolveContext): Record<string, ParamValue> {
  const meta = PRIMITIVE_META[source.kind];
  const out: Record<string, ParamValue> = {};
  for (const [key, m] of Object.entries(meta)) {
    const p = source.params[key];
    let v = p ? resolveParam(p, m, ctx) : m.default;
    if (typeof v === 'number' && m.range) v = clamp(v, m.range[0], m.range[1]);
    out[key] = v;
  }
  return out;
}

/** A shape's outline at `frame` (or `ctx`): its own paths, or its live Params worked out. */
export function shapePaths(o: ShapeObject, at: number | ResolveContext): PathData[] {
  if (o.source.kind === 'path') return o.source.paths;
  const ctx = typeof at === 'number' ? contextAt(at, o.id, o.seed) : at;
  return primitivePaths(o.id, o.source.kind, primitiveValues(o.source, ctx));
}

// Paths from Params are a pure function of them: one cache entry per object keeps every reader of the
// same frame (hit test, snap, transform, the evaluator) from working them out again.
const cache = new Map<string, { key: string; paths: PathData[] }>();
const CACHE_MAX = 4096;

/** The paths of a live shape `kind` with Params `v`. */
export function primitivePaths(objId: string, kind: PrimitiveKind, v: Values): PathData[] {
  const key = `${kind}|${JSON.stringify(v)}`;
  const hit = cache.get(objId);
  if (hit && hit.key === key) return hit.paths;
  const paths = build(objId, kind, v);
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
  cache.set(objId, { key, paths });
  return paths;
}

function build(objId: string, kind: PrimitiveKind, v: Values): PathData[] {
  const w = Math.max(0, num(v.w, 100)), h = Math.max(0, num(v.h, 100));
  const pid = (i: number) => `${objId}:${i}`;
  switch (kind) {
    case 'rect': {
      const linked = v.radiusLinked !== false;
      const corners = ['tl', 'tr', 'br', 'bl'] as const;
      const radii = corners.map(c => Math.max(0, num(linked ? v.radius : v[`radius_${c}`], 0)));
      const kinds = corners.map(c => cornerKind(linked ? v.cornerKind : v[`kind_${c}`]));
      return [createPath(pid(0), rectPoints(w, h, radii, kinds), true)];
    }
    case 'ellipse':
      return ellipsePaths(pid, w, h, num(v.start, 0), num(v.end, 360), clamp(num(v.inner, 0), 0, 1));
    case 'polygon':
    case 'star': {
      const n = Math.round(clamp(num(v.sides, 5), 3, 60));
      const verts = polygonVertices(w, h, n, kind === 'star' ? clamp(num(v.inner, 0.5), 0.05, 1) : null);
      const r = Math.max(0, num(v.radius, 0));
      return [createPath(pid(0), cornered(verts, verts.map(() => r), verts.map(() => cornerKind(v.cornerKind)), null), true)];
    }
  }
}

// ---- rectangle ---------------------------------------------------------------------------------------

/**
 * The rectangle's points, clockwise from the top-left corner. Radii too big for their sides shrink
 * together by one factor (as CSS border-radius does), so adjacent corners never overlap.
 */
export function rectPoints(w: number, h: number, radii: readonly number[], kinds: readonly CornerKind[]): NewPoint[] {
  const [tl, tr, br, bl] = radii as [number, number, number, number];
  let f = 1;
  for (const [sum, side] of [[tl + tr, w], [tr + br, h], [br + bl, w], [bl + tl, h]] as const) if (sum > side) f = Math.min(f, sum > 0 ? side / sum : 1);
  const verts: Vec[] = [[0, 0], [w, 0], [w, h], [0, h]];
  return cornered(verts, radii.map(r => r * f), kinds, radii.map(r => r * f));
}

// ---- corners -----------------------------------------------------------------------------------------

/**
 * A closed outline through `verts` with each corner cut: round (an arc tangent to both edges),
 * inverted (an arc about the corner itself) or chamfer (a straight cut). `cuts`, when given, is how far
 * along each edge each corner reaches (the rectangle's radii, already fitted); otherwise the cut comes
 * from the radius and the corner's angle, limited to half of each edge next to it.
 */
export function cornered(verts: readonly Vec[], radii: readonly number[], kinds: readonly CornerKind[], cuts: readonly number[] | null): NewPoint[] {
  const n = verts.length;
  const out: NewPoint[] = [];
  const corner = (x: number, y: number): NewPoint => ({ x, y, in: null, out: null, mode: 'corner' });
  for (let i = 0; i < n; i++) {
    const p = verts[i]!, prev = verts[(i + n - 1) % n]!, next = verts[(i + 1) % n]!;
    const l1 = Math.hypot(prev[0] - p[0], prev[1] - p[1]), l2 = Math.hypot(next[0] - p[0], next[1] - p[1]);
    const r = radii[i]!;
    if (r <= 0 || l1 < 1e-9 || l2 < 1e-9) {
      out.push(corner(p[0], p[1]));
      continue;
    }
    const u1: Vec = [(prev[0] - p[0]) / l1, (prev[1] - p[1]) / l1], u2: Vec = [(next[0] - p[0]) / l2, (next[1] - p[1]) / l2];
    // The angle between the two edges at the corner.
    const alpha = Math.acos(clamp(u1[0] * u2[0] + u1[1] * u2[1], -1, 1));
    if (alpha < 1e-6 || Math.PI - alpha < 1e-6) {
      out.push(corner(p[0], p[1]));
      continue;
    }
    const kind = kinds[i]!;
    // How far along each edge the corner reaches.
    let t = cuts ? cuts[i]! : kind === 'round' ? r / Math.tan(alpha / 2) : r;
    if (!cuts) t = Math.min(t, l1 / 2, l2 / 2);
    if (t <= 1e-9) {
      out.push(corner(p[0], p[1]));
      continue;
    }
    const a: Vec = [p[0] + u1[0] * t, p[1] + u1[1] * t], b: Vec = [p[0] + u2[0] * t, p[1] + u2[1] * t];
    if (kind === 'chamfer') {
      out.push(corner(a[0], a[1]), corner(b[0], b[1]));
    } else if (kind === 'round') {
      // The arc's radius for this cut, and its handles pointing at the corner.
      const rr = t * Math.tan(alpha / 2);
      const k = kappa(Math.PI - alpha) * rr;
      out.push({ ...corner(a[0], a[1]), out: [-u1[0] * k, -u1[1] * k] }, { ...corner(b[0], b[1]), in: [-u2[0] * k, -u2[1] * k] });
    } else {
      // About the corner itself, radius t, through the angle between the edges.
      const k = kappa(alpha) * t;
      const perp = (u: Vec, toward: Vec): Vec => {
        const c: Vec = [-u[1], u[0]];
        return c[0] * toward[0] + c[1] * toward[1] >= 0 ? c : [u[1], -u[0]];
      };
      const da = perp(u1, u2), db = perp(u2, u1);
      out.push({ ...corner(a[0], a[1]), out: [da[0] * k, da[1] * k] }, { ...corner(b[0], b[1]), in: [db[0] * k, db[1] * k] });
    }
  }
  return out;
}

// ---- polygon and star --------------------------------------------------------------------------------

/**
 * The corners of a regular polygon with `n` sides (or a star with `n` points, its inner corners at
 * `inner` of the way out), the first at the top, stretched so they fill [0, w] × [0, h] exactly.
 */
export function polygonVertices(w: number, h: number, n: number, inner: number | null): Vec[] {
  const count = inner === null ? n : 2 * n;
  const raw: Vec[] = [];
  for (let i = 0; i < count; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / count;
    const r = inner !== null && i % 2 ? inner : 1;
    raw.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of raw) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  const sx = x1 > x0 ? w / (x1 - x0) : 0, sy = y1 > y0 ? h / (y1 - y0) : 0;
  return raw.map(([x, y]) => [(x - x0) * sx, (y - y0) * sy]);
}

// ---- ellipse -----------------------------------------------------------------------------------------

/** The points of an elliptical arc from `a0` to `a1` radians (any sweep), cubic handles included. */
function arcPoints(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number): NewPoint[] {
  const sweep = a1 - a0;
  const steps = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9));
  const d = sweep / steps;
  const k = kappa(d);
  const out: NewPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = a0 + i * d, c = Math.cos(a), s = Math.sin(a);
    // The tangent, scaled to the handle length.
    const tx = -rx * s * k, ty = ry * c * k;
    out.push({ x: cx + rx * c, y: cy + ry * s, in: i > 0 ? [-tx, -ty] : null, out: i < steps ? [tx, ty] : null, mode: 'smooth' });
  }
  return out;
}

/**
 * An ellipse in [0, w] × [0, h]: whole, or an arc from `start` to `end` degrees (0 at the right,
 * clockwise on screen), closed through the centre (a pie) or, with `inner` > 0, round an inner arc at
 * that fraction of the size (a donut or a ring segment).
 */
function ellipsePaths(pid: (i: number) => string, w: number, h: number, start: number, end: number, inner: number): PathData[] {
  const cx = w / 2, cy = h / 2, rx = w / 2, ry = h / 2;
  let sweep = (((end - start) % 360) + 360) % 360;
  if (sweep < 1e-9 && Math.abs(end - start) > 1e-9) sweep = 360;
  if (sweep < 1e-9) return [createPath(pid(0), [{ x: cx, y: cy, in: null, out: null, mode: 'corner' }], true)];
  const a0 = (start * Math.PI) / 180, a1 = a0 + (sweep * Math.PI) / 180;
  const whole = sweep >= 360 - 1e-9;
  if (whole) {
    // The last arc point repeats the first: drop it and carry its in-handle over.
    const outer = arcPoints(cx, cy, rx, ry, a0, a1);
    const last = outer.pop()!;
    outer[0] = { ...outer[0]!, in: last.in };
    const paths = [createPath(pid(0), outer, true)];
    if (inner > 0) {
      // The hole runs the other way round, so it stays a hole under either fill rule.
      const hole = arcPoints(cx, cy, rx * inner, ry * inner, a1, a0);
      const hl = hole.pop()!;
      hole[0] = { ...hole[0]!, in: hl.in };
      paths.push(createPath(pid(1), hole, true));
    }
    return paths;
  }
  const outer = arcPoints(cx, cy, rx, ry, a0, a1);
  if (inner > 0) {
    const back = arcPoints(cx, cy, rx * inner, ry * inner, a1, a0);
    return [createPath(pid(0), [...outer, ...back.map(p => ({ ...p, mode: 'corner' as const }))].map(fixEnds(outer.length, back.length)), true)];
  }
  return [createPath(pid(0), [...outer, { x: cx, y: cy, in: null, out: null, mode: 'corner' }], true)];
}

/** Where the outer and inner arcs meet the straight sides, the points are corners. */
const fixEnds = (nOuter: number, nInner: number) => (p: NewPoint, i: number): NewPoint => (i === 0 || i === nOuter - 1 || i === nOuter || i === nOuter + nInner - 1 ? { ...p, mode: 'corner' } : p);

