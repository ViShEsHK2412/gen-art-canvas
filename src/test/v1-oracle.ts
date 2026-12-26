// The oracle for the document actions (1.21): v1's own store and reducer, the random action
// sequences the property tests run, and helpers to compare v1 states.
import { isDeepStrictEqual } from 'node:util';
import { BLEND_MODES, type DocumentState, type Layer } from '@/lib/document';
import { reduce, type Action } from './v1-reduce';
import { isTransformKey } from '@/lib/transform';
import { PRESETS, type Preset } from '@/lib/presets';
import { isNodeLayer, NODE_PRESET } from '@/nodes/node-layer';
import type { GraphDef } from '@/nodes/nodes';
import { isFoldOnly, mergeKeyOf } from '@/features/document/actions';
import { TEMPLATES } from './v1-arbitrary';

/** A seeded random generator (mulberry32): fast-check's doubles bunch at 0 and 1, which picks the same steps. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** As JSON saves it: no -0, no undefined. */
const asSaved = (x: unknown): unknown => JSON.parse(JSON.stringify(x));

/** What v1 shows: its values are the declared params' (others it kept were never shown or saved by v2). */
export function shown(s: DocumentState): DocumentState {
  return {
    ...s,
    layers: s.layers.map(l => ({ ...l, values: Object.fromEntries(Object.entries(l.values).filter(([k]) => l.params.some(p => p.key === k) || (k === 'graph' && isNodeLayer(l)))) })),
  };
}

/** Key ids, in a fixed order: v1 and v2 each make their own for a new key, so tests map one to the other. */
export const keyIdsOf = (s: DocumentState) => s.tracks.flatMap(t => t.keys.map(k => k.id));

/** Renames key ids in a v1 state. */
export function renameKeys(s: DocumentState, map: Map<string, string>): DocumentState {
  if (!map.size) return s;
  return { ...s, tracks: s.tracks.map(t => ({ ...t, keys: t.keys.map(k => (map.has(k.id) ? { ...k, id: map.get(k.id)! } : k)) })) };
}

// ---- the oracle: v1's store, with the three changes v2 makes on purpose --------------------------

export const NOT_HISTORY = new Set<Action['type']>(['select', 'draft', 'restart']);
const MERGE_MS = 600;

/** What is saved: no selection and none of a layer's runtime fields (a node layer's code is one). */
export function savedPart(s: DocumentState) {
  return canonical({
    ...shown(s),
    selectedId: null,
    layers: shown(s).layers.map(({ draft: _d, runnable: _r, params: _p, problem: _pr, run: _ru, ...l }) => (isNodeLayer(l as Layer) ? { ...l, code: '' } : l)) as Layer[],
  });
}

const byKey = <T>(list: readonly T[], key: (x: T) => string) => [...list].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
/** v1 compares as one selected layer: the view's `selection` list (2.8) has no v1 form, and its primary is `selectedId`. */
export const withoutSelection = (s: DocumentState): DocumentState => {
  const copy = { ...s } as DocumentState & { selection?: unknown };
  delete copy.selection;
  return copy;
};

export const canonical = (s: DocumentState): DocumentState => ({ ...withoutSelection(s), groups: byKey(s.groups, g => g.id), tracks: byKey(s.tracks, t => `${t.layerId}\u0000${t.param}`) });

/**
 * v1's createDocumentStore, except: an action that changes nothing saved is not an undo step (v1
 * stored a step for any new state object, a failed Run included), and folding a group is not one
 * (decision 1-H).
 */
export function v1Store(initial: DocumentState, clock: { now(): number }) {
  let state = initial;
  let past: DocumentState[] = [];
  let future: DocumentState[] = [];
  let lastMerge: { key: string; at: number } | null = null;
  /** v1's selection rule, and decision 1-H: folding is not in the history, so undo and redo keep it. */
  const keepSelection = (to: DocumentState): DocumentState => {
    const folds = new Map(state.groups.map(g => [g.id, g.collapsed]));
    const s = to.groups.some(g => folds.has(g.id) && folds.get(g.id) !== g.collapsed) ? { ...to, groups: to.groups.map(g => (folds.has(g.id) ? { ...g, collapsed: folds.get(g.id)! } : g)) } : to;
    return s.layers.some(l => l.id === state.selectedId) ? { ...s, selectedId: state.selectedId } : s;
  };
  return {
    get state() {
      return state;
    },
    set state(s: DocumentState) {
      state = s;
    },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    dispatch(action: Action) {
      const next = reduce(state, action);
      if (next === state) return;
      if (!NOT_HISTORY.has(action.type) && (action.type === 'load' || !isFoldOnly(action)) && !isDeepStrictEqual(asSaved(savedPart(state)), asSaved(savedPart(next)))) {
        const key = (action.type === 'load' ? undefined : mergeKeyOf(action)) ?? null;
        const now = clock.now();
        const merging = key !== null && lastMerge?.key === key && now - lastMerge.at < MERGE_MS;
        if (!merging) {
          past = [...past, state];
          future = [];
        }
        lastMerge = key ? { key, at: now } : null;
      }
      state = next;
    },
    undo() {
      const prev = past.at(-1);
      if (!prev) return;
      past = past.slice(0, -1);
      future = [state, ...future];
      state = keepSelection(prev);
      lastMerge = null;
    },
    redo() {
      const next = future[0];
      if (!next) return;
      future = future.slice(1);
      past = [...past, state];
      // Decision 1-H: v2 redoes the recorded change, and a fold is never recorded, so a group that redo
      // makes again (redoing its creation) comes back unfolded, as it was made.
      const before = new Set(state.groups.map(g => g.id));
      const made = next.groups.some(g => !before.has(g.id) && g.collapsed);
      state = keepSelection(made ? { ...next, groups: next.groups.map(g => (before.has(g.id) ? g : { ...g, collapsed: false })) } : next);
      lastMerge = null;
    },
  };
}

/** v1 makes new ids from a counter, so the oracle's new layer or group gets the bridge's id. */
export function renameIds(s: DocumentState, map: Map<string, string>): DocumentState {
  if (!map.size) return s;
  const id = (x: string) => map.get(x) ?? x;
  return {
    ...s,
    selectedId: s.selectedId === null ? null : id(s.selectedId),
    layers: s.layers.map(l => ({ ...l, id: id(l.id), group: l.group === null ? null : id(l.group) })),
    groups: s.groups.map(g => ({ ...g, id: id(g.id) })),
    tracks: s.tracks.map(t => ({ ...t, layerId: id(t.layerId) })),
  };
}
export const idsOf = (s: DocumentState) => [...s.layers.map(l => l.id), ...s.groups.map(g => g.id)];

// ---- random actions -----------------------------------------------------------------------------

export type Step = { kind: 'action'; action: Action } | { kind: 'undo' } | { kind: 'redo' } | { kind: 'tick'; ms: number };

export function randomStep(s: DocumentState, r: () => number): Step {
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
  const chance = (p: number) => r() < p;
  const int = (n: number) => Math.floor(r() * n);
  const roll = int(40);
  if (roll < 4) return { kind: 'undo' };
  if (roll < 6) return { kind: 'redo' };
  if (roll < 8) return { kind: 'tick', ms: pick([100, 500, 700]) };
  const layer = s.layers.length ? pick(s.layers) : null;
  const group = s.groups.length ? pick(s.groups) : null;
  const frame = int(600);
  const presets: Preset[] = [...PRESETS, NODE_PRESET];
  if (!layer || roll < 10) return { kind: 'action', action: { type: 'add', preset: pick(presets), seed: int(1000) } };
  const id = layer.id;
  const keyed = s.tracks.filter(t => t.layerId === id && t.keys.length);
  const valueFor = (key: string): Action | null => {
    if (isTransformKey(key)) return { type: 'param', id, key, value: r() * 200 - 100, frame: chance(0.5) ? frame : undefined };
    const spec = layer.params.find(p => p.key === key);
    if (!spec || spec.key === 'graph') return null;
    const value =
      spec.kind === 'number' ? r() * 100
      : spec.kind === 'boolean' ? chance(0.5)
      : spec.kind === 'color' ? pick(['#ff0000', '#00ff00', '#123456'])
      : spec.kind === 'select' ? pick(spec.options)
      : spec.kind === 'text' ? pick(['a', 'b', ''])
      : spec.value;
    return { type: 'param', id, key, value, frame: chance(0.5) ? frame : undefined };
  };
  const keys = ['@x', '@y', '@scale', '@rotation', ...layer.params.map(p => p.key)];
  const actions: (() => Action | null)[] = [
    () => ({ type: 'remove', id }),
    () => ({ type: 'select', id: chance(0.8) ? id : null }),
    () => ({ type: 'rename', id, name: pick(['Renamed', '  spaced   name ', '', layer.name]) }),
    () => ({ type: 'move', id, to: int(s.layers.length + 1), group: chance(0.3) ? (group?.id ?? null) : chance(0.2) ? null : undefined }),
    () => ({ type: 'set', id, patch: pick([{ visible: !layer.visible }, { locked: !layer.locked }, { opacity: r() }, { blend: pick(BLEND_MODES).value }, { seed: int(1000) }, { mask: pick(['off', 'mask', 'inverted'] as const) }, { libraries: chance(0.5) ? ['culori'] : [] }]) }),
    () => ({ type: 'transform', id, patch: pick([{ x: r() * 100 }, { y: r() * 100, rotation: r() * 90 }, { scale: r() * 3 }, { anchorX: r() }]), frame: chance(0.5) ? frame : undefined }),
    () => ({ type: 'resetTransform', id }),
    () => ({ type: 'group', ids: s.layers.filter(() => chance(0.4)).map(l => l.id).concat(id) }),
    () => (group ? { type: 'ungroup', group: group.id } : null),
    () => (group ? { type: 'setGroup', group: group.id, patch: pick([{ collapsed: !group.collapsed }, { visible: !group.visible }, { opacity: r() }, { name: pick(['G', ' ', 'Folder']) }, { locked: !group.locked }]) } : null),
    () => ({ type: 'moveToGroup', id, group: chance(0.5) ? (group?.id ?? null) : null }),
    () => ({ type: 'artboard', size: chance(0.5) ? 'auto' : { width: 100 + int(900), height: 100 + int(900) } }),
    () => valueFor(pick(keys)),
    () => valueFor(pick(keys)),
    () => ({ type: 'toggleKey', id, key: pick(keys), frame }),
    () => ({ type: 'toggleKey', id, key: pick(keys), frame }),
    () => (keyed.length ? (t => ({ type: 'moveKey', id, key: t.param, keyId: pick(t.keys).id, frame }))(pick(keyed)) : null),
    () => (keyed.length ? (t => ({ type: 'removeKey', id, key: t.param, keyId: pick(t.keys).id }))(pick(keyed)) : null),
    () => (keyed.length ? (t => ({ type: 'keyEase', id, key: t.param, keyId: pick(t.keys).id, ease: pick(['linear', 'smooth', 'hold'] as const) }))(pick(keyed)) : null),
    () => (keyed.length ? { type: 'clearTrack', id, key: pick(keyed).param } : null),
    () => ({ type: 'duration', frames: 1 + int(2000) }),
    () => ({ type: 'loop', loop: chance(0.5) }),
    () => ({ type: 'resetParams', id }),
    () => ({ type: 'draft', id, draft: pick([layer.code, `${layer.code}\n// edited`, pick(TEMPLATES).code, 'export const params = {']) }),
    () => ({ type: 'run', id }),
    () => ({ type: 'restart', id }),
    () => ({ type: 'seeds', seeds: Object.fromEntries(s.layers.filter(() => chance(0.5)).map(l => [l.id, int(1000)])) }),
    () => ({ type: 'restoreSettings', layers: [{ id, seed: int(1000), values: { ...layer.values } }] }),
    () => {
      if (!isNodeLayer(layer)) return null;
      const g = JSON.parse(layer.values.graph as string) as GraphDef;
      const node = g.nodes.find(n => n.type === 'polygon' || n.type === 'circle') ?? g.nodes[0];
      if (!node) return null;
      const nodes = g.nodes.map(n => (n === node ? { ...n, values: { ...n.values, radius: 50 + int(200) } } : n));
      const exposed = chance(0.3) ? [{ key: 'radius', node: node.id, input: 'radius' }] : chance(0.5) ? g.exposed : undefined;
      return { type: 'graph', id, graph: { ...g, nodes, ...(exposed ? { exposed } : { exposed: undefined }) }, merge: chance(0.5) ? 'drag' : undefined };
    },
  ];
  for (let tries = 0; tries < 10; tries++) {
    const a = pick(actions)();
    if (a) return { kind: 'action', action: a };
  }
  return { kind: 'action', action: { type: 'loop', loop: !s.loop } };
}

