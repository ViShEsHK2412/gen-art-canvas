// Moving the selection by dragging (2.9): one store gesture, re-applied from its start every frame
// (D8), so Esc and a drag back to the start leave no undo step. Alt holds copies: pressing or releasing
// it mid-drag puts the copies in or takes them out on that frame (S9), the originals staying put.
import type { DocumentV2, Id } from '@/features/document/types';
import type { Recipe } from '@/features/document/store';
import { copyIds, duplicateObjects, moveObjects, movedBy } from '@/features/document/ops';

export interface GestureStore {
  gesture(id: string, options?: { label?: string }): { update(recipe: Recipe): void; commit(): void; cancel(): void };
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
}

export function startTranslate(store: GestureStore, doc: DocumentV2, ids: readonly Id[], frame: number): Translate {
  const n = ids.length;
  const g = store.gesture('select.translate', { label: n === 1 ? 'Move' : `Move ${n} objects` });
  let copies: Map<Id, Id> | null = null;
  let moving: readonly Id[] = movedBy(doc, ids);
  return {
    update(dx, dy, copy) {
      if (!copy) {
        moving = movedBy(doc, ids);
        g.update(moveObjects(ids, dx, dy, frame));
        return;
      }
      copies ??= copyIds(doc, ids);
      const map = copies;
      const tops = ids.filter(id => map.has(id) && doc.objects[id]);
      g.update(s => {
        duplicateObjects(tops, map)(s);
        moveObjects(s.session.selection, dx, dy, frame)(s);
      });
      moving = movedBy(doc, ids).map(id => map.get(id)!).filter(Boolean);
    },
    get moving() {
      return moving;
    },
    commit: () => g.commit(),
    cancel: () => g.cancel(),
  };
}
