import fc from 'fast-check';
import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import { BLEND_MODES, reduce, type Action, type DocumentState, type Layer } from '@/lib/document';
import { isTransformKey } from '@/lib/transform';
import { PRESETS, type Preset } from '@/lib/presets';
import { isNodeLayer, NODE_PRESET } from '@/nodes/node-layer';
import type { GraphDef } from '@/nodes/nodes';
import { TEMPLATES, v1State } from '@/test/v1-arbitrary';
import { createLegacyStore, isFoldOnly, mergeKeyOf } from './legacy-actions';
import { toLegacy } from './legacy-view';
import { fromLegacy } from './migrate';

// ---- the oracle: v1's store, with the three changes v2 makes on purpose --------------------------

const NOT_HISTORY = new Set<Action['type']>(['select', 'draft', 'restart']);
const MERGE_MS = 600;

/** What is saved: no selection and none of a layer's runtime fields (a node layer's code is one). */
function savedPart(s: DocumentState) {
  return canonical({
    ...s,
    selectedId: null,
    layers: s.layers.map(({ draft: _d, runnable: _r, params: _p, problem: _pr, run: _ru, ...l }) => (isNodeLayer(l as Layer) ? { ...l, code: '' } : l)) as Layer[],
  });
}

const byKey = <T>(list: readonly T[], key: (x: T) => string) => [...list].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
const canonical = (s: DocumentState): DocumentState => ({ ...s, groups: byKey(s.groups, g => g.id), tracks: byKey(s.tracks, t => `${t.layerId}\u0000${t.param}`) });

/**
 * v1's createDocumentStore, except: an action that changes nothing saved is not an undo step (v1
 * stored a step for any new state object, a failed Run included), and folding a group is not one
 * (decision 1-H).
 */
function v1Store(initial: DocumentState, clock: { now(): number }) {
  let state = initial;
  let past: DocumentState[] = [];
  let future: DocumentState[] = [];
  let lastMerge: { key: string; at: number } | null = null;
  const keepSelection = (s: DocumentState): DocumentState => (s.layers.some(l => l.id === state.selectedId) ? { ...s, selectedId: state.selectedId } : s);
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
      if (!NOT_HISTORY.has(action.type) && !isFoldOnly(action) && !isDeepStrictEqual(savedPart(state), savedPart(next))) {
        const key = mergeKeyOf(action) ?? null;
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
      state = keepSelection(next);
      lastMerge = null;
    },
  };
}

/** v1 makes new ids from a counter, so the oracle's new layer or group gets the bridge's id. */
function renameIds(s: DocumentState, map: Map<string, string>): DocumentState {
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
const idsOf = (s: DocumentState) => [...s.layers.map(l => l.id), ...s.groups.map(g => g.id)];

// ---- random actions -----------------------------------------------------------------------------

type Step = { kind: 'action'; action: Action } | { kind: 'undo' } | { kind: 'redo' } | { kind: 'tick'; ms: number };

function randomStep(s: DocumentState, r: () => number): Step {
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

// ---- the property ------------------------------------------------------------------------------

describe('the legacy action bridge', () => {
  it('gives the same states and undo/redo availability as v1, for random action sequences', { timeout: 120_000 }, () => {
    fc.assert(
      fc.property(v1State, fc.array(fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }), { minLength: 50, maxLength: 400 }), (start, randoms) => {
        let n = 0;
        const r = () => randoms[n++ % randoms.length]!;
        let t = 0;
        const clock = { now: () => t };
        // Both start from the same state: v1's, as the v2 view of it shows it.
        const s0 = fromLegacy(start, 'Test');
        const initial = toLegacy(s0.doc, s0.session);
        const bridge = createLegacyStore(initial, 'Test', clock);
        const oracle = v1Store(initial, clock);
        const log: string[] = [];
        for (let i = 0; i < 40; i++) {
          const step = randomStep(oracle.state, r);
          log.push(step.kind === 'action' ? JSON.stringify(step.action).slice(0, 200) : step.kind);
          if (step.kind === 'tick') t += step.ms;
          else if (step.kind === 'undo') {
            oracle.undo();
            bridge.undo();
          } else if (step.kind === 'redo') {
            oracle.redo();
            bridge.redo();
          } else {
            const before = new Set(idsOf(oracle.state));
            const bridgeBefore = new Set(idsOf(bridge.getState()));
            oracle.dispatch(step.action);
            bridge.dispatch(step.action);
            const fresh = idsOf(oracle.state).filter(x => !before.has(x));
            const freshBridge = idsOf(bridge.getState()).filter(x => !bridgeBefore.has(x));
            oracle.state = renameIds(oracle.state, new Map(fresh.map((x, k) => [x, freshBridge[k]!])));
          }
          const where = `after ${log.length} steps:\n${log.join('\n')}`;
          expect(canonical(bridge.getState()), where).toEqual(canonical(oracle.state));
          expect([bridge.getHistory().canUndo, bridge.getHistory().canRedo], where).toEqual([oracle.canUndo(), oracle.canRedo()]);
        }
      }),
      { numRuns: 60 },
    );
  });

  it('loads a document whole, with an empty history', () => {
    const bridge = createLegacyStore(toLegacy(fromLegacy({ layers: [], groups: [], selectedId: null, artboard: 'auto', tracks: [], duration: 600, loop: true }, '').doc, { selectedId: null, objects: {} }));
    bridge.dispatch({ type: 'add', preset: PRESETS[0]!, seed: 1 });
    expect(bridge.getHistory().canUndo).toBe(true);
    const other: DocumentState = { layers: [], groups: [], selectedId: null, artboard: { width: 800, height: 600 }, tracks: [], duration: 120, loop: false };
    bridge.dispatch({ type: 'load', state: other });
    expect(bridge.getState()).toEqual(other);
    expect(bridge.getHistory()).toMatchObject({ canUndo: false, canRedo: false });
  });

  it('writes only what changed: other layers keep their identity, and one param change is one small patch', () => {
    const start = v1StateSample();
    const bridge = createLegacyStore(start);
    const before = bridge.getState();
    const target = before.layers[0]!;
    const patches: unknown[] = [];
    bridge.doc.onPatches(e => 'patches' in e && patches.push(...e.patches));
    bridge.dispatch({ type: 'rename', id: target.id, name: 'Changed' });
    const after = bridge.getState();
    expect(after.layers[0]!.name).toBe('Changed');
    for (let i = 1; i < after.layers.length; i++) expect(after.layers[i]).toBe(before.layers[i]);
    expect(patches).toEqual([{ op: 'replace', path: ['objects', target.id, 'name'], value: 'Changed' }]);
  });
});

/** Three plain layers, made once. */
function v1StateSample(): DocumentState {
  const layers = TEMPLATES.filter(l => l.runtime === 'canvas').slice(0, 3).map((l, i) => ({ ...l, id: `s${i}` }));
  return { layers, groups: [], selectedId: null, artboard: 'auto', tracks: [], duration: 600, loop: true };
}

describe('legacy gestures (1.17)', () => {
  const start = () =>
    createLegacyStore({
      layers: [{ id: 'a', name: 'A', runtime: 'p5', code: '', params: [], values: {}, visible: true, locked: false, seed: 1, transform: { x: 0, y: 0, scale: 1, rotation: 0 } } as never],
      groups: [],
      selectedId: 'a',
      artboard: 'auto',
      tracks: [],
      duration: 600,
      loop: true,
    } as never);
  const x = (b: ReturnType<typeof start>) => b.getState().layers[0]!.transform!.x;

  it('re-applies each update from the start and makes one undo step', () => {
    const b = start();
    const g = b.gesture('transform');
    for (let i = 1; i <= 300; i++) g.update({ type: 'transform', id: 'a', patch: { x: i } });
    expect(x(b)).toBe(300);
    g.commit();
    expect(b.doc.getHistory().entries).toHaveLength(1);
    b.undo();
    expect(x(b)).toBe(0);
    expect(b.getHistory().canUndo).toBe(false);
  });

  it('cancel restores the start with no undo step; back where it began makes no step', () => {
    const b = start();
    const g = b.gesture('transform');
    g.update({ type: 'transform', id: 'a', patch: { x: 40 } });
    g.cancel();
    expect(x(b)).toBe(0);
    const h = b.gesture('transform');
    h.update({ type: 'transform', id: 'a', patch: { x: 40 } });
    h.update({ type: 'transform', id: 'a', patch: { x: 0 } });
    h.commit();
    expect(b.doc.getHistory().entries).toHaveLength(0);
  });
});
