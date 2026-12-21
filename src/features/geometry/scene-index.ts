// The scene index (1.9): which objects' boxes meet a rectangle, for hit testing, marquee selection
// and snapping, on rbush (an R-tree). Step 2.5 extends it.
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

  /** Adds an item, or moves it if it is there. */
  update(id: string, bbox: Rect): void {
    this.remove(id);
    const e = box(id, bbox);
    this.byId.set(id, e);
    this.tree.insert(e);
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

  get size(): number {
    return this.byId.size;
  }
}
