// The editor's hit test (2.6): which object is under a world point. Candidates come from the scene
// index's point search, walked top to bottom in z-order, and judged by geometry/hit.ts. Shapes are hit
// on their outline as the main thread knows it (source paths under the resolved transform, flattened
// once per object, frame and zoom step); sketch layers on the quarter-resolution alpha mask the display
// keeps after each settled render. Groups, locked and hidden objects are never hit.
import { contextAt, resolveParam, resolveTransform } from '@/features/document/resolve';
import { BUILT_IN_META } from '@/features/document/meta';
import { STYLE_META } from '@/features/document/meta-registry';
import type { DocObject, DocumentV2, Id, Param, PathData, ShapeObject } from '@/features/document/types';
import { shapePaths, sourceStill } from '@/features/geometry/primitives';
import { flatten, type Polyline } from '@/features/geometry/flatten';
import { hitMargin, pickAt, type HitCandidate, type HitMask, type HitShape } from '@/features/geometry/hit';
import type { Rect } from '@/features/geometry/scene-index';

export interface HitIndex {
  searchPoint(p: { x: number; y: number }, margin?: number): string[];
}

export interface HitQuery {
  /** The point, world (artboard) units. */
  x: number;
  y: number;
  frame: number;
  /** Camera zoom: screen px per world unit. */
  zoom: number;
  /** The canvas size, CSS px: a hollow shape larger than the view is skipped. */
  viewport: { w: number; h: number };
  coarse?: boolean;
  /** A sketch layer's alpha mask, when the display has one. */
  mask?: (id: Id) => HitMask | undefined;
}

/** Per document: each drawn leaf's z (0 = bottom) and the ids that are locked or inside a locked group. */
export interface Tree {
  z: Map<Id, number>;
  locked: Set<Id>;
}
const trees = new WeakMap<DocumentV2['objects'], { root: readonly Id[]; tree: Tree }>();

/** Each drawn leaf's z-order and the locked set, built once per document change. */
export function treeOf(doc: DocumentV2): Tree {
  const hit = trees.get(doc.objects);
  if (hit && hit.root === doc.root) return hit.tree;
  const z = new Map<Id, number>();
  const locked = new Set<Id>();
  let n = 0;
  const walk = (ids: readonly Id[], lockedAbove: boolean, hiddenAbove: boolean) => {
    for (const id of ids) {
      const o = doc.objects[id];
      if (!o) continue;
      const lk = lockedAbove || o.locked;
      const hidden = hiddenAbove || !o.visible;
      if (lk) locked.add(id);
      if (o.kind === 'group') walk(o.children, lk, hidden);
      else if (!hidden) z.set(id, n++);
    }
  };
  walk(doc.root, false, false);
  const tree = { z, locked };
  trees.set(doc.objects, { root: doc.root, tree });
  return tree;
}

const plain = (p: Param<number>) => p.main.kind === 'fixed' && p.extras.length === 0;
const isStill = (o: DocObject) => [o.transform.x, o.transform.y, o.transform.scale, o.transform.rotation, o.transform.scaleX, o.transform.scaleY].every(plain) && (o.kind !== 'shape' || sourceStill(o.source));

/** Flattened local outlines per shape object (and zoom step): the transform is applied per query. */
const localCache = new WeakMap<ShapeObject, { key: string; lines: Polyline[]; box: Rect }>();
/** World hit shapes per object, frame and zoom step: hover over a still object costs a map lookup. */
const worldCache = new WeakMap<DocObject, { key: string; shape: HitShape }>();

function localOf(o: ShapeObject, step: number, frame: number): { lines: Polyline[]; box: Rect } {
  // A live shape with keyed Params has a new outline each frame.
  const key = `${step}@${sourceStill(o.source) ? '' : frame}`;
  const c = localCache.get(o);
  if (c && c.key === key) return c;
  // 0.25 screen px at this zoom step, as the canvas draws (flatten.ts).
  const lines = flatten(shapePaths(o, frame), 0.25 / 2 ** step);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const { xy } of lines)
    for (let i = 0; i < xy.length; i += 2) {
      if (xy[i]! < x0) x0 = xy[i]!;
      if (xy[i]! > x1) x1 = xy[i]!;
      if (xy[i + 1]! < y0) y0 = xy[i + 1]!;
      if (xy[i + 1]! > y1) y1 = xy[i + 1]!;
    }
  const box = x0 <= x1 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: 0, y: 0, w: 0, h: 0 };
  const out = { key, lines, box };
  localCache.set(o, out);
  return out;
}

/** Where a shape's local outline lands: p ↦ A + R·K·(p − A) + (x, y), as the evaluator places it. */
export interface ShapePlacement {
  /** The anchor, local units: on the styled box (the outline grown by half the widest stroke). */
  ax: number;
  ay: number;
  x: number;
  y: number;
  /** Degrees. */
  rotation: number;
  kx: number;
  ky: number;
  /** Half the widest stroke, local units (it grows the box the anchor sits on). */
  half: number;
}

/** The anchor point on the styled box of `box` (the outline's own box). */
export const anchorOn = (box: Rect, half: number, anchorX: number, anchorY: number): [number, number] => [box.x - half + (box.w + 2 * half) * anchorX, box.y - half + (box.h + 2 * half) * anchorY];

/** The flattened local box of some paths (fine tolerance, for placement maths). */
export function pathsBox(paths: readonly PathData[]): Rect {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const { xy } of flatten(paths, 0.05))
    for (let i = 0; i < xy.length; i += 2) {
      if (xy[i]! < x0) x0 = xy[i]!;
      if (xy[i]! > x1) x1 = xy[i]!;
      if (xy[i + 1]! < y0) y0 = xy[i + 1]!;
      if (xy[i + 1]! > y1) y1 = xy[i + 1]!;
    }
  return x0 <= x1 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: 0, y: 0, w: 0, h: 0 };
}

/** A shape's placement at `frame` (2.10's resize and rotate work from it). */
export function shapePlacement(o: ShapeObject, frame: number): ShapePlacement {
  const ctx = contextAt(frame, o.id, o.seed);
  const t = resolveTransform(o.transform, ctx);
  const sx = resolveParam(o.transform.scaleX, BUILT_IN_META['transform/scaleX']!, ctx) as number;
  const sy = resolveParam(o.transform.scaleY, BUILT_IN_META['transform/scaleY']!, ctx) as number;
  let strokeLocal = 0;
  for (const it of o.style.items) {
    if (!it.on || it.type !== 'stroke') continue;
    const w = resolveParam(it.width, STYLE_META.width!, ctx) as number;
    if (w > 0) strokeLocal = Math.max(strokeLocal, it.align === 'center' ? w : w * 2);
  }
  const half = strokeLocal / 2;
  const [ax, ay] = anchorOn(pathsBox(shapePaths(o, frame)), half, t.anchorX, t.anchorY);
  return { ax, ay, x: t.x, y: t.y, rotation: t.rotation, kx: t.scale * sx, ky: t.scale * sy, half };
}

function shapeOf(o: ShapeObject, frame: number, zoom: number): HitShape {
  const step = Math.round(Math.log2(Math.max(zoom, 1e-6)));
  const key = `${isStill(o) ? '' : frame}@${step}`;
  const c = worldCache.get(o);
  if (c && c.key === key) return c.shape;
  const ctx = contextAt(frame, o.id, o.seed);
  const t = resolveTransform(o.transform, ctx);
  const sx = resolveParam(o.transform.scaleX, BUILT_IN_META['transform/scaleX']!, ctx) as number;
  const sy = resolveParam(o.transform.scaleY, BUILT_IN_META['transform/scaleY']!, ctx) as number;
  let strokeLocal = 0;
  for (const it of o.style.items) {
    if (!it.on || it.type !== 'stroke') continue;
    const w = resolveParam(it.width, STYLE_META.width!, ctx) as number;
    // Inside or outside, the stroke reaches its whole width from the outline, as a centred one twice as wide.
    if (w > 0) strokeLocal = Math.max(strokeLocal, it.align === 'center' ? w : w * 2);
  }
  const filled = o.style.items.some(it => it.on && it.type === 'fill');
  const local = localOf(o, step, frame);
  // The anchor sits on the styled box (the outline grown by half the widest stroke), as the evaluator places it.
  const h = strokeLocal / 2;
  const ax = local.box.x - h + (local.box.w + 2 * h) * t.anchorX, ay = local.box.y - h + (local.box.h + 2 * h) * t.anchorY;
  const r = (t.rotation * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r);
  const kx = t.scale * sx, ky = t.scale * sy;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const lines = local.lines.map(({ xy, closed }) => {
    const out = new Float64Array(xy.length);
    for (let i = 0; i < xy.length; i += 2) {
      const dx = (xy[i]! - ax) * kx, dy = (xy[i + 1]! - ay) * ky;
      const px = ax + dx * cos - dy * sin + t.x, py = ay + dx * sin + dy * cos + t.y;
      out[i] = px;
      out[i + 1] = py;
      if (px < x0) x0 = px;
      if (px > x1) x1 = px;
      if (py < y0) y0 = py;
      if (py > y1) y1 = py;
    }
    return { xy: out, closed };
  });
  const shape: HitShape = {
    id: o.id,
    lines,
    filled,
    fillRule: o.style.fillRule,
    strokeWidth: strokeLocal * Math.max(Math.abs(kx), Math.abs(ky)),
    bbox: x0 <= x1 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: 0, y: 0, w: 0, h: 0 },
  };
  worldCache.set(o, { key, shape });
  return shape;
}

/** The object under the point, or null: the topmost by the 16 §2.5 rules. */
export function hitTest(doc: DocumentV2, index: HitIndex, q: HitQuery): Id | null {
  const margin = hitMargin(q.zoom, q.coarse);
  const tree = treeOf(doc);
  const ids = index.searchPoint({ x: q.x, y: q.y }, margin);
  if (!ids.length) return null;
  const candidates: HitCandidate[] = [];
  for (const id of ids.sort((a, b) => (tree.z.get(b) ?? -1) - (tree.z.get(a) ?? -1))) {
    const o = doc.objects[id];
    if (!o || !tree.z.has(id) || tree.locked.has(id) || o.computed === false) continue;
    if (o.kind === 'shape') candidates.push({ kind: 'shape', ...shapeOf(o, q.frame, q.zoom) });
    else if (o.kind === 'sketch') {
      const m = q.mask?.(id);
      if (m) candidates.push({ kind: 'mask', ...m });
    }
  }
  return pickAt(candidates, q.x, q.y, { margin, viewportArea: (q.viewport.w / q.zoom) * (q.viewport.h / q.zoom) });
}

/** An object's outline in world units, as hover, the selection and the marquee see it (2.8). */
export interface Outline {
  lines: readonly Polyline[];
  /** Filled: the inside counts for the marquee's touch test, not only the edge. */
  filled: boolean;
  fillRule: 'nonzero' | 'evenodd';
  bbox: Rect;
}

export interface OutlineQuery {
  frame: number;
  zoom: number;
  mask?: (id: Id) => HitMask | undefined;
  /** The scene index's box, when nothing better is known (a sketch before its first picture). */
  box?: (id: Id) => Rect | undefined;
}

const rectLine = (r: Rect): Polyline => ({ xy: new Float64Array([r.x, r.y, r.x + r.w, r.y, r.x + r.w, r.y + r.h, r.x, r.y + r.h]), closed: true });

/** The mask's picture rectangle in world units: its four corners through the inverse of `toMask`. */
function maskQuad(m: HitMask): Polyline {
  const [a, b, c, d, tx, ty] = m.toMask;
  const det = a * d - b * c;
  const world = (mx: number, my: number): [number, number] => {
    const x = mx - tx, y = my - ty;
    return [(d * x - c * y) / det, (-b * x + a * y) / det];
  };
  const pts = [world(0, 0), world(m.w, 0), world(m.w, m.h), world(0, m.h)];
  return { xy: new Float64Array(pts.flat()), closed: true };
}

function boundsOf(lines: readonly Polyline[]): Rect {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const { xy } of lines)
    for (let i = 0; i < xy.length; i += 2) {
      x0 = Math.min(x0, xy[i]!);
      x1 = Math.max(x1, xy[i]!);
      y0 = Math.min(y0, xy[i + 1]!);
      y1 = Math.max(y1, xy[i + 1]!);
    }
  return x0 <= x1 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: 0, y: 0, w: 0, h: 0 };
}

/**
 * A leaf's outline: a Shape's own (as hit testing sees it), a sketch layer's picture rectangle (turned
 * with it), else its index box. A group's is the box around its drawn leaves. Null when nothing is known.
 */
export function outlineOf(doc: DocumentV2, id: Id, q: OutlineQuery): Outline | null {
  const o = doc.objects[id];
  if (!o) return null;
  if (o.kind === 'shape') {
    const sh = shapeOf(o, q.frame, q.zoom);
    return { lines: sh.lines, filled: sh.filled, fillRule: sh.fillRule, bbox: sh.bbox };
  }
  if (o.kind === 'group') {
    const tree = treeOf(doc);
    const boxes: Rect[] = [];
    const walk = (ids: readonly Id[]) => {
      for (const c of ids) {
        const child = doc.objects[c];
        if (!child) continue;
        if (child.kind === 'group') walk(child.children);
        else if (tree.z.has(c)) {
          const out = outlineOf(doc, c, q);
          if (out) boxes.push(out.bbox);
        }
      }
    };
    walk(o.children);
    if (!boxes.length) return null;
    const x0 = Math.min(...boxes.map(b => b.x)), y0 = Math.min(...boxes.map(b => b.y));
    const r = { x: x0, y: y0, w: Math.max(...boxes.map(b => b.x + b.w)) - x0, h: Math.max(...boxes.map(b => b.y + b.h)) - y0 };
    return { lines: [rectLine(r)], filled: true, fillRule: 'nonzero', bbox: r };
  }
  const m = q.mask?.(id);
  if (m) {
    const quad = maskQuad(m);
    return { lines: [quad], filled: true, fillRule: 'nonzero', bbox: boundsOf([quad]) };
  }
  const box = q.box?.(id);
  return box ? { lines: [rectLine(box)], filled: true, fillRule: 'nonzero', bbox: box } : null;
}
