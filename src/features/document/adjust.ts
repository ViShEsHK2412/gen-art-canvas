// Adjust last action (2.17, D7): the op just done may offer its inputs. Changing one undoes the op and
// runs it again with the new inputs, so the history keeps one entry for it. Any other change to the
// document, an undo, a redo or a new selection ends the offer.
import type { DocumentStore, Recipe } from './store';

export interface AdjustParam {
  key: string;
  label: string;
  value: number;
  step: number;
  min?: number;
  max?: number;
}

export interface Adjustable {
  /** The history label, also the panel's title. */
  label: string;
  /** At most MAX_ADJUST_ROWS; more are dropped. */
  params: AdjustParam[];
  /** The op again with these inputs, from the state before it ran. */
  rerun(values: Readonly<Record<string, number>>): Recipe;
}

export interface AdjustView {
  /** A new number for each offer (the panel folds again); the same while its fields change. */
  id: number;
  label: string;
  params: readonly AdjustParam[];
}

export interface Adjuster {
  offer(a: Adjustable): void;
  get(): AdjustView | null;
  set(key: string, value: number): void;
  dismiss(): void;
  subscribe(fn: () => void): () => void;
  dispose(): void;
}

export const MAX_ADJUST_ROWS = 5;

type Store = Pick<DocumentStore, 'getState' | 'getHistory' | 'subscribe' | 'undo' | 'apply'>;

export function createAdjuster(store: Store): Adjuster {
  interface Current {
    a: Adjustable;
    view: AdjustView;
    revision: number;
    index: number;
    selection: unknown;
  }
  let current: Current | null = null;
  let rerunning = false;
  let offers = 0;
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const fn of listeners) fn();
  };
  const stamp = () => {
    const h = store.getHistory();
    return { revision: h.revision, index: h.index, selection: store.getState().session.selection };
  };
  const end = () => {
    if (!current) return;
    current = null;
    notify();
  };
  const off = store.subscribe(() => {
    if (rerunning || !current) return;
    const s = stamp();
    if (s.revision !== current.revision || s.index !== current.index || s.selection !== current.selection) end();
  });

  return {
    offer(a) {
      const params = a.params.slice(0, MAX_ADJUST_ROWS);
      current = { a: { ...a, params }, view: { id: ++offers, label: a.label, params }, ...stamp() };
      notify();
    },
    get: () => current?.view ?? null,
    set(key, value) {
      const c = current;
      const p = c?.view.params.find(x => x.key === key);
      if (!c || !p || !Number.isFinite(value)) return;
      const v = Math.min(p.max ?? Infinity, Math.max(p.min ?? -Infinity, value));
      if (v === p.value) return;
      const params = c.view.params.map(x => (x.key === key ? { ...x, value: v } : x));
      const values = Object.fromEntries(params.map(x => [x.key, x.value]));
      rerunning = true;
      try {
        store.undo();
        store.apply(c.a.rerun(values), { label: c.a.label });
      } finally {
        rerunning = false;
      }
      current = { ...c, view: { ...c.view, params }, ...stamp() };
      notify();
    },
    dismiss: end,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    dispose() {
      off();
      listeners.clear();
      current = null;
    },
  };
}
