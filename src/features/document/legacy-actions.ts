// The legacy action bridge (Phase 1, 1.4): today's panels dispatch v1 actions, and the app runs on the
// v2 store. Since 1.21 each action is a recipe written on v2 directly (actions.ts); the v1 view stays
// for the panels until they read v2 themselves. Removed in 1.21.
import { type Action, type DocumentState, type DocumentStore as V1Store, type HistoryState } from '@/lib/document';
import { recipeFor, isFoldOnly, mergeKeyOf } from './actions';
import { toLegacy } from './legacy-view';
import { fromLegacy } from './migrate';
import { createDocumentStore, type DocumentStore, type StoreState } from './store';

export { isFoldOnly, mergeKeyOf } from './actions';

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
      const recipe = recipeFor(before, action);
      if (recipe) store.apply(recipe, { mergeKey: mergeKeyOf(action), history: !isFoldOnly(action), label: action.type });
    },
    gesture(label) {
      const g = store.gesture(label, { label });
      // The start: every update begins from it.
      const base = store.getState();
      return {
        update(action) {
          // An action that changes nothing from the start (back where it began) still replaces the last frame.
          g.update((action.type === 'load' ? null : recipeFor(base, action)) ?? (() => {}));
        },
        commit: g.commit,
        cancel: g.cancel,
      };
    },
  };
}
