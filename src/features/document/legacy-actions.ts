// The legacy action bridge (Phase 1, 1.4): today's panels dispatch v1 actions, and the app runs on the
// v2 store. Each action is run by v1's own `reduce` on the legacy view; the result is written back into
// the v2 document and session as one recipe that changes only what differs, so behaviour is v1's
// exactly while the history gets small, exact patches. Removed in 1.21 with `reduce`.
import { reduce, type Action, type DocumentState, type DocumentStore as V1Store, type HistoryState } from '@/lib/document';
import type { Draft } from 'immer';
import { toLegacy } from './legacy-view';
import { fromLegacy } from './migrate';
import { createDocumentStore, type DocumentStore, type StoreState } from './store';

/** v1's merge keys: a slider drag, a key drag or typing a name makes one undo step. */
export function mergeKeyOf(a: Action): string | undefined {
  switch (a.type) {
    case 'param':
      return `param:${a.id}:${a.key}`;
    case 'graph':
      return a.merge ? `graph:${a.id}:${a.merge}` : undefined;
    case 'set':
      return `set:${a.id}:${Object.keys(a.patch).sort().join(',')}`;
    case 'transform':
      return `transform:${a.id}:${Object.keys(a.patch).sort().join(',')}`;
    case 'setGroup':
      return `setGroup:${a.group}:${Object.keys(a.patch).sort().join(',')}`;
    case 'moveKey':
      return `moveKey:${a.keyId}`;
    case 'duration':
      return 'duration';
    default:
      return undefined;
  }
}

/** Folding a group is not an undo step (decision 1-H); in v1 it was. */
export const isFoldOnly = (a: Action) => a.type === 'setGroup' && Object.keys(a.patch).length > 0 && Object.keys(a.patch).every(k => k === 'collapsed');

const isPlain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Writes `target` into `draft` changing only what differs: objects key by key, arrays of the same
 * length index by index, anything else replaced. Immer then records only those changes, and
 * everything untouched keeps its identity.
 */
export function reconcile(draft: Draft<Record<string, unknown>> | unknown[], target: Record<string, unknown> | unknown[]): void {
  if (Array.isArray(target)) {
    const d = draft as unknown[];
    for (let i = 0; i < target.length; i++) write(d as unknown as Record<number, unknown>, i, d[i], target[i]);
    return;
  }
  const d = draft as Record<string, unknown>;
  for (const k of Object.keys(d)) if (!Object.hasOwn(target, k)) delete d[k];
  for (const [k, v] of Object.entries(target)) write(d, k, Object.hasOwn(d, k) ? d[k] : undefined, v);
}

function write(parent: Record<string | number, unknown>, key: string | number, now: unknown, next: unknown) {
  if (now === next) return;
  if (isPlain(now) && isPlain(next)) reconcile(now, next);
  else if (Array.isArray(now) && Array.isArray(next) && now.length === next.length) reconcile(now, next);
  else parent[key] = next;
}

/** The v1 store interface on top of the v2 store: what app.tsx and the panels use until 1.21. */
export interface LegacyStore extends V1Store {
  /** The v2 store underneath. */
  readonly doc: DocumentStore;
}

export function createLegacyStore(initial: DocumentState, name = '', clock?: { now(): number }): LegacyStore {
  const start = fromLegacy(initial, name);
  const store = createDocumentStore({ doc: start.doc, session: start.session }, clock);

  // The legacy view, rebuilt only when the document or session changed (memoised per object inside).
  let seen: StoreState | null = null;
  let view: DocumentState = toLegacy(start.doc, start.session);
  const getState = () => {
    const s = store.getState();
    if (s !== seen) {
      seen = s;
      view = toLegacy(s.doc, s.session);
    }
    return view;
  };
  let seenHistory: ReturnType<DocumentStore['getHistory']> | null = null;
  let history: HistoryState = { canUndo: false, canRedo: false, revision: 0 };
  const getHistory = () => {
    const h = store.getHistory();
    if (h !== seenHistory) {
      seenHistory = h;
      history = { canUndo: h.canUndo, canRedo: h.canRedo, revision: h.revision };
    }
    return history;
  };

  return {
    doc: store,
    getState,
    getHistory,
    subscribe: store.subscribe,
    undo: store.undo,
    redo: store.redo,
    dispatch(action) {
      const before = store.getState();
      if (action.type === 'load') {
        const m = fromLegacy(action.state, before.doc.name);
        store.load({ doc: m.doc, session: m.session });
        return;
      }
      const legacy = getState();
      const next = reduce(legacy, action);
      if (next === legacy) return;
      const target = fromLegacy(next, before.doc.name);
      store.apply(
        s => {
          reconcile(s.doc as unknown as Draft<Record<string, unknown>>, target.doc as unknown as Record<string, unknown>);
          reconcile(s.session as unknown as Draft<Record<string, unknown>>, target.session as unknown as Record<string, unknown>);
        },
        { mergeKey: mergeKeyOf(action), history: !isFoldOnly(action), label: action.type },
      );
    },
  };
}
