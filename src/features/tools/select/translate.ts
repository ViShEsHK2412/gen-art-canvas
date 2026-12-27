// Moving the selection by dragging (2.9): one store gesture, re-applied from its start every frame
// (D8), so Esc and a drag back to the start leave no undo step. Alt holds copies: pressing or releasing
// it mid-drag puts the copies in or takes them out on that frame (S9), the originals staying put.
import type { Adjustable } from '@/features/document/adjust';
import type { DocumentV2, Id } from '@/features/document/types';
import type { Recipe } from '@/features/document/store';
import { copyIds, duplicateObjects, moveLeaves, moveObjects, movedBy } from '@/features/document/ops';

export interface GestureStore {
  gesture(id: string, options?: { label?: string }): { update(recipe: Recipe): void; commit(): void; cancel(): void; setLabel?(label: string): void };
}

/** Shift: the drag keeps to horizontal, vertical or 45°, whichever is nearest. */
export function lockAxis(dx: number, dy: number): [number, number] {
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if (ax > ay * 2.414) return [dx, 0]; // tan 67.5°: nearer horizontal than 45°
  if (ay > ax * 2.414) return [0, dy];
  const d = (ax + ay) / 2;
  return [Math.sign(dx) * d, Math.sign(dy) * d];
}

export interface Translate {
  /** Moves by (dx, dy) art px from where the drag began; `copy` (Alt) moves copies instead. */
  update(dx: number, dy: number, copy: boolean): void;
  /** What is moving now: the objects to lift into the live layer. */
  readonly moving: readonly Id[];
  commit(): void;
  cancel(): void;
  /** After a commit that left copies: the copies' offset, for Adjust last action (2.17). */
  adjustable(): Adjustable | null;
}

export function startTranslate(store: GestureStore, doc: DocumentV2, ids: readonly Id[], frame: number): Translate {
  const n = ids.length;
  const g = store.gesture('select.translate', { label: n === 1 ? 'Move' : `Move ${n} objects` });
  let copies: Map<Id, Id> | null = null;
  const leaves = movedBy(doc, ids);
  let moving: readonly Id[] = leaves;
  let last = { dx: 0, dy: 0, copy: false };
  const duplicate = (map: ReadonlyMap<Id, Id>, dx: number, dy: number): Recipe => s => {
    duplicateObjects(ids.filter(id => map.has(id) && doc.objects[id]), map)(s);
    moveObjects(s.session.selection, dx, dy, frame)(s);
  };
  const label = n === 1 ? 'Duplicate' : `Duplicate ${n} objects`;
  return {
    update(dx, dy, copy) {
      last = { dx, dy, copy };
      if (!copy) {
        // The start document's structure holds for the whole drag: what moves is resolved once.
        moving = leaves;
        g.update(moveLeaves(leaves, dx, dy, frame));
        return;
      }
      copies ??= copyIds(doc, ids);
      const map = copies;
      g.update(duplicate(map, dx, dy));
      moving = leaves.map(id => map.get(id)!).filter(Boolean);
    },
    get moving() {
      return moving;
    },
    commit() {
      if (copies && last.copy) g.setLabel?.(label);
      g.commit();
    },
    cancel: () => g.cancel(),
    adjustable() {
      const map = copies;
      if (!map || !last.copy) return null;
      return {
        label,
        params: [
          { key: 'x', label: 'Offset X', value: last.dx, step: 1 },
          { key: 'y', label: 'Offset Y', value: last.dy, step: 1 },
        ],
        rerun: v => duplicate(map, v.x ?? last.dx, v.y ?? last.dy),
      };
    },
  };
}
