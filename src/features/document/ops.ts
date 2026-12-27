// Recipes for the store: each one change, written as an Immer recipe on a draft of the store's state.
// 1.4's bridge builds v1's actions from these; later phases add their own.
import { current, isDraft, type Draft } from 'immer';
import { setKey as setTrackKey, valueAt } from '@/lib/animation';
import { transformSpec } from '@/lib/transform';
import { freshId } from './ids';
import { getParam } from './paths';
import type { Recipe, StoreState } from './store';
import type { DocObject, DocumentV2, Ease, GroupObject, Guide, Id, Key, LayoutGrid, Param, ParamPath, ParamValue } from './types';

type DraftDoc = Draft<DocumentV2>;

/** The draft Param at `path`; throws when there is none (a bug in the caller, never user input). */
function paramAt(doc: DraftDoc, path: ParamPath): Draft<Param> {
  const p = getParam(doc as DocumentV2, path);
  if (!p) throw new Error(`No Param at ${path}`);
  return p as Draft<Param>;
}

/** The list an object sits in (root or its group's children) and its index there. */
function placeOf(doc: DraftDoc, id: Id): { list: Id[]; index: number; parent: Id | null } | null {
  const i = doc.root.indexOf(id);
  if (i >= 0) return { list: doc.root, index: i, parent: null };
  for (const o of Object.values(doc.objects)) {
    if (o.kind !== 'group') continue;
    const j = o.children.indexOf(id);
    if (j >= 0) return { list: o.children, index: j, parent: o.id };
  }
  return null;
}

/** The object and every object inside it (groups, all the way down). */
function withDescendants(doc: DraftDoc | DocumentV2, id: Id): Id[] {
  const out: Id[] = [];
  const walk = (x: Id) => {
    out.push(x);
    const o = doc.objects[x];
    if (o?.kind === 'group') o.children.forEach(walk);
  };
  walk(id);
  return out;
}

// ---- values and keys ------------------------------------------------------------------------------

/** Sets a Param's fixed value. */
export const setParamValue = (path: ParamPath, value: ParamValue): Recipe => s => {
  paramAt(s.doc, path).value = value as Draft<ParamValue>;
};

/** Sets the key at `frame` (adding one, sorted, if there is none) and makes keys the main controller. */
export const setKey = (path: ParamPath, frame: number, value: ParamValue, ease: Ease = 'smooth', id: string = freshId(new Set(), 'k')): Recipe => s => {
  const p = paramAt(s.doc, path);
  const keys = (p.keys ??= []);
  const at = keys.find(k => k.frame === frame);
  if (at) at.value = value as Draft<ParamValue>;
  else {
    const key = { id, frame, value, ease } as Draft<Key>;
    const i = keys.findIndex(k => k.frame > frame);
    if (i < 0) keys.push(key);
    else keys.splice(i, 0, key);
  }
  p.main = { kind: 'keys' };
};

/** Removes a key. With none left, the Param goes back to its fixed value. */
export const removeKey = (path: ParamPath, keyId: string): Recipe => s => {
  const p = paramAt(s.doc, path);
  if (!p.keys) return;
  p.keys = p.keys.filter(k => k.id !== keyId);
  if (!p.keys.length) {
    delete p.keys;
    if (p.main.kind === 'keys') p.main = { kind: 'fixed' };
  }
};

/** Moves a key to another frame, keeping the keys sorted (a key already there is replaced). */
export const moveKey = (path: ParamPath, keyId: string, frame: number): Recipe => s => {
  const p = paramAt(s.doc, path);
  const key = p.keys?.find(k => k.id === keyId);
  if (!p.keys || !key || key.frame === frame) return;
  const moved = { ...key, frame };
  p.keys = [...p.keys.filter(k => k.id !== keyId && k.frame !== frame), moved].sort((a, b) => a.frame - b.frame);
};

export const setKeyEase = (path: ParamPath, keyId: string, ease: Ease): Recipe => s => {
  const key = paramAt(s.doc, path).keys?.find(k => k.id === keyId);
  if (key) key.ease = ease;
};

/** Removes all keys; the Param keeps `value` as its fixed value. */
export const clearKeys = (path: ParamPath, value?: ParamValue): Recipe => s => {
  const p = paramAt(s.doc, path);
  delete p.keys;
  if (p.main.kind === 'keys') p.main = { kind: 'fixed' };
  if (value !== undefined) p.value = value as Draft<ParamValue>;
};

// ---- objects --------------------------------------------------------------------------------------

type PlainFields = Partial<Pick<DocObject, 'name' | 'visible' | 'computed' | 'locked' | 'blend' | 'mask' | 'seed'>>;

/** Sets an object's plain fields (not its Params: use setParamValue for those). */
export const setObject = (id: Id, patch: PlainFields): Recipe => s => {
  const o = s.doc.objects[id];
  if (o) Object.assign(o, patch);
};

/** Folds or unfolds a group in the layer list. Apply with `history: false` (decision 1-H). */
export const setCollapsed = (id: Id, collapsed: boolean): Recipe => s => {
  const o = s.doc.objects[id];
  if (o?.kind === 'group') o.ui = { ...o.ui, collapsed };
};

/** Adds an object (and selects it) into `parent` (null: the top level) at `index` (default: on top). */
export const addObject = (object: DocObject, parent: Id | null = null, index?: number): Recipe => s => {
  if (Object.hasOwn(s.doc.objects, object.id)) throw new Error(`Object ${object.id} exists`);
  const list = parent === null ? s.doc.root : (s.doc.objects[parent] as Draft<GroupObject>).children;
  s.doc.objects[object.id] = object as Draft<DocObject>;
  list.splice(index ?? list.length, 0, object.id);
  s.session.selection = [object.id];
};

/** Removes an object, and everything inside it when it is a group. */
export const removeObject = (id: Id): Recipe => s => {
  const place = placeOf(s.doc, id);
  if (!place) return;
  for (const x of withDescendants(s.doc, id)) delete s.doc.objects[x];
  place.list.splice(place.index, 1);
  if (s.session.selection.some(x => !Object.hasOwn(s.doc.objects, x))) s.session.selection = s.session.selection.filter(x => Object.hasOwn(s.doc.objects, x));
};

/**
 * Moves an object into `parent` (null: the top level) at `index`, counted in the list without the
 * object. Moving a group into itself or into one of its own groups does nothing.
 */
export const moveObject = (id: Id, parent: Id | null, index: number): Recipe => s => {
  const place = placeOf(s.doc, id);
  if (!place || (parent !== null && withDescendants(s.doc, id).includes(parent))) return;
  const target = parent === null ? s.doc.root : (s.doc.objects[parent] as Draft<GroupObject> | undefined)?.children;
  if (!target) return;
  place.list.splice(place.index, 1);
  target.splice(Math.max(0, Math.min(target.length, index)), 0, id);
};

// ---- the document ---------------------------------------------------------------------------------

export const setDocument = (patch: Partial<Pick<DocumentV2, 'name' | 'artboard' | 'duration' | 'loop'>>): Recipe => s => {
  Object.assign(s.doc, patch);
};

/** Replaces the selection (2.8): `ids` in pick order, the last the primary. */
export const select = (ids: readonly Id[]): Recipe => (s: Draft<StoreState>) => {
  s.session.selection = [...ids];
};

// ---- moving and duplicating (2.9) -----------------------------------------------------------------

/** Each object's group, per document version: the objects table is replaced on every change. */
const parents = new WeakMap<object, Map<Id, Id>>();
/** The top level as a set, per root array: a drag changes the objects table every frame, not the root. */
const roots = new WeakMap<object, Set<Id>>();

function parentMap(objects: DocumentV2['objects']): Map<Id, Id> {
  const map = new Map<Id, Id>();
  for (const o of Object.values(objects)) if (o.kind === 'group') for (const c of o.children) map.set(c, o.id);
  return map;
}

/**
 * Finds each object's group. Top-level objects answer from the root alone. Otherwise a finished
 * document's map is cached; inside a recipe the draft can still change, so the map is read from a
 * plain snapshot (`current`): reading every object through the draft would make immer draft them all.
 */
export function parentsOf(doc: DocumentV2): (id: Id) => Id | undefined {
  const draft = isDraft(doc.objects);
  let top = draft ? undefined : roots.get(doc.root);
  if (!top) {
    top = new Set(doc.root);
    if (!draft) roots.set(doc.root, top);
  }
  const atTop = top;
  let map: Map<Id, Id> | undefined;
  return id => {
    if (atTop.has(id)) return undefined;
    if (!map) {
      if (draft) map = parentMap(current(doc.objects) as DocumentV2['objects']);
      else if (!(map = parents.get(doc.objects))) parents.set(doc.objects, (map = parentMap(doc.objects)));
    }
    return map.get(id);
  };
}

/** Whether `id` or a group holding it is locked. */
export function lockedIn(doc: DocumentV2, id: Id, up: (id: Id) => Id | undefined = parentsOf(doc)): boolean {
  for (let at: Id | undefined = id; at !== undefined; at = up(at)) if (doc.objects[at]?.locked) return true;
  return false;
}

/**
 * What moving `ids` moves: each one, a group by everything drawn inside it (groups carry no placement
 * of their own yet), without repeats, and nothing locked.
 */
export function movedBy(doc: DocumentV2, ids: readonly Id[]): Id[] {
  const out = new Set<Id>();
  const up = parentsOf(doc);
  for (const id of ids) {
    if (!doc.objects[id] || lockedIn(doc, id, up)) continue;
    for (const x of withDescendants(doc, id)) {
      const o = doc.objects[x];
      if (o && o.kind !== 'group' && !o.locked) out.add(x);
    }
  }
  return [...out];
}

/**
 * Sets a number Param to `next(its value now)`: the fixed value, or on an animated Param the key at
 * `frame` (2.9, 2.10). `key` names the Param as v1's tracks do (`@x`, `@rotation`).
 */
export function setNumberAt(p: Draft<Param<number>>, id: Id, key: string, frame: number | undefined, next: (v: number) => number): void {
  const keys = p.main.kind === 'keys' ? p.keys : undefined;
  if (keys?.length && frame !== undefined) {
    const track = { layerId: id, param: key, keys: keys.map(k => ({ id: k.id, frame: k.frame, value: k.value as number, ease: k.ease })) };
    const spec = transformSpec(key);
    const now = spec ? (valueAt(track, frame, spec) as number) : p.value;
    const out = setTrackKey(track, frame, next(now));
    p.keys = out.keys.map(k => ({ id: k.id, frame: k.frame, value: k.value as number, ease: k.ease })) as Draft<Key<number>>[];
  } else p.value = next(p.value);
}

/** Adds (dx, dy) art px to each object's position; on an animated position, sets the key at `frame`. */
export const moveObjects = (ids: readonly Id[], dx: number, dy: number, frame?: number): Recipe => s => {
  if (dx || dy) moveLeaves(movedBy(s.doc as DocumentV2, ids), dx, dy, frame)(s);
};

/** The same for objects already resolved by `movedBy` (a drag resolves them once, not every frame). */
export const moveLeaves = (leaves: readonly Id[], dx: number, dy: number, frame?: number): Recipe => s => {
  if (!dx && !dy) return;
  for (const id of leaves) {
    const o = s.doc.objects[id]!;
    if (dx) setNumberAt(o.transform.x as Draft<Param<number>>, id, '@x', frame, v => v + dx);
    if (dy) setNumberAt(o.transform.y as Draft<Param<number>>, id, '@y', frame, v => v + dy);
  }
};

/** Moves each object by its own (dx, dy), all in one recipe: align, distribute and tidy (2.16). */
export const moveEach = (moves: readonly (readonly [Id, number, number])[], frame?: number): Recipe => s => {
  for (const [id, dx, dy] of moves) moveObjects([id], dx, dy, frame)(s);
};

/**
 * Fresh ids for copies of `ids` and everything inside them, picked once so a gesture that re-applies
 * the copy every frame (Alt-drag) makes the same objects each time.
 */
export function copyIds(doc: DocumentV2, ids: readonly Id[]): Map<Id, Id> {
  const taken = new Set(Object.keys(doc.objects));
  const out = new Map<Id, Id>();
  for (const id of ids) {
    if (!doc.objects[id] || out.has(id)) continue;
    for (const x of withDescendants(doc, id)) {
      const fresh = freshId(taken);
      taken.add(fresh);
      out.set(x, fresh);
    }
  }
  return out;
}

/**
 * Copies `ids` (with what they hold) each just above its original, under the ids `copyIds` picked,
 * and selects the copies. A selected object inside another selected one is copied once, with it.
 */
export const duplicateObjects = (ids: readonly Id[], fresh: ReadonlyMap<Id, Id>): Recipe => s => {
  const doc = s.doc as DocumentV2;
  const inside = (id: Id) => ids.some(o => o !== id && withDescendants(doc, o).includes(id));
  const tops = ids.filter(id => doc.objects[id] && fresh.has(id) && !inside(id));
  for (const id of tops) {
    for (const x of withDescendants(doc, id)) {
      const copy = JSON.parse(JSON.stringify(doc.objects[x])) as DocObject;
      copy.id = fresh.get(x)!;
      if (copy.kind === 'group') copy.children = copy.children.map(c => fresh.get(c)!);
      s.doc.objects[copy.id] = copy as Draft<DocObject>;
      const run = s.session.objects[x];
      if (run) s.session.objects[copy.id] = JSON.parse(JSON.stringify(run));
    }
    const place = placeOf(s.doc, id);
    place?.list.splice(place.index + 1, 0, fresh.get(id)!);
  }
  s.session.selection = tops.map(id => fresh.get(id)!);
};

// ---- guides and the layout grid (2.12) ---------------------------------------------------------------

/** Guides sit on whole art px. */
export const guideAt = (v: number) => Math.round(v);

/** Adds a guide (or puts it back where `at` says, if one with its id exists). */
export const putGuide = (g: Guide): Recipe => s => {
  const at = guideAt(g.at);
  const old = s.doc.guides.find(x => x.id === g.id);
  if (old) old.at = at;
  else s.doc.guides.push({ ...g, at });
};

export const removeGuide = (id: Id): Recipe => s => {
  s.doc.guides = s.doc.guides.filter(g => g.id !== id);
};

export const setLayoutGrid = (grid: LayoutGrid | null): Recipe => s => {
  s.doc.layoutGrid = grid && { ...grid };
};
