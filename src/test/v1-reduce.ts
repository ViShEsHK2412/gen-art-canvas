// v1's reducer, kept only as the oracle the v2 actions are checked against (1.21): the app no
// longer runs it. Copied from src/lib/document.ts as it was at 1.20.
import { setKey, valueAt, type Ease, type Track } from '@/lib/animation';
import { analyzeSketch, clampNumber, mergeValues, type ParamValue, type ParamValues } from '@/lib/params';
import { normalizeLibraries } from '@/lib/libraries';
import type { Preset } from '@/lib/presets';
import { exposedTarget, exposureOf, graphOf, isNodeLayer, nodeLayerCode, NODES, noiseOf } from '@/nodes/node-layer';
import type { GraphDef } from '@/nodes/nodes';
import { clampTransform, IDENTITY, isTransformKey, TRANSFORM_KEYS, transformSpec, type LayerTransform } from '@/lib/transform';
import { layerFromPreset, MAX_DURATION, tidyLayers, type Artboard, type DocumentState, type Layer, type LayerGroup } from '@/lib/document';

let nextId = 1;

export type Action =
  /** `seed`: the layer's seed (default: a random one). */
  | { type: 'add'; preset: Preset; seed?: number }
  | { type: 'remove'; id: string }
  | { type: 'select'; id: string | null }
  | { type: 'rename'; id: string; name: string }
  /** Move to an index, bottom to top. `group` also moves it into that group (null: out of any). */
  | { type: 'move'; id: string; to: number; group?: string | null }
  | { type: 'set'; id: string; patch: Partial<Pick<Layer, 'visible' | 'locked' | 'opacity' | 'blend' | 'seed' | 'p5' | 'libraries' | 'mask'>> }
  /** Move, scale or rotate. On an animated value it sets the key at `frame` instead. */
  | { type: 'transform'; id: string; patch: Partial<LayerTransform>; frame?: number }
  /** Back to fitted and centred: no offset, scale 1, no rotation, no transform keys. The anchor stays. */
  | { type: 'resetTransform'; id: string }
  /** Puts layers in a new group, placed where the topmost of them was. */
  | { type: 'group'; ids: string[]; name?: string }
  /** Takes a group's layers out and removes the group. */
  | { type: 'ungroup'; group: string }
  | { type: 'setGroup'; group: string; patch: Partial<Omit<LayerGroup, 'id'>> }
  /** Moves a layer into a group (on top of it) or out of any (null), keeping it where it is. */
  | { type: 'moveToGroup'; id: string; group: string | null }
  | { type: 'artboard'; size: Artboard }
  /** A parameter change. On an animated parameter it sets the key at `frame` instead of the value. */
  | { type: 'param'; id: string; key: string; value: ParamValue; frame?: number }
  | { type: 'toggleKey'; id: string; key: string; frame: number }
  | { type: 'moveKey'; id: string; key: string; keyId: string; frame: number }
  | { type: 'removeKey'; id: string; key: string; keyId: string }
  | { type: 'keyEase'; id: string; key: string; keyId: string; ease: Ease }
  | { type: 'clearTrack'; id: string; key: string }
  | { type: 'duration'; frames: number }
  | { type: 'loop'; loop: boolean }
  | { type: 'load'; state: DocumentState }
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

const MAX_NAME = 120;

export function reduce(state: DocumentState, action: Action): DocumentState {
  const update = (id: string, fn: (l: Layer) => Layer): DocumentState => ({ ...state, layers: state.layers.map(l => (l.id === id ? fn(l) : l)) });
  switch (action.type) {
    case 'add': {
      const layer = layerFromPreset(action.preset, state.layers, action.seed);
      return { ...state, layers: [...state.layers, layer], selectedId: layer.id };
    }
    case 'remove': {
      const i = state.layers.findIndex(l => l.id === action.id);
      if (i < 0) return state;
      const layers = state.layers.filter(l => l.id !== action.id);
      const selectedId = state.selectedId === action.id ? (layers[Math.min(i, layers.length - 1)]?.id ?? null) : state.selectedId;
      // A group left empty goes with its last layer.
      const groups = state.groups.filter(g => layers.some(l => l.group === g.id));
      return { ...state, layers, groups: groups.length === state.groups.length ? state.groups : groups, selectedId, tracks: state.tracks.filter(t => t.layerId !== action.id) };
    }
    case 'select':
      return { ...state, selectedId: action.id };
    case 'rename': {
      const name = action.name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
      return name ? update(action.id, l => ({ ...l, name })) : state; // an empty name keeps the old one
    }
    case 'move': {
      const from = state.layers.findIndex(l => l.id === action.id);
      if (from < 0) return state;
      const to = Math.max(0, Math.min(state.layers.length - 1, action.to));
      const regroup = action.group !== undefined && action.group !== state.layers[from]!.group && (action.group === null || state.groups.some(g => g.id === action.group));
      if (to === from && !regroup) return state;
      const layers = [...state.layers];
      const [layer] = layers.splice(from, 1);
      layers.splice(to, 0, regroup ? { ...layer!, group: action.group! } : layer!);
      const tidy = tidyLayers(layers);
      if (tidy.every((l, i) => l === state.layers[i])) return state;
      return { ...state, layers: tidy, groups: state.groups.filter(g => tidy.some(l => l.group === g.id)) };
    }
    case 'restoreSettings': {
      const by = new Map(action.layers.map(l => [l.id, l]));
      if (!state.layers.some(l => by.has(l.id))) return state;
      return { ...state, layers: state.layers.map(l => (by.has(l.id) ? { ...l, seed: by.get(l.id)!.seed, values: { ...by.get(l.id)!.values } } : l)) };
    }
    case 'seeds': {
      if (!state.layers.some(l => l.id in action.seeds)) return state;
      return { ...state, layers: state.layers.map(l => (l.id in action.seeds ? { ...l, seed: action.seeds[l.id]! } : l)) };
    }
    case 'set':
      return update(action.id, l => ({
        ...l,
        ...action.patch,
        opacity: Math.max(0, Math.min(1, action.patch.opacity ?? l.opacity)),
        libraries: action.patch.libraries ? normalizeLibraries(action.patch.libraries) : l.libraries,
      }));
    case 'param': {
      if (isTransformKey(action.key) && typeof action.value === 'number') return reduce(state, { type: 'transform', id: action.id, patch: { [TRANSFORM_KEYS[action.key]]: action.value }, frame: action.frame });
      const layer = state.layers.find(l => l.id === action.id);
      const spec = layer?.params.find(p => p.key === action.key);
      if (!layer || !spec) return state;
      const value = spec.kind === 'number' && typeof action.value === 'number' ? clampNumber(spec, action.value) : action.value;
      const track = findTrack(state, action.id, action.key);
      // Animated: the change becomes a key at the current frame (auto-key, as in After Effects).
      if (track && track.keys.length && action.frame !== undefined) return withTrack(state, setKey(track, action.frame, value));
      return update(action.id, l => ({ ...l, values: { ...l.values, [action.key]: value } }));
    }
    case 'toggleKey': {
      const layer = state.layers.find(l => l.id === action.id);
      // A palette is a whole object, not a value between keys: it is never animated.
      if (!layer || !(isTransformKey(action.key) || layer.params.some(p => p.key === action.key && p.kind !== 'palette'))) return state;
      const track = findTrack(state, action.id, action.key) ?? { layerId: action.id, param: action.key, keys: [] };
      const f = Math.round(action.frame);
      const at = track.keys.find(k => k.frame === f);
      if (at) return withTrack(state, { ...track, keys: track.keys.filter(k => k !== at) });
      // A new key holds what is showing now: the animated value, or the set value on a first key.
      const current = track.keys.length ? undefined : isTransformKey(action.key) ? layer.transform[TRANSFORM_KEYS[action.key]] : layer.values[action.key];
      return withTrack(state, setKey(track, f, current ?? valueOnTrack(layer, track, f)));
    }
    case 'moveKey': {
      const track = findTrack(state, action.id, action.key);
      const key = track?.keys.find(k => k.id === action.keyId);
      if (!track || !key) return state;
      const f = Math.max(0, Math.round(action.frame));
      if (f === key.frame) return state;
      // Landing on another key replaces it: one key per frame.
      const keys = track.keys.filter(k => k.id !== key.id && k.frame !== f).concat({ ...key, frame: f }).sort((a, b) => a.frame - b.frame);
      return withTrack(state, { ...track, keys });
    }
    case 'removeKey': {
      const track = findTrack(state, action.id, action.key);
      if (!track) return state;
      return withTrack(state, { ...track, keys: track.keys.filter(k => k.id !== action.keyId) });
    }
    case 'keyEase': {
      const track = findTrack(state, action.id, action.key);
      if (!track) return state;
      return withTrack(state, { ...track, keys: track.keys.map(k => (k.id === action.keyId ? { ...k, ease: action.ease } : k)) });
    }
    case 'clearTrack': {
      const track = findTrack(state, action.id, action.key);
      if (!track) return state;
      // The value stays where the animation was at its first key, so clearing does not jump.
      const first = track.keys[0]?.value;
      const s2 = { ...state, tracks: state.tracks.filter(t => t !== track) };
      if (isTransformKey(action.key) && typeof first === 'number') return { ...s2, layers: s2.layers.map(l => (l.id === action.id ? { ...l, transform: { ...l.transform, [TRANSFORM_KEYS[action.key as keyof typeof TRANSFORM_KEYS]]: first } } : l)) };
      return first === undefined ? s2 : { ...s2, layers: s2.layers.map(l => (l.id === action.id ? { ...l, values: { ...l.values, [action.key]: first } } : l)) };
    }
    case 'duration':
      return { ...state, duration: Math.max(1, Math.min(MAX_DURATION, Math.round(action.frames))) };
    case 'loop':
      return { ...state, loop: action.loop };
    case 'load':
      return action.state;
    case 'resetParams': {
      // Back to the code's defaults: set values and keyframes both.
      // A node layer keeps its graph: only its exposed parameters go back.
      const next = update(action.id, l => ({ ...l, values: isNodeLayer(l) ? { ...mergeValues(l.params, {}), graph: l.values.graph ?? '' } : mergeValues(l.params, {}) }));
      return { ...next, tracks: next.tracks.filter(t => t.layerId !== action.id || isTransformKey(t.param)) };
    }
    case 'resetTransform': {
      const layer = state.layers.find(l => l.id === action.id);
      if (!layer) return state;
      const tracks = state.tracks.filter(t => t.layerId !== action.id || !isTransformKey(t.param));
      const transform = { ...IDENTITY, anchorX: layer.transform.anchorX, anchorY: layer.transform.anchorY };
      return { ...state, tracks, layers: state.layers.map(l => (l.id === action.id ? { ...l, transform } : l)) };
    }
    case 'draft':
      return update(action.id, l => ({ ...l, draft: action.draft }));
    case 'run': {
      const next = update(action.id, l => {
        const a = analyzeSketch(l.draft);
        if (!a.ok) return { ...l, problem: a.problem }; // keep the running sketch; show the problem
        return { ...l, code: l.draft, runnable: a.runnable, params: a.params, values: mergeValues(a.params, l.values), problem: null, run: l.run + 1 };
      });
      // A parameter the new code no longer declares loses its keys.
      const layer = next.layers.find(l => l.id === action.id);
      const keep = new Set(layer?.params.map(p => p.key));
      return { ...next, tracks: next.tracks.filter(t => t.layerId !== action.id || keep.has(t.param) || isTransformKey(t.param)) };
    }
    case 'restart':
      return update(action.id, l => ({ ...l, run: l.run + 1 }));
    case 'graph': {
      const next = update(action.id, l => {
        if (!isNodeLayer(l)) return l;
        // An exposed input whose node or input is gone stops being a parameter.
        const exposed = action.graph.exposed?.filter(x => exposedTarget(action.graph, x));
        const g: GraphDef = exposed?.length ? { ...action.graph, exposed } : { nodes: action.graph.nodes, edges: action.graph.edges };
        const graph = JSON.stringify(g);
        if (graph === l.values.graph) return l;
        const need = NODES.librariesOf(g).filter(id => !l.libraries.includes(id));
        const libraries = need.length ? normalizeLibraries([...l.libraries, ...need]) : l.libraries;
        if (exposureOf(g) === exposureOf(graphOf(l))) return { ...l, values: { ...l.values, graph }, libraries };
        // The exposed inputs changed: the layer's code declares them as parameters, so write it again.
        const code = nodeLayerCode(g, noiseOf(l.code));
        const a = analyzeSketch(code);
        if (!a.ok) return l;
        return { ...l, code, draft: code, runnable: a.runnable, params: a.params, values: { ...mergeValues(a.params, l.values), graph }, problem: null, libraries };
      });
      const layer = next.layers.find(l => l.id === action.id);
      if (layer === state.layers.find(l => l.id === action.id)) return state;
      const keep = new Set(layer?.params.map(p => p.key));
      return { ...next, tracks: next.tracks.filter(t => t.layerId !== action.id || keep.has(t.param) || isTransformKey(t.param)) };
    }
    case 'artboard':
      return { ...state, artboard: action.size };
    case 'transform': {
      const layer = state.layers.find(l => l.id === action.id);
      if (!layer) return state;
      let next = state;
      const transform = { ...layer.transform };
      for (const [k, v] of Object.entries(action.patch) as [keyof LayerTransform, number][]) {
        if (typeof v !== 'number' || !Number.isFinite(v)) continue;
        const key = `@${k}` as keyof typeof TRANSFORM_KEYS;
        if (!isTransformKey(key)) {
          transform[k] = v; // the anchor is never animated
          continue;
        }
        const value = clampTransform(key, v);
        const track = findTrack(next, action.id, key);
        if (track && track.keys.length && action.frame !== undefined) next = withTrack(next, setKey(track, action.frame, value));
        else transform[k] = value;
      }
      const same = (Object.keys(transform) as (keyof LayerTransform)[]).every(k => transform[k] === layer.transform[k]);
      return same ? next : { ...next, layers: next.layers.map(l => (l.id === action.id ? { ...l, transform } : l)) };
    }
    case 'group': {
      const members = state.layers.filter(l => action.ids.includes(l.id));
      if (!members.length) return state;
      const id = `group-${Date.now().toString(36)}-${(nextId++).toString(36)}`;
      const taken = new Set(state.groups.map(g => g.name));
      let name = action.name?.trim() || 'Group';
      for (let i = 2; taken.has(name); i++) name = `${action.name?.trim() || 'Group'} ${i}`;
      // Members land together where the topmost one was; groups they left that are now empty go.
      const top = Math.max(...members.map(m => state.layers.indexOf(m)));
      const rest = state.layers.filter(l => !action.ids.includes(l.id));
      const at = rest.filter(l => state.layers.indexOf(l) < top).length;
      const moved = members.map(m => ({ ...m, group: id }));
      const layers = tidyLayers([...rest.slice(0, at), ...moved, ...rest.slice(at)]);
      const groups = [...state.groups.filter(g => layers.some(l => l.group === g.id)), { id, name, visible: true, locked: false, opacity: 1, collapsed: false }];
      return { ...state, layers, groups };
    }
    case 'ungroup': {
      if (!state.groups.some(g => g.id === action.group)) return state;
      return { ...state, groups: state.groups.filter(g => g.id !== action.group), layers: state.layers.map(l => (l.group === action.group ? { ...l, group: null } : l)) };
    }
    case 'setGroup': {
      const g = state.groups.find(x => x.id === action.group);
      if (!g) return state;
      const patch = { ...action.patch };
      if (patch.name !== undefined) {
        const name = patch.name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
        if (name) patch.name = name;
        else delete patch.name;
      }
      if (patch.opacity !== undefined) patch.opacity = Math.max(0, Math.min(1, patch.opacity));
      return { ...state, groups: state.groups.map(x => (x.id === action.group ? { ...x, ...patch } : x)) };
    }
    case 'moveToGroup': {
      const layer = state.layers.find(l => l.id === action.id);
      if (!layer || layer.group === action.group || (action.group && !state.groups.some(g => g.id === action.group))) return state;
      const without = state.layers.filter(l => l !== layer);
      const moved = { ...layer, group: action.group };
      let layers: Layer[];
      if (action.group) {
        // On top of the group.
        const last = without.findLastIndex(l => l.group === action.group);
        layers = [...without.slice(0, last + 1), moved, ...without.slice(last + 1)];
      } else {
        // Just above the group it left.
        const last = without.findLastIndex(l => l.group === layer.group);
        layers = [...without.slice(0, last + 1), moved, ...without.slice(last + 1)];
      }
      layers = tidyLayers(layers);
      return { ...state, layers, groups: state.groups.filter(g => layers.some(l => l.group === g.id)) };
    }
  }
}

export function findTrack(state: DocumentState, layerId: string, param: string): Track | undefined {
  return state.tracks.find(t => t.layerId === layerId && t.param === param);
}

function withTrack(state: DocumentState, track: Track): DocumentState {
  const others = state.tracks.filter(t => !(t.layerId === track.layerId && t.param === track.param));
  return { ...state, tracks: track.keys.length ? [...others, track] : others };
}

function valueOnTrack(layer: Layer, track: Track, frame: number): ParamValue {
  const spec = isTransformKey(track.param) ? transformSpec(track.param) : layer.params.find(p => p.key === track.param);
  return spec ? valueAt(track, frame, spec) : (layer.values[track.param] ?? 0);
}

