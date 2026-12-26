// How each kind of object takes a resize or a rotation (2.10). A resize is one world-space affine map
// (geometry/resize.ts); a rotation is an angle about a pivot. Both are worked out from the document as
// the gesture began, so a gesture can re-apply them every frame (D8).
//
// - Shapes (paths) move their points and handles through the map, ids kept (S11); stroke width never
//   scales. The anchor sits on the outline's box, so the position is corrected for the box moving.
//   A child turned against a stretch takes the exact map on its points (D-2c: paths can).
// - Sketch layers scale evenly through `transform.scale`, about the map's effect on their anchor.
// - Groups pass the change to everything drawn inside them (document/ops.ts `movedBy`).
import type { Draft } from 'immer';
import { movedBy, setNumberAt } from '@/features/document/ops';
import type { Recipe } from '@/features/document/store';
import type { DocumentV2, Id, Param, PathData, ShapeObject } from '@/features/document/types';
import { apply, rotationAbout, type Affine } from '@/features/geometry/resize';
import { clampTransform } from '@/lib/transform';
import { anchorOn, pathsBox, shapePlacement, type ShapePlacement } from '../hit-test';

export interface TransformContext {
  frame: number;
  /** A sketch layer's anchor point, world units, as placed when the gesture began. */
  sketchAnchor(id: Id): [number, number] | null;
}

type Lin = [number, number, number, number];
const rad = (deg: number) => (deg * Math.PI) / 180;
/** The shape's linear part R·K. */
const linOf = (p: ShapePlacement): Lin => {
  const c = Math.cos(rad(p.rotation)), s = Math.sin(rad(p.rotation));
  return [c * p.kx, s * p.kx, -s * p.ky, c * p.ky];
};
const linApply = (m: Lin, x: number, y: number): [number, number] => [m[0] * x + m[2] * y, m[1] * x + m[3] * y];
const linInvert = (m: Lin): Lin | null => {
  const det = m[0] * m[3] - m[1] * m[2];
  return Math.abs(det) < 1e-12 ? null : [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det];
};

/** A shape's points through the world map `map`, and where its position must go so they land there. */
export function resizeShape(o: ShapeObject, p: ShapePlacement, map: Affine, anchorX: number, anchorY: number): { paths: PathData[]; x: number; y: number } | null {
  const rk = linOf(p);
  const inv = linInvert(rk);
  if (!inv) return null;
  const mlin: Lin = [map[0], map[1], map[2], map[3]];
  // world = A + RK(local − A) + T;  local' = A + (RK)⁻¹(map(world) − A − T)
  const toLocal = (lx: number, ly: number): [number, number] => {
    const [dx, dy] = linApply(rk, lx - p.ax, ly - p.ay);
    const [wx, wy] = apply(map, p.ax + dx + p.x, p.ay + dy + p.y);
    const [ux, uy] = linApply(inv, wx - p.ax - p.x, wy - p.ay - p.y);
    return [p.ax + ux, p.ay + uy];
  };
  const offset = (v: [number, number] | null): [number, number] | null => {
    if (!v) return null;
    const w = linApply(rk, v[0], v[1]);
    const m = linApply(mlin, w[0], w[1]);
    return linApply(inv, m[0], m[1]);
  };
  const paths: PathData[] = o.source.paths.map(path => ({
    ...path,
    chunks: path.chunks.map(chunk =>
      chunk.map(pt => {
        const [x, y] = toLocal(pt.x, pt.y);
        return { ...pt, x, y, in: offset(pt.in), out: offset(pt.out) };
      }),
    ),
  }));
  // The anchor moved with the box: T' = T + (I − RK)(A − A').
  const [ax2, ay2] = anchorOn(pathsBox(paths), p.half, anchorX, anchorY);
  const dax = p.ax - ax2, day = p.ay - ay2;
  const [rx, ry] = linApply(rk, dax, day);
  return { paths, x: p.x + dax - rx, y: p.y + day - ry };
}

/** Resizes `ids` through the world map `map` (one affine for the whole selection). */
export function resizeObjects(base: DocumentV2, ids: readonly Id[], map: Affine, ctx: TransformContext): Recipe {
  const leaves = movedBy(base, ids);
  const plans = leaves.map(id => {
    const o = base.objects[id]!;
    if (o.kind === 'shape') {
      const r = resizeShape(o, shapePlacement(o, ctx.frame), map, o.transform.anchorX, o.transform.anchorY);
      return r && { id, kind: 'shape' as const, ...r };
    }
    const anchor = ctx.sketchAnchor(id);
    if (!anchor) return null;
    // Sketch layers scale evenly: by the map's area change, never flipped.
    const s = Math.sqrt(Math.abs(map[0] * map[3] - map[1] * map[2]));
    const [nx, ny] = apply(map, anchor[0], anchor[1]);
    return { id, kind: 'even' as const, s, dx: nx - anchor[0], dy: ny - anchor[1] };
  });
  return s => {
    for (const plan of plans) {
      if (!plan) continue;
      const o = s.doc.objects[plan.id];
      if (!o) continue;
      const t = o.transform;
      if (plan.kind === 'shape') {
        (o as Draft<ShapeObject>).source.paths = plan.paths as Draft<PathData>[];
        setNumberAt(t.x as Draft<Param<number>>, plan.id, '@x', ctx.frame, () => plan.x);
        setNumberAt(t.y as Draft<Param<number>>, plan.id, '@y', ctx.frame, () => plan.y);
      } else {
        setNumberAt(t.scale as Draft<Param<number>>, plan.id, '@scale', ctx.frame, v => clampTransform('@scale', v * plan.s));
        setNumberAt(t.x as Draft<Param<number>>, plan.id, '@x', ctx.frame, v => v + plan.dx);
        setNumberAt(t.y as Draft<Param<number>>, plan.id, '@y', ctx.frame, v => v + plan.dy);
      }
    }
  };
}

/** Each object's own centre, world units (Individual Origins turns each about it). */
export function ownCentre(base: DocumentV2, id: Id, ctx: TransformContext): [number, number] | null {
  const o = base.objects[id];
  if (!o) return null;
  if (o.kind === 'shape') {
    const p = shapePlacement(o, ctx.frame);
    const b = pathsBox(o.source.paths);
    const [dx, dy] = linApply(linOf(p), b.x + b.w / 2 - p.ax, b.y + b.h / 2 - p.ay);
    return [p.ax + dx + p.x, p.ay + dy + p.y];
  }
  return ctx.sketchAnchor(id);
}

/**
 * Turns `ids` by `deg` about `pivot` (world units), or with `individual` each about its own centre.
 * The turn adds to each object's rotation; its anchor point is carried round the pivot.
 */
export function rotateObjects(base: DocumentV2, ids: readonly Id[], deg: number, pivot: [number, number], individual: boolean, ctx: TransformContext): Recipe {
  const plans = movedBy(base, ids).map(id => {
    const o = base.objects[id]!;
    const anchor: [number, number] | null = o.kind === 'shape' ? (p => [p.ax + p.x, p.ay + p.y] as [number, number])(shapePlacement(o, ctx.frame)) : ctx.sketchAnchor(id);
    if (!anchor) return null;
    const about = individual ? ownCentre(base, id, ctx) ?? anchor : pivot;
    const [nx, ny] = apply(rotationAbout(deg, about[0], about[1]), anchor[0], anchor[1]);
    return { id, dx: nx - anchor[0], dy: ny - anchor[1] };
  });
  return s => {
    if (!deg) return;
    for (const plan of plans) {
      if (!plan) continue;
      const o = s.doc.objects[plan.id];
      if (!o) continue;
      setNumberAt(o.transform.rotation as Draft<Param<number>>, plan.id, '@rotation', ctx.frame, v => v + deg);
      setNumberAt(o.transform.x as Draft<Param<number>>, plan.id, '@x', ctx.frame, v => v + plan.dx);
      setNumberAt(o.transform.y as Draft<Param<number>>, plan.id, '@y', ctx.frame, v => v + plan.dy);
    }
  };
}
