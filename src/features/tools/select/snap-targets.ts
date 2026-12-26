// What a select-tool drag snaps to (2.11): the boxes of the visible objects it is not moving, each
// with its corners, edge midpoints and centre (a turned shape's own turned corners, as Excalidraw does
// for a rotated element), and the artboard, which snaps but makes no gaps or distances.
import type { DocumentV2, Id, ShapeObject } from '@/features/document/types';
import type { Rect } from '@/features/geometry/scene-index';
import { frameToWorld, type Frame } from '@/features/geometry/resize';
import type { Bounds, Point, SnapBox } from '@/features/geometry/ports/excalidraw-snapping';
import type { SnapLine } from '@/features/geometry/ports/excalidraw-snapping';
import type { SnapDraw } from '@/features/canvas/overlays/snap-guides';
import type { CameraState } from '@/features/canvas/camera';
import { shapePaths } from '@/features/geometry/primitives';
import { pathsBox, shapePlacement, treeOf } from '../hit-test';
import { snapBox, type DistanceMark } from '../snap/session';

/** A shape's own frame in world units: its path box, placed and turned. */
export function shapeFrame(o: ShapeObject, frameNo: number): Frame {
  const p = shapePlacement(o, frameNo);
  const b = pathsBox(shapePaths(o, frameNo));
  const r = (p.rotation * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  const lx = (b.x + b.w / 2 - p.ax) * p.kx, ly = (b.y + b.h / 2 - p.ay) * p.ky;
  return { cx: p.ax + lx * c - ly * s + p.x, cy: p.ay + lx * s + ly * c + p.y, w: b.w * Math.abs(p.kx), h: b.h * Math.abs(p.ky), rotation: p.rotation };
}

export const boundsOf = (r: Rect): Bounds => [r.x, r.y, r.x + r.w, r.y + r.h];

/** Whether a turn leaves the frame's edges on the axes (0°, 90°, 180°, 270°). */
export const isSquare = (deg: number) => Math.abs(((deg % 90) + 90) % 90) < 1e-6 || Math.abs((((deg % 90) + 90) % 90) - 90) < 1e-6;

/** The snapping box of one object, from its outline box. */
export function snapBoxFor(doc: DocumentV2, id: Id, frameNo: number, box: Rect): SnapBox {
  const o = doc.objects[id];
  const b = boundsOf(box);
  if (o?.kind === 'shape') {
    const f = shapeFrame(o, frameNo);
    if (!isSquare(f.rotation)) {
      const hw = f.w / 2, hh = f.h / 2;
      const pts: Point[] = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh], [0, -hh], [hw, 0], [0, hh], [-hw, 0], [0, 0]].map(([x, y]) => frameToWorld(f, x!, y!));
      return { bounds: b, points: pts };
    }
  }
  return snapBox(b);
}

export interface TargetQuery {
  doc: DocumentV2;
  frame: number;
  /** The visible world rectangle. */
  view: Rect;
  search(r: Rect): string[];
  outline(id: Id): Rect | undefined;
  /** The leaves being moved or resized: never targets. */
  exclude: ReadonlySet<Id>;
}

/** The snap targets in view. */
export function snapTargets(q: TargetQuery): SnapBox[] {
  const tree = treeOf(q.doc);
  const out: SnapBox[] = [];
  for (const id of q.search(q.view)) {
    const o = q.doc.objects[id];
    if (!o || q.exclude.has(id) || !tree.z.has(id) || o.computed === false) continue;
    const box = q.outline(id);
    if (box && box.w >= 0 && box.h >= 0) out.push(snapBoxFor(q.doc, id, q.frame, box));
  }
  return out;
}

/** The guides and distances, world units, as the overlay draws them (canvas px). */
export function toSnapDraw(lines: readonly SnapLine[], distances: readonly DistanceMark[], t: CameraState): SnapDraw {
  const s = (p: Point): [number, number] => [p[0] * t.k + t.x, p[1] * t.k + t.y];
  return {
    points: lines.flatMap(l => (l.type === 'points' ? [l.points.map(s)] : [])),
    gaps: lines.flatMap(l => (l.type === 'gap' ? [{ from: s(l.points[0]), to: s(l.points[1]) }] : [])),
    distances: distances.map(d => ({ from: s(d.from), to: s(d.to), value: d.value })),
  };
}
