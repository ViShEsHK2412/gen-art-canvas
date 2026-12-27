// The panels' actions on Document v2 (1.21): each one a recipe on the store's draft, writing only what
// it changes. They keep v1's behaviour exactly (the property test in actions.test.ts runs them against
// v1's own reducer), on v1's view of the document: the layers are the sketches and generators in
// drawing order, each in its top-level group or none. Shapes, which v1 never had, keep their places.
import type { Draft } from 'immer';
import { setKey, valueAt, type Ease, type Track } from '@/lib/animation';
import { normalizeLibraries } from '@/lib/libraries';
import { analyzeSketch, clampNumber, mergeValues, type ParamSpec, type ParamValue, type ParamValues } from '@/lib/params';
import type { Preset } from '@/lib/presets';
import { clampTransform, IDENTITY, isTransformKey, TRANSFORM_KEYS, transformSpec, type LayerTransform, type MaskMode, type TransformKey } from '@/lib/transform';
import { layerFromPreset, type Layer } from '@/lib/document';
import { EMPTY_GRAPH, exposedTarget, exposureOf, isNodeLayer, nodeLayerCode, NODES, noiseOf } from '@/nodes/node-layer';
import type { GraphDef } from '@/nodes/nodes';
import { fixed, fromLegacy } from './migrate';

const sameIds = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id, i) => id === b[i]);
import { MAX_NAME } from './schema';
import { primaryOf, type ObjectSession } from './session';
import type { StoreState } from './store';
import type { BlendMode, DocumentV2, GeneratorObject, GroupObject, Id, Key, Param, ParamValue as DocValue, SketchObject } from './types';

export const MAX_DURATION = 60 * 60 * 10; // 10 min

/** A sketch or a generator: what v1 called a layer. */
type CodeObject = SketchObject | GeneratorObject;

/** v1's layer fields that `set` changes. */
export interface LayerFields {
  visible: boolean;
  locked: boolean;
  opacity: number;
  blend: BlendMode;
  seed: number;
  p5: SketchObject['p5'];
  libraries: string[];
  mask: MaskMode;
}

/** v1's group fields that `setGroup` changes. */
export interface GroupFields {
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  collapsed: boolean;
}

export type DocAction =
  /** `seed`: the layer's seed (default: a random one). */
  | { type: 'add'; preset: Preset; seed?: number }
  | { type: 'remove'; id: string }
  | { type: 'select'; id: string | null }
  /** The whole selection (2.8), in pick order: the canvas's clicks, Shift-clicks and marquee. */
  | { type: 'selectMany'; ids: string[] }
  | { type: 'rename'; id: string; name: string }
  /** Move to an index, bottom to top. `group` also moves it into that group (null: out of any). */
  | { type: 'move'; id: string; to: number; group?: string | null }
  | { type: 'set'; id: string; patch: Partial<LayerFields> }
  /** Move, scale or rotate. On an animated value it sets the key at `frame` instead. */
  | { type: 'transform'; id: string; patch: Partial<LayerTransform>; frame?: number }
  /** Back to fitted and centred: no offset, scale 1, no rotation, no transform keys. The anchor stays. */
  | { type: 'resetTransform'; id: string }
  /** Puts layers in a new group, placed where the topmost of them was. */
  | { type: 'group'; ids: string[]; name?: string }
  /** Takes a group's layers out and removes the group. */
  | { type: 'ungroup'; group: string }
  | { type: 'setGroup'; group: string; patch: Partial<GroupFields> }
  /** Moves a layer into a group (on top of it) or out of any (null), keeping it where it is. */
  | { type: 'moveToGroup'; id: string; group: string | null }
  | { type: 'artboard'; size: DocumentV2['artboard'] }
  /** A parameter change. On an animated parameter it sets the key at `frame` instead of the value. */
  | { type: 'param'; id: string; key: string; value: ParamValue; frame?: number }
  | { type: 'toggleKey'; id: string; key: string; frame: number }
  | { type: 'moveKey'; id: string; key: string; keyId: string; frame: number }
  | { type: 'removeKey'; id: string; key: string; keyId: string }
  | { type: 'keyEase'; id: string; key: string; keyId: string; ease: Ease }
  | { type: 'clearTrack'; id: string; key: string }
  | { type: 'duration'; frames: number }
  | { type: 'loop'; loop: boolean }
  | { type: 'resetParams'; id: string }
  | { type: 'draft'; id: string; draft: string }
  | { type: 'run'; id: string }
  | { type: 'restart'; id: string }
  /** New seeds for several layers at once: one undo step (Present's R). */
  | { type: 'seeds'; seeds: Record<string, number> }
  /** A snapshot's seeds and values back on the layers that still exist: one undo step. */
  | { type: 'restoreSettings'; layers: { id: string; seed: number; values: ParamValues }[] }
  /**
   * A node layer's new graph. `merge` names a continuous gesture (dragging one node, scrubbing one
   * input) so it makes one undo step. Libraries its nodes need are switched on.
   */
  | { type: 'graph'; id: string; graph: GraphDef; merge?: string };

const LABELS: Record<DocAction['type'], string> = {
  add: 'Add layer',
  remove: 'Delete layer',
  select: 'Select',
  selectMany: 'Select',
  rename: 'Rename',
  move: 'Reorder',
  set: 'Change layer',
  transform: 'Transform',
  resetTransform: 'Reset transform',
  group: 'Group',
  ungroup: 'Ungroup',
  setGroup: 'Change group',
  moveToGroup: 'Move to group',
  artboard: 'Resize artboard',
  param: 'Change setting',
  toggleKey: 'Toggle keyframe',
  moveKey: 'Move keyframe',
  removeKey: 'Delete keyframe',
  keyEase: 'Change easing',
  clearTrack: 'Clear animation',
  duration: 'Change duration',
  loop: 'Change looping',
  resetParams: 'Reset settings',
  draft: 'Edit code',
  run: 'Run code',
  restart: 'Restart layer',
  seeds: 'New seed',
  restoreSettings: 'Restore snapshot',
  graph: 'Edit nodes',
};

/** The Undo History's name for an action (2.17): verb first. */
export function labelOf(a: DocAction): string {
  if (a.type === 'param') return `Change ${a.key}`;
  if (a.type === 'set' && 'visible' in a.patch) return a.patch.visible ? 'Show layer' : 'Hide layer';
  if (a.type === 'set' && 'locked' in a.patch) return a.patch.locked ? 'Lock layer' : 'Unlock layer';
  return LABELS[a.type];
}

/** v1's merge keys: a slider drag, a key drag or typing a name makes one undo step. */
export function mergeKeyOf(a: DocAction): string | undefined {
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

/** Folding a group is not an undo step (decision 1-H). */
export const isFoldOnly = (a: DocAction) => a.type === 'setGroup' && Object.keys(a.patch).length > 0 && Object.keys(a.patch).every(k => k === 'collapsed');

const cleanName = (name: string) => name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
const isCode = (o: { kind: string } | undefined): o is CodeObject => o?.kind === 'sketch' || o?.kind === 'generator';

// ---- v1's view of the order ----------------------------------------------------------------------

/** A layer in v1's list: bottom to top, with its top-level group. */
interface Entry {
  id: Id;
  group: Id | null;
}

/** The layers in drawing order, each with its top-level group (a group in a group counts as the outer one). */
export function layerOrder(doc: Pick<DocumentV2, 'root' | 'objects'>): Entry[] {
  const out: Entry[] = [];
  const visit = (ids: readonly Id[], group: Id | null) => {
    for (const id of ids) {
      const o = doc.objects[id];
      if (o?.kind === 'group') visit(o.children, group ?? id);
      else if (isCode(o)) out.push({ id, group });
    }
  };
  visit(doc.root, null);
  return out;
}

/** v1's groups: the top-level groups, in order. */
const topGroups = (doc: Pick<DocumentV2, 'root' | 'objects'>): GroupObject[] => doc.root.map(id => doc.objects[id]).filter((o): o is GroupObject => o?.kind === 'group');

/** v1's tidyLayers: each group's layers next to each other, where its topmost layer is. */
function tidy(list: Entry[]): Entry[] {
  const out: Entry[] = [];
  const done = new Set<string>();
  for (let i = list.length - 1; i >= 0; i--) {
    const l = list[i]!;
    if (!l.group) {
      out.push(l);
      continue;
    }
    if (done.has(l.group)) continue;
    done.add(l.group);
    for (let j = i; j >= 0; j--) if (list[j]!.group === l.group) out.push(list[j]!);
  }
  return out.reverse();
}

const sameArray = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * Writes a new v1 order into the tree: the top level and each group's children, changing only the
 * arrays that differ. Groups in `keep` stay (those with no layers at the top, as v1 kept them); the
 * others with no layers go. Shapes keep their places among the top level.
 */
function writeOrder(s: Draft<StoreState>, list: Entry[], keep: ReadonlySet<Id>) {
  const doc = s.doc;
  const children = new Map<Id, Id[]>();
  const top: Id[] = [];
  for (const e of list) {
    if (!e.group) {
      top.push(e.id);
      continue;
    }
    if (!children.has(e.group)) {
      children.set(e.group, []);
      top.push(e.group);
    }
    children.get(e.group)!.push(e.id);
  }
  for (const g of topGroups(doc)) if (!children.has(g.id) && keep.has(g.id)) top.push(g.id);
  // Groups that went: removed with any shapes they held (Phase 1 has no way to put shapes in one).
  for (const g of topGroups(doc)) if (!children.has(g.id) && !keep.has(g.id)) delete doc.objects[g.id];
  // Shapes (and anything else v1 has no layer for) stay at their index in the top level.
  const others = doc.root.map((id, i) => [i, id] as const).filter(([, id]) => doc.objects[id] && doc.objects[id]!.kind !== 'group' && !isCode(doc.objects[id]));
  const root = [...top];
  for (const [i, id] of others) root.splice(Math.min(i, root.length), 0, id);
  if (!sameArray(doc.root, root)) doc.root = root;
  for (const [id, ids] of children) {
    const g = doc.objects[id] as Draft<GroupObject>;
    // Nested groups keep their own children; their layers already count as the outer group's.
    const nested = g.children.filter(c => doc.objects[c]?.kind === 'group');
    const next = [...ids.filter(c => !nested.some(n => (doc.objects[n] as GroupObject).children.includes(c))), ...nested];
    if (!sameArray(g.children, next)) g.children = next;
  }
}

// ---- params and keys -----------------------------------------------------------------------------

/** Equal values (a palette is an object; -0 is 0, as saved) write nothing, so an unchanged value makes no undo step. */
const sameValue = (a: unknown, b: unknown) => a === b || (typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b));
function setValue(p: Draft<Param>, v: ParamValue | DocValue) {
  if (!sameValue(p.value, v)) p.value = v as Draft<DocValue>;
}

const transformParam = (o: Draft<CodeObject>, key: TransformKey) => o.transform[TRANSFORM_KEYS[key]] as Draft<Param<number>>;
const keyed = (p: { main: { kind: string }; keys?: readonly unknown[] } | undefined) => !!p && p.main.kind === 'keys' && !!p.keys?.length;

/** A param's keys as v1's track. */
const trackOf = (id: Id, param: string, p: Param | undefined): Track => ({ layerId: id, param, keys: keyed(p) ? p!.keys!.map(k => ({ id: k.id, frame: k.frame, value: k.value as Track['keys'][number]['value'], ease: k.ease })) : [] });

/** Writes v1's track back onto the param: keys when there are any, else fixed with none (v1 dropped the track). */
function writeKeys(p: Draft<Param>, keys: Track['keys']) {
  if (!keys.length) {
    if (p.main.kind !== 'fixed') p.main = { kind: 'fixed' };
    if (p.keys !== undefined) delete p.keys;
    return;
  }
  if (p.main.kind !== 'keys') p.main = { kind: 'keys' };
  const next = keys.map(k => ({ id: k.id, frame: k.frame, value: k.value, ease: k.ease })) as Key[];
  if (!sameValue(p.keys, next)) p.keys = next as Draft<Key[]>;
}

/**
 * Sets the keys of the param `key` names. A param the code does not declare exists only for its keys
 * (v1 kept such a track, not a value): it goes with its last key, and its value is its first key's.
 */
function setKeys(o: Draft<CodeObject>, specs: readonly ParamSpec[], key: string, keys: Track['keys']) {
  if (isTransformKey(key)) return writeKeys(transformParam(o, key), keys);
  // A generator's graph is the graph itself: a `graph` param holds only its keys.
  const declared = specs.some(sp => sp.key === key) && !(o.kind === 'generator' && key === 'graph');
  if (!declared && !keys.length) return void delete o.params[key];
  o.params[key] ??= fixed(keys[0]!.value) as Draft<Param>;
  const p = o.params[key]!;
  writeKeys(p, keys);
  if (!declared) setValue(p, keys[0]!.value);
}

/** v1's values: the declared params' values (a generator's graph as JSON). */
function valuesOf(o: CodeObject, session: ObjectSession): ParamValues {
  const values: ParamValues = {};
  for (const spec of session.specs) {
    if (o.kind === 'generator' && spec.key === 'graph') values.graph = JSON.stringify(o.graph);
    else if (Object.hasOwn(o.params, spec.key)) values[spec.key] = o.params[spec.key]!.value as ParamValues[string];
  }
  return values;
}

/** After Run or a reset: the declared params' values, the rest dropped; `dropKeys` also clears their keys. */
function writeValues(o: Draft<CodeObject>, specs: readonly ParamSpec[], values: ParamValues, dropKeys = false) {
  const declared = new Set(specs.map(sp => sp.key));
  // A generator's graph is the graph itself, never a param (only its keys, while it has any).
  if (o.kind === 'generator') declared.delete('graph');
  for (const key of Object.keys(o.params)) {
    const p = o.params[key]!;
    if (dropKeys) writeKeys(p, []);
    if (!declared.has(key)) delete o.params[key];
  }
  for (const [key, v] of Object.entries(values)) {
    if (!declared.has(key)) continue;
    const p = o.params[key];
    if (!p) o.params[key] = fixed(v) as Draft<Param>;
    else setValue(p, v);
  }
}

/** v1 dropped a parameter's keys when Run or a new graph stopped declaring it. */
function keepDeclared(o: Draft<CodeObject>, specs: readonly ParamSpec[], values: ParamValues) {
  const declared = new Set(specs.map(sp => sp.key));
  if (o.kind === 'generator') declared.delete('graph');
  for (const key of Object.keys(o.params)) if (!declared.has(key) && !(o.kind === 'generator' && key === 'graph' && specs.some(sp => sp.key === 'graph') && keyed(o.params[key]))) delete o.params[key];
  for (const [key, v] of Object.entries(values)) {
    if (!declared.has(key)) continue;
    const p = o.params[key];
    if (!p) o.params[key] = fixed(v) as Draft<Param>;
    else setValue(p, v);
  }
}

// ---- the recipe ----------------------------------------------------------------------------------

let groupSeq = 1;
const newGroupId = () => `group-${Date.now().toString(36)}-${(groupSeq++).toString(36)}`;

type Recipe = (s: Draft<StoreState>) => void;

/**
 * The recipe for `action` on `before`, or null when it changes nothing (where v1's reducer returned
 * the same state).
 */
export function recipeFor(before: StoreState, action: DocAction): Recipe | null {
  const { doc, session } = before;
  const obj = (id: Id) => (isCode(doc.objects[id]) ? (doc.objects[id] as CodeObject) : undefined);
  const sess = (id: Id): ObjectSession => session.objects[id] ?? { draft: '', runnable: '', specs: [], problem: null, run: 0 };
  const draftOf = (s: Draft<StoreState>, id: Id) => s.doc.objects[id] as Draft<CodeObject>;
  const groupIds = () => new Set(topGroups(doc).map(g => g.id));
  /** The groups that still have layers: v1 dropped the others whenever layers moved. */
  const withLayers = (next: Entry[]) => new Set(next.flatMap(e => (e.group ? [e.group] : [])));
  /** The param a v1 key names, on the object as it is now. */
  const paramOf = (o: CodeObject, key: string): Param | undefined => (isTransformKey(key) ? o.transform[TRANSFORM_KEYS[key]] : o.params[key]);

  switch (action.type) {
    case 'add': {
      const names = layerOrder(doc).map(e => ({ name: obj(e.id)!.name }) as Layer);
      const layer = layerFromPreset(action.preset, names, action.seed);
      const m = fromLegacy({ layers: [layer], groups: [], selectedId: null, artboard: 'auto', tracks: [], duration: 1, loop: true }, '');
      const id = m.doc.root[0]!;
      return s => {
        s.doc.objects[id] = m.doc.objects[id] as Draft<CodeObject>;
        s.session.objects[id] = m.session.objects[id]!;
        s.doc.root.push(id); // on top
        s.session.selection = [id];
      };
    }
    case 'remove': {
      const order = layerOrder(doc);
      const i = order.findIndex(e => e.id === action.id);
      if (i < 0) return null;
      const rest = order.filter(e => e.id !== action.id);
      const kept = withLayers(rest);
      return s => {
        const holder = findParent(s.doc, action.id);
        if (holder) holder.children.splice(holder.children.indexOf(action.id), 1);
        else s.doc.root.splice(s.doc.root.indexOf(action.id), 1);
        delete s.doc.objects[action.id];
        delete s.session.objects[action.id];
        if (primaryOf(s.session) === action.id) {
          const next = rest[Math.min(i, rest.length - 1)]?.id;
          s.session.selection = next ? [next] : [];
        } else s.session.selection = s.session.selection.filter(x => x !== action.id);
        // A group left with no layers goes, as in v1.
        if (topGroups(s.doc).some(g => !kept.has(g.id))) writeOrder(s, rest, kept);
      };
    }
    case 'select': {
      const ids = action.id === null ? [] : [action.id];
      return sameIds(session.selection, ids) ? null : s => void (s.session.selection = ids);
    }
    case 'selectMany': {
      const ids = action.ids.filter(id => Object.hasOwn(doc.objects, id));
      return sameIds(session.selection, ids) ? null : s => void (s.session.selection = ids);
    }
    case 'rename': {
      const name = cleanName(action.name);
      const o = obj(action.id);
      if (!o || !name || o.name === name) return null; // an empty name keeps the old one
      return s => void (draftOf(s, action.id).name = name);
    }
    case 'move': {
      const order = layerOrder(doc);
      const from = order.findIndex(e => e.id === action.id);
      if (from < 0) return null;
      const to = Math.max(0, Math.min(order.length - 1, action.to));
      const regroup = action.group !== undefined && action.group !== order[from]!.group && (action.group === null || groupIds().has(action.group));
      if (to === from && !regroup) return null;
      const next = [...order];
      const [e] = next.splice(from, 1);
      next.splice(to, 0, regroup ? { ...e!, group: action.group! } : e!);
      const tidied = tidy(next);
      if (tidied.every((x, k) => x.id === order[k]!.id && x.group === order[k]!.group)) return null;
      return s => writeOrder(s, tidied, withLayers(tidied));
    }
    case 'restoreSettings': {
      const given = action.layers.filter(l => obj(l.id));
      if (!given.length) return null;
      return s => {
        for (const l of given) {
          const o = draftOf(s, l.id);
          const specs = sess(l.id).specs;
          o.seed = l.seed;
          if (o.kind === 'generator') {
            // v1 kept the graph in the values: one left out empties it, as v1's reader did.
            const g = parseGraph(l.values.graph) ?? EMPTY_GRAPH;
            if (JSON.stringify(g) !== JSON.stringify(o.graph)) o.graph = g as Draft<GraphDef>;
          }
          // The given values replace the old ones; a param left out keeps only its keys.
          for (const key of Object.keys(o.params)) if (!Object.hasOwn(l.values, key) && !keyed(o.params[key])) delete o.params[key];
          for (const [key, v] of Object.entries(l.values)) {
            if (o.kind === 'generator' && key === 'graph') continue;
            if (!specs.some(sp => sp.key === key) && !keyed(o.params[key])) continue; // v1 showed only declared values
            const p = o.params[key];
            if (!p) o.params[key] = fixed(v) as Draft<Param>;
            else setValue(p, v);
          }
          for (const [key, p] of Object.entries(o.params)) {
            if (specs.some(sp => sp.key === key) && !(o.kind === 'generator' && key === 'graph')) continue;
            const first = p.keys![0]!.value; // undeclared and keyed: its value is its first key's
            setValue(p, first as ParamValue);
          }
        }
      };
    }
    case 'seeds': {
      const ids = Object.keys(action.seeds).filter(id => obj(id));
      if (!ids.length) return null;
      return s => {
        for (const id of ids) draftOf(s, id).seed = action.seeds[id]!;
      };
    }
    case 'set': {
      if (!obj(action.id)) return null;
      const p = action.patch;
      return s => {
        const d = draftOf(s, action.id);
        if (p.visible !== undefined) d.visible = p.visible;
        if (p.locked !== undefined) d.locked = p.locked;
        if (p.opacity !== undefined) d.opacity.value = Math.max(0, Math.min(1, p.opacity));
        if (p.blend !== undefined) d.blend = p.blend;
        if (p.seed !== undefined) d.seed = p.seed;
        if (p.mask !== undefined) d.mask = p.mask;
        if (p.p5 !== undefined && d.kind === 'sketch') d.p5 = p.p5;
        if (p.libraries) {
          const libs = normalizeLibraries(p.libraries);
          if (!sameArray(d.libraries, libs)) d.libraries = libs;
        }
      };
    }
    case 'transform': {
      if (!obj(action.id)) return null;
      const entries = (Object.entries(action.patch) as [keyof LayerTransform, unknown][]).filter((e): e is [keyof LayerTransform, number] => typeof e[1] === 'number' && Number.isFinite(e[1]));
      if (!entries.length) return null;
      const frame = action.frame;
      return s => {
        const d = draftOf(s, action.id);
        for (const [k, v] of entries) {
          if (k === 'anchorX' || k === 'anchorY') {
            d.transform[k] = v; // the anchor is never animated
            continue;
          }
          const key = `@${k}` as TransformKey;
          if (!isTransformKey(key)) continue;
          const value = clampTransform(key, v);
          const p = transformParam(d, key);
          if (keyed(p) && frame !== undefined) writeKeys(p, setKey(trackOf(action.id, key, p as Param), frame, value).keys);
          else if (p.value !== value) p.value = value;
        }
      };
    }
    case 'resetTransform': {
      if (!obj(action.id)) return null;
      return s => {
        const d = draftOf(s, action.id);
        for (const key of Object.keys(TRANSFORM_KEYS) as TransformKey[]) {
          const p = transformParam(d, key);
          writeKeys(p, []);
          if (p.value !== IDENTITY[TRANSFORM_KEYS[key]]) p.value = IDENTITY[TRANSFORM_KEYS[key]];
        }
      };
    }
    case 'param': {
      if (isTransformKey(action.key) && typeof action.value === 'number') return recipeFor(before, { type: 'transform', id: action.id, patch: { [TRANSFORM_KEYS[action.key]]: action.value }, frame: action.frame });
      const o = obj(action.id);
      const specs = sess(action.id).specs;
      const spec = specs.find(p => p.key === action.key);
      if (!o || !spec) return null;
      const value = spec.kind === 'number' && typeof action.value === 'number' ? clampNumber(spec, action.value) : action.value;
      const p = o.params[action.key];
      // Animated: the change becomes a key at the current frame (auto-key, as in After Effects).
      if (keyed(p) && action.frame !== undefined) {
        const keys = setKey(trackOf(action.id, action.key, p), action.frame, value).keys;
        return s => setKeys(draftOf(s, action.id), specs, action.key, keys);
      }
      if (o.kind === 'generator' && action.key === 'graph') {
        const g = parseGraph(value) ?? EMPTY_GRAPH;
        return s => void ((s.doc.objects[action.id] as Draft<GeneratorObject>).graph = g as Draft<GraphDef>);
      }
      return s => {
        const d = draftOf(s, action.id);
        const q = d.params[action.key];
        if (!q) d.params[action.key] = fixed(value) as Draft<Param>;
        else setValue(q, value);
      };
    }
    case 'toggleKey': {
      const o = obj(action.id);
      const specs = sess(action.id).specs;
      // A palette is a whole object, not a value between keys: it is never animated.
      if (!o || !(isTransformKey(action.key) || specs.some(p => p.key === action.key && p.kind !== 'palette'))) return null;
      const track = trackOf(action.id, action.key, paramOf(o, action.key));
      const f = Math.round(action.frame);
      const at = track.keys.find(k => k.frame === f);
      let keys: Track['keys'];
      if (at) keys = track.keys.filter(k => k !== at);
      else {
        // A new key holds what is showing now: the set value on a first key, else the animated value.
        const values = valuesOf(o, sess(action.id));
        const current = track.keys.length ? undefined : isTransformKey(action.key) ? o.transform[TRANSFORM_KEYS[action.key]].value : values[action.key];
        const spec = isTransformKey(action.key) ? transformSpec(action.key) : specs.find(x => x.key === action.key);
        keys = setKey(track, f, current ?? (spec ? valueAt(track, f, spec) : (values[action.key] ?? 0))).keys;
      }
      return s => setKeys(draftOf(s, action.id), specs, action.key, keys);
    }
    case 'moveKey':
    case 'removeKey':
    case 'keyEase': {
      const o = obj(action.id);
      const p = o && paramOf(o, action.key);
      if (!o || !keyed(p)) return null;
      const track = trackOf(action.id, action.key, p);
      const key = track.keys.find(k => k.id === action.keyId);
      if (!key) return null;
      let keys: Track['keys'];
      if (action.type === 'moveKey') {
        const f = Math.max(0, Math.round(action.frame));
        if (f === key.frame) return null;
        // Landing on another key replaces it: one key per frame.
        keys = track.keys.filter(k => k.id !== key.id && k.frame !== f).concat({ ...key, frame: f }).sort((a, b) => a.frame - b.frame);
      } else if (action.type === 'removeKey') keys = track.keys.filter(k => k.id !== action.keyId);
      else if (key.ease === action.ease) return null;
      else keys = track.keys.map(k => (k.id === action.keyId ? { ...k, ease: action.ease } : k));
      const specs = sess(action.id).specs;
      return s => setKeys(draftOf(s, action.id), specs, action.key, keys);
    }
    case 'clearTrack': {
      const o = obj(action.id);
      const p = o && paramOf(o, action.key);
      if (!o || !keyed(p)) return null;
      // The value stays where the animation was at its first key, so clearing does not jump.
      const first = p!.keys![0]!.value;
      const specs = sess(action.id).specs;
      return s => {
        const d = draftOf(s, action.id);
        if (isTransformKey(action.key)) {
          const q = transformParam(d, action.key);
          writeKeys(q, []);
          if (typeof first === 'number' && q.value !== first) q.value = first;
          return;
        }
        // A generator's graph goes back to its first key, as v1 wrote it into values.graph.
        if (d.kind === 'generator' && action.key === 'graph') {
          delete d.params.graph;
          d.graph = (parseGraph(first) ?? EMPTY_GRAPH) as Draft<GraphDef>;
          return;
        }
        // An undeclared param has only its keys: it goes with them.
        if (!specs.some(sp => sp.key === action.key)) return void delete d.params[action.key];
        const q = d.params[action.key]!;
        writeKeys(q, []);
        setValue(q, first as ParamValue);
      };
    }
    case 'duration': {
      const frames = Math.max(1, Math.min(MAX_DURATION, Math.round(action.frames)));
      return doc.duration === frames ? null : s => void (s.doc.duration = frames);
    }
    case 'loop':
      return doc.loop === action.loop ? null : s => void (s.doc.loop = action.loop);
    case 'artboard': {
      const a = doc.artboard;
      const b = action.size;
      if (a === b || (a !== 'auto' && b !== 'auto' && a.width === b.width && a.height === b.height)) return null;
      return s => void (s.doc.artboard = b === 'auto' ? 'auto' : { width: b.width, height: b.height });
    }
    case 'resetParams': {
      if (!obj(action.id)) return null;
      // Back to the code's defaults: set values and keyframes both. A node layer keeps its graph.
      const specs = sess(action.id).specs;
      return s => writeValues(draftOf(s, action.id), specs, mergeValues(specs, {}), true);
    }
    case 'draft':
      if (!obj(action.id) || sess(action.id).draft === action.draft) return null;
      return s => void (s.session.objects[action.id]!.draft = action.draft);
    case 'restart':
      return obj(action.id) ? s => void s.session.objects[action.id]!.run++ : null;
    case 'run': {
      const o = obj(action.id);
      if (!o) return null;
      const se = sess(action.id);
      const a = analyzeSketch(se.draft);
      // Keep the running sketch and show the problem; params it does not declare lose their keys, as in v1.
      if (!a.ok)
        return s => {
          s.session.objects[action.id]!.problem = a.problem;
          keepDeclared(draftOf(s, action.id), se.specs, valuesOf(o, se));
        };
      const code = se.draft;
      const values = mergeValues(a.params, valuesOf(o, se));
      return s => {
        Object.assign(s.session.objects[action.id]!, { draft: code, runnable: a.runnable, specs: a.params, problem: null, run: se.run + 1 });
        retype(s, action.id, code, values);
        // A parameter the new code no longer declares loses its keys.
        keepDeclared(draftOf(s, action.id), a.params, values);
      };
    }
    case 'graph': {
      const o = obj(action.id);
      if (!o || o.kind !== 'generator') return null;
      const se = sess(action.id);
      // An exposed input whose node or input is gone stops being a parameter.
      const exposed = action.graph.exposed?.filter(x => exposedTarget(action.graph, x));
      const g: GraphDef = exposed?.length ? { ...action.graph, exposed } : { nodes: action.graph.nodes, edges: action.graph.edges };
      if (JSON.stringify(g) === JSON.stringify(o.graph)) return null;
      const need = NODES.librariesOf(g).filter(id => !o.libraries.includes(id));
      const libraries = need.length ? normalizeLibraries([...o.libraries, ...need]) : null;
      // The exposed inputs changed: the layer's code declares them as parameters, so write it again.
      const code = exposureOf(g) === exposureOf(o.graph) ? null : nodeLayerCode(g, noiseOf(se.code ?? ''));
      const a = code === null ? null : analyzeSketch(code);
      if (a && !a.ok) return null;
      return s => {
        const d = s.doc.objects[action.id] as Draft<GeneratorObject>;
        d.graph = g as Draft<GraphDef>;
        if (libraries) d.libraries = libraries;
        // Any new graph drops the keys of params the code does not declare, as v1 did.
        if (!a?.ok) return keepDeclared(d, se.specs, valuesOf(o, se));
        Object.assign(s.session.objects[action.id]!, { code, draft: code, runnable: a.runnable, specs: a.params, problem: null });
        keepDeclared(d, a.params, mergeValues(a.params, valuesOf(o, se)));
      };
    }
    case 'group': {
      const order = layerOrder(doc);
      const members = order.filter(e => action.ids.includes(e.id));
      if (!members.length) return null;
      const id = newGroupId();
      const taken = new Set(topGroups(doc).map(g => g.name));
      const base = action.name?.trim() || 'Group';
      let name = base;
      for (let i = 2; taken.has(name); i++) name = `${base} ${i}`;
      // Members land together where the topmost one was; groups they left that are now empty go.
      const top = Math.max(...members.map(m => order.indexOf(m)));
      const rest = order.filter(e => !action.ids.includes(e.id));
      const at = rest.filter(e => order.indexOf(e) < top).length;
      const next = tidy([...rest.slice(0, at), ...members.map(m => ({ ...m, group: id })), ...rest.slice(at)]);
      return s => {
        s.doc.objects[id] = { ...groupObject(id, name), children: [] } as Draft<GroupObject>;
        s.doc.root.push(id);
        writeOrder(s, next, withLayers(next));
      };
    }
    case 'ungroup': {
      if (!groupIds().has(action.group)) return null;
      const next = layerOrder(doc).map(e => (e.group === action.group ? { ...e, group: null } : e));
      const keep = new Set([...groupIds()].filter(g => g !== action.group));
      return s => writeOrder(s, next, keep);
    }
    case 'setGroup': {
      if (!groupIds().has(action.group)) return null;
      const p = action.patch;
      const name = p.name === undefined ? undefined : cleanName(p.name) || undefined;
      return s => {
        const d = s.doc.objects[action.group] as Draft<GroupObject>;
        if (name !== undefined) d.name = name;
        if (p.visible !== undefined) d.visible = p.visible;
        if (p.locked !== undefined) d.locked = p.locked;
        if (p.opacity !== undefined) d.opacity.value = Math.max(0, Math.min(1, p.opacity));
        if (p.collapsed !== undefined && (d.ui?.collapsed ?? false) !== p.collapsed) d.ui = { ...d.ui, collapsed: p.collapsed };
      };
    }
    case 'moveToGroup': {
      const order = layerOrder(doc);
      const e = order.find(x => x.id === action.id);
      if (!e || e.group === action.group || (action.group && !groupIds().has(action.group))) return null;
      const without = order.filter(x => x !== e);
      // On top of the group, or just above the group it left.
      const last = without.findLastIndex(x => x.group === (action.group ?? e.group));
      const next = tidy([...without.slice(0, last + 1), { ...e, group: action.group }, ...without.slice(last + 1)]);
      return s => writeOrder(s, next, withLayers(next));
    }
  }
}

/** The group holding `id`, or null at the top level. */
function findParent(doc: Draft<DocumentV2>, id: Id): Draft<GroupObject> | null {
  for (const o of Object.values(doc.objects)) if (o.kind === 'group' && o.children.includes(id)) return o as Draft<GroupObject>;
  return null;
}

function groupObject(id: Id, name: string): Omit<GroupObject, 'children'> {
  return {
    id,
    name,
    kind: 'group',
    visible: true,
    computed: true,
    locked: false,
    opacity: fixed(1),
    blend: 'normal',
    transform: { x: fixed(0), y: fixed(0), scale: fixed(1), rotation: fixed(0), scaleX: fixed(1), scaleY: fixed(1), anchorX: 0.5, anchorY: 0.5 },
    mask: 'off',
    seed: 0,
    modifiers: [],
    ui: { collapsed: false },
    isolate: false,
  };
}

function parseGraph(raw: unknown): GraphDef | null {
  if (typeof raw !== 'string') return null;
  try {
    const g = JSON.parse(raw) as unknown;
    return g && typeof g === 'object' && Array.isArray((g as GraphDef).nodes) && Array.isArray((g as GraphDef).edges) ? (g as GraphDef) : null;
  } catch {
    return null;
  }
}

/**
 * After Run the code decides what the object is, as v1 decided it from the code: a canvas sketch
 * given a node layer's code becomes a generator (its graph from the `graph` value), and a generator
 * given other code becomes a canvas sketch.
 */
function retype(s: Draft<StoreState>, id: Id, code: string, values: ParamValues) {
  const o = s.doc.objects[id] as Draft<CodeObject>;
  const ss = s.session.objects[id]!;
  const node = isNodeLayer({ code, runtime: o.kind === 'generator' ? 'canvas' : o.runtime });
  if (o.kind === 'sketch' && !node) {
    if (o.code !== code) o.code = code;
    return;
  }
  if (o.kind === 'generator' && node) {
    ss.code = code;
    const noise = noiseOf(code);
    if (o.noise !== noise) o.noise = noise;
    return;
  }
  const base = { id: o.id, name: o.name, visible: o.visible, computed: o.computed, locked: o.locked, opacity: o.opacity, blend: o.blend, transform: o.transform, mask: o.mask, seed: o.seed, modifiers: o.modifiers, libraries: o.libraries, params: o.params };
  if (node) {
    s.doc.objects[id] = { ...base, kind: 'generator', graph: (parseGraph(values.graph) ?? EMPTY_GRAPH) as Draft<GraphDef>, noise: noiseOf(code) } as Draft<GeneratorObject>;
    ss.code = code;
  } else {
    s.doc.objects[id] = { ...base, kind: 'sketch', runtime: 'canvas', p5: '2', code } as Draft<SketchObject>;
    delete ss.code;
  }
}
