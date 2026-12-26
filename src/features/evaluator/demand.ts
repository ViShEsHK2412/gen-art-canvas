// Demand (1.12): which objects to compute for a frame, and how far. Drawn objects in view run every
// stage; what they read, hidden objects that are read, and animated objects out of view run their
// geometry only (no style, raster or effects), so references and caches stay current at little cost.
import { referenceMap, withReferenced } from '@/features/document/order';
import { isParam } from '@/features/document/paths';
import { contextAt, resolveParam } from '@/features/document/resolve';
import { BUILT_IN_META } from '@/features/document/meta';
import type { DocObject, DocumentV2, Id, Param } from '@/features/document/types';

/** A box by its corners: [x0, y0, x1, y1]. */
export type Box = [number, number, number, number];

/** 'full': every stage. 'geometry': the geometry stage only. */
export type Need = 'full' | 'geometry';

export interface DemandInput {
  frame: number;
  /** The visible part of the artboard, in its units. */
  view: Box;
  /** Objects with a preview open: always full. */
  previews?: readonly Id[];
  /** An export: every drawn object, full, wherever the view is. */
  export?: boolean;
  /** Each object's last placed bounds; an object never computed counts as in view. */
  bounds: (id: Id) => Box | undefined;
  /** The ids whose bounds meet a box, from the scene index (2.5); without it, each object's bounds are tested in turn. */
  inView?: (view: Box) => ReadonlySet<Id>;
  /** True when any of the object's stages changes with time. */
  timeful: (object: DocObject) => boolean;
}

/** Objects without geometry of their own: their children are what is drawn. */
const isContainer = (o: DocObject) => o.kind === 'group';

/** A Param changes with time: its main is not the fixed value, or an extra is on. */
export const isTimeful = (p: Param) => p.main.kind !== 'fixed' || p.extras.some(e => e.on);

/** True when any Param inside `value` changes with time. */
export function anyTimeful(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  if (isParam(value)) return isTimeful(value);
  for (const v of Array.isArray(value) ? value : Object.values(value)) if (anyTimeful(v)) return true;
  return false;
}

/** The view grown by 25% of its size on every side. */
export const expand = ([x0, y0, x1, y1]: Box, k = 0.25): Box => {
  const dx = (x1 - x0) * k, dy = (y1 - y0) * k;
  return [x0 - dx, y0 - dy, x1 + dx, y1 + dy];
};
const meets = (a: Box, b: Box) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];

/** Objects drawn at `frame`: the eye on for them and every group above, opacity above 0, computed. */
export function drawnObjects(doc: DocumentV2, frame: number): Id[] {
  const out: Id[] = [];
  const walk = (ids: readonly Id[]) => {
    for (const id of ids) {
      const o = doc.objects[id];
      if (!o || !o.visible || o.computed === false) continue;
      if ((resolveParam(o.opacity, BUILT_IN_META.opacity!, contextAt(frame, id, o.seed)) as number) <= 0) continue;
      if (o.kind === 'group') walk(o.children);
      else out.push(id);
    }
  };
  walk(doc.root);
  return out;
}

export function demand(doc: DocumentV2, d: DemandInput): Map<Id, Need> {
  const need = new Map<Id, Need>();
  const view = expand(d.view);
  const visible = d.export ? undefined : d.inView?.(view);
  for (const id of drawnObjects(doc, d.frame)) {
    const o = doc.objects[id]!;
    const b = d.bounds(id);
    if (d.export || !b || (visible ? visible.has(id) : meets(b, view))) need.set(id, 'full');
    else if (d.timeful(o)) need.set(id, 'geometry');
  }
  for (const id of d.previews ?? []) {
    const o = doc.objects[id];
    if (o && !isContainer(o) && o.computed !== false) need.set(id, 'full');
  }
  // What the demanded objects read, however far: geometry, unless already needed in full.
  const map = referenceMap(doc);
  for (const id of withReferenced(doc, need.keys(), map)) {
    const o = doc.objects[id]!;
    if (!need.has(id) && !isContainer(o) && o.computed !== false) need.set(id, 'geometry');
  }
  return need;
}
