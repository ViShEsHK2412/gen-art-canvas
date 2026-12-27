// The live-setting handles on a selected live shape (2.14, 16 §3.5): 8 px dots for a rectangle's
// corner radius, an ellipse's start, end and inner, a polygon's sides and a star's points and inner
// depth. Where each dot sits, and what a drag to a point sets. Positions are worked out in the shape's
// own units (its box is [0, w] × [0, h], 2.13) and placed in the world through the shape's placement.
import { produce, type Draft } from 'immer';
import { setNumberAt } from '@/features/document/ops';
import type { Recipe } from '@/features/document/store';
import type { DocumentV2, Id, Param, ParamValue, ShapeObject } from '@/features/document/types';
import { contextAt } from '@/features/document/resolve';
import { primitiveValues } from '@/features/geometry/primitives';
import { apply, multiply, type Affine } from '@/features/geometry/resize';
import { shapePlacement, type ShapePlacement } from '../hit-test';

/** Dots stay this far (screen px) from a corner, so they never sit on the resize squares. */
const INSET_PX = 12;
/** Below this many screen px a side, the dots hide (S7): the shape is too small to aim at them. */
export const LIVE_MIN_PX = 12;
const CORNERS = ['tl', 'tr', 'br', 'bl'] as const;
type Corner = (typeof CORNERS)[number];

export interface LiveHandle {
  /** `radius:tl`, `start`, `end`, `inner`, `sides`. */
  id: string;
  /** World units. */
  at: [number, number];
}

type Live = ShapeObject & { source: Exclude<ShapeObject['source'], { kind: 'path' }> };
const isLive = (o: ShapeObject): o is Live => o.source.kind !== 'path';

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Local units to world: the placement's turn and scale about its anchor, then moved by (x, y), as the
 * evaluator draws it (evaluator/matrix.ts): world = A + RK(l − A) + T.
 */
export function localToWorld(p: ShapePlacement): Affine {
  const c = Math.cos(rad(p.rotation)), s = Math.sin(rad(p.rotation));
  const rs: Affine = [c * p.kx, s * p.kx, -s * p.ky, c * p.ky, 0, 0];
  return multiply([1, 0, 0, 1, p.x + p.ax, p.y + p.ay], multiply(rs, [1, 0, 0, 1, -p.ax, -p.ay]));
}

function invert(m: Affine): Affine {
  const det = m[0] * m[3] - m[1] * m[2];
  if (!det) return [0, 0, 0, 0, 0, 0];
  const a = m[3] / det, b = -m[1] / det, c = -m[2] / det, d = m[0] / det;
  return [a, b, c, d, -(a * m[4] + c * m[5]), -(b * m[4] + d * m[5])];
}

/** A Param a handle may set: fixed or keyed, with no extras. A driven one keeps its dot hidden. */
const editable = (p: Param | undefined) => !!p && (p.main.kind === 'fixed' || p.main.kind === 'keys') && p.extras.length === 0;

/** The polygon's raw unit points and the stretch that fits them to [0, w] × [0, h] (primitives.ts). */
function polygonFrame(w: number, h: number, count: number, inner: number | null) {
  const raw: [number, number][] = [];
  for (let i = 0; i < count; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / count;
    const r = inner !== null && i % 2 ? inner : 1;
    raw.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  const xs = raw.map(p => p[0]), ys = raw.map(p => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  const sx = Math.max(...xs) > x0 ? w / (Math.max(...xs) - x0) : 1, sy = Math.max(...ys) > y0 ? h / (Math.max(...ys) - y0) : 1;
  const out = (x: number, y: number): [number, number] => [(x - x0) * sx, (y - y0) * sy];
  const back = (x: number, y: number): [number, number] => [x / sx + x0, y / sy + y0];
  return { out, back };
}

const cornerAt = (c: Corner, w: number, h: number): { at: [number, number]; dir: [number, number] } =>
  c === 'tl' ? { at: [0, 0], dir: [1, 1] } : c === 'tr' ? { at: [w, 0], dir: [-1, 1] } : c === 'br' ? { at: [w, h], dir: [-1, -1] } : { at: [0, h], dir: [1, -1] };

/** Local positions of the dots, with the local units one screen px is at `zoom`. */
function localDots(o: Live, v: Record<string, ParamValue>, px: number): { id: string; at: [number, number] }[] {
  const n = (k: string, d = 0) => (typeof v[k] === 'number' ? (v[k] as number) : d);
  const w = n('w'), h = n('h');
  const P = o.source.params;
  const out: { id: string; at: [number, number] }[] = [];
  switch (o.source.kind) {
    case 'rect': {
      const linked = v.radiusLinked !== false;
      for (const c of CORNERS) {
        const key = linked ? 'radius' : `radius_${c}`;
        if (!editable(P[key])) continue;
        const r = Math.min(n(key), Math.min(w, h) / 2);
        const { at, dir } = cornerAt(c, w, h);
        const d = Math.min(Math.max(r, INSET_PX * px), Math.min(w, h) / 2);
        out.push({ id: `radius:${c}`, at: [at[0] + dir[0] * d, at[1] + dir[1] * d] });
      }
      break;
    }
    case 'ellipse': {
      const rx = w / 2, ry = h / 2, start = n('start'), end = n('end', 360);
      const rim = (a: number, t = 1): [number, number] => [rx + rx * t * Math.cos(rad(a)), ry + ry * t * Math.sin(rad(a))];
      if (editable(P.start)) out.push({ id: 'start', at: rim(start) });
      if (editable(P.end)) out.push({ id: 'end', at: rim(end) });
      if (editable(P.inner)) {
        const r = Math.max(Math.min(rx, ry), 1e-9);
        out.push({ id: 'inner', at: rim((start + end) / 2, Math.max(n('inner'), (INSET_PX * px) / r)) });
      }
      break;
    }
    case 'polygon':
    case 'star': {
      const sides = Math.round(clamp(n('sides', 5), 3, 60));
      const star = o.source.kind === 'star';
      const inner = star ? clamp(n('inner', 0.5), 0.05, 1) : null;
      const f = polygonFrame(w, h, star ? sides * 2 : sides, inner);
      // The sides dot: the first corner clockwise from the top, pulled a little toward the centre.
      if (editable(P.sides)) {
        const a = -Math.PI / 2 + (2 * Math.PI) / sides;
        out.push({ id: 'sides', at: f.out(Math.cos(a) * 0.85, Math.sin(a) * 0.85) });
      }
      if (star && editable(P.inner)) {
        const a = -Math.PI / 2 + Math.PI / sides;
        out.push({ id: 'inner', at: f.out(Math.cos(a) * inner!, Math.sin(a) * inner!) });
      }
      break;
    }
  }
  return out;
}

/** World units per screen px for a placement at `zoom`. */
const localPerPx = (p: ShapePlacement, zoom: number) => 1 / (zoom * Math.sqrt(Math.abs(p.kx * p.ky)) || 1);

/** The dots for `o` at `frame`, world units; none for a path, or a shape under 12 screen px a side. */
export function liveHandles(o: ShapeObject, frame: number, zoom: number): LiveHandle[] {
  if (!isLive(o) || o.locked) return [];
  const v = primitiveValues(o.source, contextAt(frame, o.id, o.seed));
  const p = shapePlacement(o, frame);
  const px = localPerPx(p, zoom);
  if (Math.min(v.w as number, v.h as number) / px < LIVE_MIN_PX) return [];
  const m = localToWorld(p);
  return localDots(o, v, px).map(d => ({ id: d.id, at: apply(m, d.at[0], d.at[1]) }));
}

/** The values a drag of handle `id` to the world point (wx, wy) sets. Alt on a radius dot: that corner alone. */
export function dragValues(o: ShapeObject, id: string, wx: number, wy: number, frame: number, k: { alt: boolean; shift: boolean }): Record<string, ParamValue> | null {
  if (!isLive(o)) return null;
  const v = primitiveValues(o.source, contextAt(frame, o.id, o.seed));
  const p = shapePlacement(o, frame);
  const [lx, ly] = apply(invert(localToWorld(p)), wx, wy);
  const w = v.w as number, h = v.h as number;
  switch (o.source.kind) {
    case 'rect': {
      const c = id.split(':')[1] as Corner;
      if (!CORNERS.includes(c)) return null;
      const { at, dir } = cornerAt(c, w, h);
      // Along the corner's diagonal: the mean of how far in the point is on each axis.
      const r = Math.round(clamp(((lx - at[0]) * dir[0] + (ly - at[1]) * dir[1]) / 2, 0, Math.min(w, h) / 2));
      const linked = v.radiusLinked !== false;
      if (!k.alt) return linked ? { radius: r } : { [`radius_${c}`]: r };
      if (!linked) return { [`radius_${c}`]: r };
      // Alt on linked corners: they come apart, each keeping the shared radius and kind, and this one changes.
      const out: Record<string, ParamValue> = { radiusLinked: false };
      for (const x of CORNERS) {
        out[`radius_${x}`] = x === c ? r : (v.radius as number);
        out[`kind_${x}`] = v.cornerKind as string;
      }
      return out;
    }
    case 'ellipse': {
      const rx = w / 2 || 1e-9, ry = h / 2 || 1e-9;
      const ux = (lx - rx) / rx, uy = (ly - ry) / ry;
      if (id === 'inner') return { inner: Math.round(clamp(Math.hypot(ux, uy), 0, 0.99) * 100) / 100 };
      let a = deg(Math.atan2(uy, ux));
      if (k.shift) a = Math.round(a / 15) * 15;
      else a = Math.round(a);
      const start = v.start as number, end = v.end as number;
      if (id === 'end') {
        // The sweep runs clockwise from start; a full turn stays reachable by stopping just short of it.
        let sweep = (((a - start) % 360) + 360) % 360;
        if (sweep === 0) sweep = end - start >= 180 ? 360 : 0;
        return { end: start + sweep };
      }
      if (id === 'start') {
        const s = a + 360 * Math.round((start - a) / 360);
        let e = end;
        while (e - s <= 0) e += 360;
        while (e - s > 360) e -= 360;
        return e === end ? { start: s } : { start: s, end: e };
      }
      return null;
    }
    case 'polygon':
    case 'star': {
      const star = o.source.kind === 'star';
      const sides = Math.round(clamp(v.sides as number, 3, 60));
      const f = polygonFrame(w, h, star ? sides * 2 : sides, star ? clamp(v.inner as number, 0.05, 1) : null);
      const [ux, uy] = f.back(lx, ly);
      if (id === 'sides') {
        // The angle from the top, clockwise: the corner sits one side's turn from the top.
        let t = Math.atan2(ux, -uy);
        if (t <= 0) t += 2 * Math.PI;
        return { sides: Math.round(clamp((2 * Math.PI) / t, 3, 60)) };
      }
      if (id === 'inner' && star) {
        const a = -Math.PI / 2 + Math.PI / sides;
        const along = ux * Math.cos(a) + uy * Math.sin(a);
        return { inner: Math.round(clamp(along, 0.05, 1) * 100) / 100 };
      }
      return null;
    }
  }
  return null;
}

/** Writes handle values to the shape's Params: a keyed number sets its key at `frame`. */
const writeValues = (o: Draft<ShapeObject>, id: Id, values: Record<string, ParamValue>, frame: number) => {
  if (o.source.kind === 'path') return;
  for (const [key, value] of Object.entries(values)) {
    const p = o.source.params[key];
    if (!p) continue;
    if (typeof value === 'number' && typeof p.value === 'number') setNumberAt(p as Draft<Param<number>>, id, `source/${key}`, frame, () => value);
    else p.value = value as Draft<ParamValue>;
  }
};

/**
 * Sets a live shape's values so its own frame ([0, w] × [0, h]) stays put on the canvas. The anchor
 * sits on the drawn outline's box, which an arc's ends and inner change (a quarter pie's box is a
 * quarter of the ellipse's), so the position makes up for the turn and scale about the moved anchor:
 * A' + RK(l − A') + T' = A + RK(l − A) + T, so T' = T + (RK − I)(A' − A). Unturned and unscaled, nothing moves.
 */
export function setLiveValues(o: ShapeObject, values: Record<string, ParamValue>, frame: number): Recipe {
  const before = shapePlacement(o, frame);
  const next = produce(o, d => writeValues(d, o.id, values, frame));
  const after = shapePlacement(next, frame);
  const da: [number, number] = [after.ax - before.ax, after.ay - before.ay];
  const m = localToWorld(before);
  const sx = m[0] * da[0] + m[2] * da[1] - da[0], sy = m[1] * da[0] + m[3] * da[1] - da[1];
  const shift = Math.abs(sx) > 1e-12 || Math.abs(sy) > 1e-12 ? [sx, sy] : null;
  return s => {
    const d = (s.doc as Draft<DocumentV2>).objects[o.id];
    if (d?.kind !== 'shape') return;
    writeValues(d, o.id, values, frame);
    if (!shift) return;
    setNumberAt(d.transform.x as Draft<Param<number>>, o.id, '@x', frame, () => before.x + shift[0]!);
    setNumberAt(d.transform.y as Draft<Param<number>>, o.id, '@y', frame, () => before.y + shift[1]!);
  };
}
