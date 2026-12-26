// Recipes for the store: each one change, written as an Immer recipe on a draft of the store's state.
// 1.4's bridge builds v1's actions from these; later phases add their own.
import type { Draft } from 'immer';
import { freshId } from './ids';
import { getParam } from './paths';
import type { Recipe, StoreState } from './store';
import type { DocObject, DocumentV2, Ease, GroupObject, Id, Key, Param, ParamPath, ParamValue } from './types';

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
