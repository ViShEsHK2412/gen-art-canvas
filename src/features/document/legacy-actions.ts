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
 * length index by index, anything else replaced. `base` is the draft's original (plain) value: equal
 * parts are found there, so the draft is entered only along the paths that change. Reading a draft
 * wraps what it reads in proxies, and walking the whole document through them cost milliseconds a
 * change on the M document. Immer then records only those changes, and the rest keeps its identity.
 */
export function reconcile(draft: Draft<Record<string, unknown>> | unknown[], base: Record<string, unknown> | unknown[], target: Record<string, unknown> | unknown[]): void {
  if (Array.isArray(target)) {
    const d = draft as unknown as Record<number, unknown>;
    const b = base as unknown[];
    for (let i = 0; i < target.length; i++) write(d, i, b[i], target[i]);
    return;
  }
  const d = draft as Record<string, unknown>;
  const b = base as Record<string, unknown>;
  for (const k of Object.keys(b)) if (!Object.hasOwn(target, k)) delete d[k];
  for (const [k, v] of Object.entries(target)) write(d, k, Object.hasOwn(b, k) ? b[k] : undefined, v);
}

function write(parent: Record<string | number, unknown>, key: string | number, was: unknown, next: unknown) {
  if (deepEqual(was, next)) return;
  if (isPlain(was) && isPlain(next)) reconcile(parent[key] as Draft<Record<string, unknown>>, was, next);
  else if (Array.isArray(was) && Array.isArray(next) && was.length === next.length) reconcile(parent[key] as unknown[], was, next);
  else parent[key] = next;
}

/** Structural equality of plain JSON-like data (the document has nothing else). */
function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => deepEqual(x, b[i]));
  if (Array.isArray(b)) return false;
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every(k => Object.hasOwn(b, k) && deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/** The v1 store interface on top of the v2 store: what app.tsx and the panels use until 1.21. */
export interface LegacyStore extends V1Store {
  /** The v2 store underneath. */
  readonly doc: DocumentStore;
  /** Replaces the document with an opened v2 one (a v2 file, or a v1 file migrated), history cleared. */
  loadDocument(state: StoreState): void;
  /**
   * A v1 action applied as a gesture (1.17): each `update` runs the action on the state when the
   * gesture began (D8), never on the last frame's result; `commit` makes one undo step, `cancel` goes
   * back with none. Another change, or Undo, ends it first, as `DocumentStore.gesture` does.
   */
  gesture(label: string): LegacyGesture;
}

export interface LegacyGesture {
  update(action: Action): void;
  commit(): void;
  cancel(): void;
}

/** A v1 document (converted) or a v2 document and session (as opened). */
export function createLegacyStore(initial: DocumentState | StoreState, name = '', clock?: { now(): number }): LegacyStore {
  const start = 'doc' in initial && 'session' in initial ? initial : fromLegacy(initial, name);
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

  /** One recipe writing v1's result for `action` on `legacy` (the view of `before`) into the v2 state. */
  const writeBack = (before: StoreState, legacy: DocumentState, action: Action) => {
    const next = reduce(legacy, action);
    if (next === legacy) return null;
    const target = fromLegacy(next, before.doc.name);
    return (s: Draft<StoreState>) => {
      reconcile(s.doc as unknown as Draft<Record<string, unknown>>, before.doc as unknown as Record<string, unknown>, target.doc as unknown as Record<string, unknown>);
      reconcile(s.session as unknown as Draft<Record<string, unknown>>, before.session as unknown as Record<string, unknown>, target.session as unknown as Record<string, unknown>);
    };
  };

  return {
    doc: store,
    getState,
    getHistory,
    subscribe: store.subscribe,
    undo: store.undo,
    redo: store.redo,
    loadDocument: state => store.load(state),
    dispatch(action) {
      const before = store.getState();
      if (action.type === 'load') {
        const m = fromLegacy(action.state, before.doc.name);
        store.load({ doc: m.doc, session: m.session });
        return;
      }
      const recipe = writeBack(before, getState(), action);
      if (recipe) store.apply(recipe, { mergeKey: mergeKeyOf(action), history: !isFoldOnly(action), label: action.type });
    },
    gesture(label) {
      const g = store.gesture(label, { label });
      // The start, and its legacy view: every update begins from these.
      const base = store.getState();
      const legacy = getState();
      return {
        update(action) {
          // An action that changes nothing from the start (back where it began) still replaces the last frame.
          g.update(writeBack(base, legacy, action) ?? (() => {}));
        },
        commit: g.commit,
        cancel: g.cancel,
      };
    },
  };
}
