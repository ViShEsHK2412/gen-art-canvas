// The app's document store (1.21): the v2 store, the actions on it (actions.ts) and the panels' view
// of it (views.ts). Panels read the view through `useDoc` selectors and change the document only
// through `dispatch` and `gesture`.
import { recipeFor, isFoldOnly, labelOf, mergeKeyOf, type DocAction } from './actions';
import { createDocumentStore, type DocumentStore, type StoreState } from './store';
import { docView, type DocView } from './views';

export interface HistoryState {
  canUndo: boolean;
  canRedo: boolean;
  /** Bumped by every change to the document (an edit, an undo or a redo). */
  revision: number;
}

export interface AppStore {
  /** The v2 store underneath. */
  readonly doc: DocumentStore;
  /** The panels' view, rebuilt only when the document or session changed. */
  getState(): DocView;
  getHistory(): HistoryState;
  subscribe(fn: () => void): () => void;
  dispatch(action: DocAction): void;
  undo(): void;
  redo(): void;
  /** Replaces the document with an opened one, history cleared. */
  load(state: StoreState): void;
  /**
   * An action applied as a gesture (1.17): each `update` runs the action on the state when the
   * gesture began (D8), never on the last frame's result; `commit` makes one undo step, `cancel` goes
   * back with none. Another change, or Undo, ends it first, as `DocumentStore.gesture` does.
   */
  gesture(label: string): ActionGesture;
}

export interface ActionGesture {
  update(action: DocAction): void;
  commit(): void;
  cancel(): void;
}

export function createAppStore(initial: StoreState, clock?: { now(): number }): AppStore {
  const store = createDocumentStore(initial, clock);

  let seen: StoreState | null = null;
  let view: DocView = docView(initial.doc, initial.session);
  const getState = () => {
    const s = store.getState();
    if (s !== seen) {
      view = docView(s.doc, s.session, seen ? { view, doc: seen.doc, session: seen.session } : undefined);
      seen = s;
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
    load: state => store.load(state),
    dispatch(action) {
      const recipe = recipeFor(store.getState(), action);
      if (recipe) store.apply(recipe, { mergeKey: mergeKeyOf(action), history: !isFoldOnly(action), label: labelOf(action) });
    },
    gesture(label) {
      const g = store.gesture(label, { label });
      // The start: every update begins from it.
      const base = store.getState();
      return {
        update(action) {
          // An action that changes nothing from the start (back where it began) still replaces the last frame.
          g.update(recipeFor(base, action) ?? (() => {}));
        },
        commit: g.commit,
        cancel: g.cancel,
      };
    },
  };
}
