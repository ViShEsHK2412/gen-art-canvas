// The scene index (1.9, 2.5): which objects' boxes meet a rectangle or come near a point, for culling,
// hit testing, marquee selection and snapping, on rbush (an R-tree). Boxes are world-space and already
// include the stroke's half-width and miter allowance (the evaluator's placed bounds). An entry moves
// only when its box changes, so the tree is never rebuilt after the first bulk load.
import RBush, { type BBox } from 'rbush';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Entry extends BBox {
  id: string;
}

/** A box by its corners, as the evaluator gives it: [x0, y0, x1, y1]. */
export type Box = readonly [number, number, number, number];

export const rectOfBox = ([x0, y0, x1, y1]: Box): Rect => ({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });

const box = (id: string, r: Rect): Entry => ({ id, minX: Math.min(r.x, r.x + r.w), minY: Math.min(r.y, r.y + r.h), maxX: Math.max(r.x, r.x + r.w), maxY: Math.max(r.y, r.y + r.h) });

export class SceneIndex {
  private tree = new RBush<Entry>();
  private byId = new Map<string, Entry>();

  /** Replaces everything with these items, bulk-loaded (much faster than one by one). */
  load(items: readonly { id: string; bbox: Rect }[]): void {
    this.tree.clear();
    this.byId.clear();
    const entries = items.map(i => box(i.id, i.bbox));
    for (const e of entries) this.byId.set(e.id, e);
    this.tree.load(entries);
  }

  clear(): void {
    this.tree.clear();
    this.byId.clear();
  }

  /** Adds an item, or moves it if it is there. Returns false, touching nothing, when its box is unchanged. */
  update(id: string, bbox: Rect): boolean {
    const e = box(id, bbox);
    const old = this.byId.get(id);
    if (old && old.minX === e.minX && old.minY === e.minY && old.maxX === e.maxX && old.maxY === e.maxY) return false;
    if (old) this.tree.remove(old);
    this.byId.set(id, e);
    this.tree.insert(e);
    return true;
  }

  remove(id: string): void {
    const e = this.byId.get(id);
    if (!e) return;
    this.tree.remove(e);
    this.byId.delete(id);
  }

  /** The ids whose boxes meet the rectangle (touching counts). */
  search(r: Rect): string[] {
    return this.tree.search(box('', r)).map(e => e.id);
  }

  /** The ids whose boxes come within `margin` (world units) of the point, edges included. */
  searchPoint(p: { x: number; y: number }, margin = 0): string[] {
    return this.tree.search({ minX: p.x - margin, minY: p.y - margin, maxX: p.x + margin, maxY: p.y + margin }).map(e => e.id);
  }

  has(id: string): boolean {
    return this.byId.has(id);
  }

  /** An item's box, or undefined when it is not indexed. */
  get(id: string): Rect | undefined {
    const e = this.byId.get(id);
    return e && { x: e.minX, y: e.minY, w: e.maxX - e.minX, h: e.maxY - e.minY };
  }

  /** Removes every id the predicate rejects (objects deleted from the document). */
  retain(keep: (id: string) => boolean): void {
    for (const [id, e] of this.byId) {
      if (keep(id)) continue;
      this.tree.remove(e);
      this.byId.delete(id);
    }
  }

  get size(): number {
    return this.byId.size;
  }
}
