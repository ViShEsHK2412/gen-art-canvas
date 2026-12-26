// The marquee (2.8): dragged left to right it selects what it encloses (solid outline), right to left
// what it touches (dashed). The direction locks once the drag is 15 px wide (Graphite consts.rs), so a
// wobble back across the start does not flip it. Candidates come from the scene index; each is judged
// at the level being edited, so a group goes in whole or not at all.
import type { DocumentV2, Id } from '@/features/document/types';
import type { Polyline } from '@/features/geometry/flatten';
import { containsPoint } from '@/features/geometry/hit';
import type { Rect } from '@/features/geometry/scene-index';
import { treeOf, type Outline } from '../hit-test';
import { atLevel } from './levels';

export type MarqueeMode = 'enclose' | 'touch';

/** Screen px the drag must span before its direction locks. */
export const DIRECTION_LOCK_PX = 15;

/** The mode for a drag `dx` screen px wide (negative: leftward); once locked it stays. */
export function marqueeMode(dx: number, locked: MarqueeMode | null): { mode: MarqueeMode; locked: MarqueeMode | null } {
  if (locked) return { mode: locked, locked };
  const mode: MarqueeMode = dx < 0 ? 'touch' : 'enclose';
  return { mode, locked: Math.abs(dx) >= DIRECTION_LOCK_PX ? mode : null };
}

const inside = (b: Rect, r: Rect) => b.x >= r.x && b.y >= r.y && b.x + b.w <= r.x + r.w && b.y + b.h <= r.y + r.h;
const meets = (b: Rect, r: Rect) => b.x <= r.x + r.w && b.x + b.w >= r.x && b.y <= r.y + r.h && b.y + b.h >= r.y;

/** Segment p–q crosses or lies inside the rectangle (Liang–Barsky clip). */
function segmentMeets(px: number, py: number, qx: number, qy: number, r: Rect): boolean {
  let t0 = 0, t1 = 1;
  const dx = qx - px, dy = qy - py;
  const edges: [number, number][] = [[-dx, px - r.x], [dx, r.x + r.w - px], [-dy, py - r.y], [dy, r.y + r.h - py]];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return false;
    } else {
      const t = q / p;
      if (p < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
      if (t0 > t1) return false;
    }
  }
  return true;
}

/** Whether an outline touches the rectangle: an edge crosses it, or (filled) the rectangle lies inside. */
export function outlineTouches(o: Outline, r: Rect): boolean {
  if (!meets(o.bbox, r)) return false;
  if (inside(o.bbox, r)) return true;
  for (const { xy, closed } of o.lines) {
    const n = xy.length / 2;
    for (let i = 0; i < n - (closed ? 0 : 1); i++) {
      const j = (i + 1) % n;
      if (segmentMeets(xy[2 * i]!, xy[2 * i + 1]!, xy[2 * j]!, xy[2 * j + 1]!, r)) return true;
    }
  }
  return o.filled && containsPoint(o.lines as Polyline[], r.x + r.w / 2, r.y + r.h / 2, o.fillRule);
}

export interface MarqueeIndex {
  search(r: Rect): string[];
}

/**
 * The objects a marquee over world rect `r` selects, at the level `entered` (null: the top level), in
 * z-order bottom to top. Locked and hidden objects are skipped; a group counts when (enclose) all its
 * drawn leaves are inside, or (touch) any of them touches.
 */
export function marqueeIds(doc: DocumentV2, index: MarqueeIndex, r: Rect, mode: MarqueeMode, entered: Id | null, outline: (id: Id) => Outline | null): Id[] {
  const tree = treeOf(doc);
  const picked = new Map<Id, boolean>();
  const leavesOf = (id: Id): Id[] => {
    const o = doc.objects[id];
    if (!o) return [];
    if (o.kind !== 'group') return tree.z.has(id) ? [id] : [];
    return o.children.flatMap(leavesOf);
  };
  for (const leaf of index.search(r)) {
    if (!tree.z.has(leaf) || tree.locked.has(leaf)) continue;
    const id = atLevel(doc, leaf, entered);
    if (id === null || picked.has(id) || tree.locked.has(id)) continue;
    const leaves = leavesOf(id);
    const ok =
      mode === 'enclose'
        ? leaves.length > 0 && leaves.every(l => { const o = outline(l); return !!o && inside(o.bbox, r); })
        : leaves.some(l => { const o = outline(l); return !!o && outlineTouches(o, r); });
    picked.set(id, ok);
  }
  const ids = [...picked].filter(([, ok]) => ok).map(([id]) => id);
  const z = (id: Id) => Math.min(...leavesOf(id).map(l => tree.z.get(l) ?? 0));
  return ids.sort((a, b) => z(a) - z(b));
}
