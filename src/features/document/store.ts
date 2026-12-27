// The v2 document store. Every change is an Immer recipe; its patches (forward and inverse) make the
// undo history and feed listeners such as the evaluator worker. Patches are only ever applied from
// our own recipes and history, never from files (a file is parsed by the schema and loaded whole).
// Not wired to the app yet: 1.4 switches the app to it.
import { applyPatches, enablePatches, produceWithPatches, setAutoFreeze, type Draft, type Patch } from 'immer';
import { emptyHistory, mergeTop, push, sizeOf, type History } from './history';
import type { Session } from './session';
import type { DocumentV2, Id } from './types';

enablePatches();
// Frozen states catch accidental mutation in development; production skips the cost.
setAutoFreeze(import.meta.env.DEV);

export interface StoreState {
  doc: DocumentV2;
  /** Selection, drafts, restarts: never in history, never saved. */
  session: Session;
}

export type Recipe = (draft: Draft<StoreState>) => void;

export interface ApplyOptions {
  /** Changes with the same key within the merge window make one undo step (a slider drag). */
  mergeKey?: string;
  mergeWindowMs?: number;
  /** false: the change is not an undo step (selection, drafts, folding a group: decision 1-H). */
  history?: boolean;
  /** Shown in the Undo History panel (2.17). */
  label?: string;
}

export interface Gesture {
  /** Re-runs the recipe from the state when the gesture began (D8): call it every frame. */
  update(recipe: Recipe): void;
  /** One undo step from the start to the last update; none when nothing changed. */
  commit(): void;
  /** Back to the start, with no undo step (Esc). */
  cancel(): void;
  /** Renames the step it will make (an Alt-drag that ends as a duplicate). */
  setLabel(label: string): void;
}

/** What listeners get: the document patches of each change (paths inside the document), or the whole document after a load. */
export type PatchEvent = { docVersion: number; patches: Patch[] } | { docVersion: number; snapshot: DocumentV2 };

export interface HistoryView {
  entries: { label: string; at: number }[];
  /** How many entries are applied. */
  index: number;
  canUndo: boolean;
  canRedo: boolean;
  /** Bumped on every change to the document (not the session) except a load: the dirty flag. */
  revision: number;
}

export interface DocumentStore {
  getState(): StoreState;
  subscribe(fn: () => void): () => void;
  apply(recipe: Recipe, options?: ApplyOptions): void;
  gesture(id: string, options?: { label?: string }): Gesture;
  undo(): void;
  redo(): void;
  /** Undoes or redoes to `index` applied entries in one change. */
  jumpTo(index: number): void;
  /** A new document: history is cleared and listeners get a snapshot. */
  load(state: StoreState): void;
  onPatches(fn: (e: PatchEvent) => void): () => void;
  getHistory(): HistoryView;
}

export const MERGE_WINDOW_MS = 600;

const inDoc = (p: Patch) => p.path[0] === 'doc';
const docRelative = (patches: Patch[]) => patches.filter(inDoc).map(p => ({ ...p, path: p.path.slice(1) }));

export function createDocumentStore(initial: StoreState, clock: { now(): number } = performance): DocumentStore {
  let state = initial;
  let history: History = emptyHistory();
  let revision = 0;
  let docVersion = 0;
  let lastMerge: { key: string; at: number } | null = null;
  let active: { id: string; base: StoreState; forward: Patch[]; inverse: Patch[]; label: string; done: () => void; cancel: () => void } | null = null;
  let view: HistoryView | null = null;
  let viewOf = { history, revision };
  const listeners = new Set<() => void>();
  const patchListeners = new Set<(e: PatchEvent) => void>();

  const emit = (patches: Patch[]) => {
    const docPatches = docRelative(patches);
    if (docPatches.length) {
      docVersion++;
      const e: PatchEvent = { docVersion, patches: docPatches };
      for (const fn of patchListeners) fn(e);
    }
    for (const fn of listeners) fn();
  };

  const exists = (s: StoreState, id: Id | null) => id !== null && Object.hasOwn(s.doc.objects, id);
  /**
   * After an undo or redo: the objects' runtime state from `to`, and the selection made since kept,
   * unless that object is gone (v1's rule).
   */
  const restore = (doc: DocumentV2, to: Session): StoreState => {
    const s = { doc, session: to };
    const kept = (ids: Id[]) => ids.filter(id => exists(s, id));
    const current = kept(state.session.selection);
    const selection = current.length ? current : kept(to.selection);
    const same = selection.length === to.selection.length && selection.every((id, i) => id === to.selection[i]);
    return { doc, session: same ? to : { ...to, selection } };
  };

  /** Records a change from `before` to `after` as an undo step, merging when asked. */
  const record = (before: StoreState, forward: Patch[], inverse: Patch[], o: ApplyOptions) => {
    const f = forward.filter(inDoc);
    const i = inverse.filter(inDoc);
    if (!f.length) return;
    revision++;
    if (o.history === false) return;
    const now = clock.now();
    const top = history.entries[history.index - 1];
    const merging = o.mergeKey !== undefined && lastMerge?.key === o.mergeKey && now - lastMerge.at < (o.mergeWindowMs ?? MERGE_WINDOW_MS) && top;
    history = merging
      ? mergeTop(history, f, i, now, state.session)
      : push(history, { forward: f, inverse: i, label: o.label ?? '', at: now, sessionBefore: before.session, sessionAfter: state.session, bytes: sizeOf(f, i) });
    lastMerge = o.mergeKey !== undefined ? { key: o.mergeKey, at: now } : null;
  };

  /**
   * One undo: the entry's inverse, with v1's selection rule. The selection at this moment is what a
   * redo falls back to (v1 kept the whole state it left for redo), so the entry remembers it.
   */
  const stepBack = (): Patch[] => {
    const i = history.index - 1;
    const e = history.entries[i]!;
    const entries = [...history.entries];
    entries[i] = { ...e, sessionAfter: state.session };
    state = restore(applyPatches(state, e.inverse).doc, e.sessionBefore);
    history = { ...history, entries, index: i };
    return e.inverse;
  };
  /** One redo; the selection at this moment is what a later undo falls back to. */
  const stepForward = (): Patch[] => {
    const i = history.index;
    const e = history.entries[i]!;
    const entries = [...history.entries];
    entries[i] = { ...e, sessionBefore: state.session };
    state = restore(applyPatches(state, e.forward).doc, e.sessionAfter);
    history = { ...history, entries, index: i + 1 };
    return e.forward;
  };
  const finishSteps = (patches: Patch[]) => {
    lastMerge = null;
    revision++;
    emit(patches);
  };

  const settle = () => {
    if (active) active.done();
  };

  const store: DocumentStore = {
    getState: () => state,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    onPatches(fn) {
      patchListeners.add(fn);
      return () => patchListeners.delete(fn);
    },

    apply(recipe, options = {}) {
      settle(); // a change in the middle of a gesture ends it first
      const before = state;
      const [next, forward, inverse] = produceWithPatches(state, recipe);
      if (next === state) return;
      state = next;
      record(before, forward, inverse, options);
      emit(forward);
    },

    gesture(id, options = {}) {
      settle();
      const g = { id, base: state, forward: [] as Patch[], inverse: [] as Patch[], label: options.label ?? '', done: () => {}, cancel: () => {} };
      const finish = (keep: boolean) => {
        if (active !== g) return;
        active = null;
        if (keep) {
          // The session the gesture ended with stays; only the document's patches are history.
          record(g.base, g.forward, g.inverse, { label: g.label });
          lastMerge = null;
          view = null;
          for (const fn of listeners) fn();
        } else {
          state = g.base;
          emit(g.inverse);
        }
      };
      g.done = () => finish(true);
      g.cancel = () => finish(false);
      active = g;
      return {
        update(recipe) {
          if (active !== g) return;
          const [next, forward, inverse] = produceWithPatches(g.base, recipe);
          // Listeners mirror the document: take back the last frame, then apply this one.
          const delta = [...g.inverse, ...forward];
          g.forward = forward;
          g.inverse = inverse;
          state = next;
          emit(delta);
        },
        commit: () => finish(true),
        cancel: () => finish(false),
        setLabel(label) {
          g.label = label;
        },
      };
    },

    undo() {
      if (active) {
        // Ctrl+Z while dragging puts things back, as Esc does.
        active.cancel();
        return;
      }
      if (history.index > 0) finishSteps(stepBack());
    },

    redo() {
      settle();
      if (history.index < history.entries.length) finishSteps(stepForward());
    },

    jumpTo(index) {
      settle();
      const to = Math.max(0, Math.min(history.entries.length, Math.round(index)));
      const patches: Patch[] = [];
      while (history.index > to) patches.push(...stepBack());
      while (history.index < to) patches.push(...stepForward());
      if (patches.length) finishSteps(patches);
    },

    load(next) {
      active = null; // a gesture in progress belongs to the old document
      state = next;
      history = emptyHistory();
      lastMerge = null;
      view = null;
      docVersion++;
      const e: PatchEvent = { docVersion, snapshot: next.doc };
      for (const fn of patchListeners) fn(e);
      for (const fn of listeners) fn();
    },

    getHistory() {
      // Kept while the history and revision stay: a gesture's updates change the document every frame
      // without touching either, and a new snapshot each time re-rendered everything that reads it.
      if (view && viewOf.history === history && viewOf.revision === revision) return view;
      viewOf = { history, revision };
      view = {
        entries: history.entries.map(e => ({ label: e.label, at: e.at })),
        index: history.index,
        canUndo: history.index > 0,
        canRedo: history.index < history.entries.length,
        revision,
      };
      return view;
    },
  };

  return store;
}
