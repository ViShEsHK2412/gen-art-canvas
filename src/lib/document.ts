import { useSyncExternalStore } from 'react';
import { setKey, valueAt, type Ease, type Track } from './animation';
import { analyzeSketch, clampNumber, mergeValues, type CodeProblem, type ParamSpec, type ParamValue, type ParamValues } from './params';
import { normalizeLibraries } from './libraries';
import type { P5Major, Preset, Runtime } from './presets';
import { exposedTarget, exposureOf, graphOf, isNodeLayer, nodeLayerCode, NODES } from '@/nodes/node-layer';
import type { GraphDef } from '@/nodes/nodes';

export type BlendMode = 'normal' | 'add' | 'screen' | 'multiply' | 'overlay' | 'difference' | 'lighten' | 'darken';
export const BLEND_MODES: ReadonlyArray<{ value: BlendMode; label: string }> = [
  { value: 'normal', label: 'Normal' },
  { value: 'add', label: 'Add' },
  { value: 'screen', label: 'Screen' },
  { value: 'multiply', label: 'Multiply' },
  { value: 'overlay', label: 'Overlay' },
  { value: 'difference', label: 'Difference' },
  { value: 'lighten', label: 'Lighten' },
  { value: 'darken', label: 'Darken' },
];

export interface Layer {
  id: string;
  name: string;
  runtime: Runtime;
  /** Which p5 runs a p5 layer. Ignored for canvas layers. */
  p5: P5Major;
  /** Add-on library ids (src/lib/libraries.json), loaded before the code in registry order. */
  libraries: string[];
  /** The code that is running. */
  code: string;
  /** What the code panel holds; differs from `code` until Run. */
  draft: string;
  /** Code with `export` removed, ready for the worker. */
  runnable: string;
  params: ParamSpec[];
  values: ParamValues;
  /** The draft's syntax or params problem from the last Run; the running code stays as it was. */
  problem: CodeProblem | null;
  seed: number;
  visible: boolean;
  locked: boolean;
  opacity: number;
  blend: BlendMode;
  /** Bumped by Restart so the same code gets a fresh run. */
  run: number;
}

/** 'auto' follows the bottom layer's canvas size, so a 400 × 400 sketch gets a 400 × 400 artboard. */
export type Artboard = 'auto' | { width: number; height: number };

export interface DocumentState {
  layers: Layer[]; // bottom to top
  selectedId: string | null;
  artboard: Artboard;
  /** Keyframe tracks, one per animated parameter. */
  tracks: Track[];
  /** Length of the timeline in frames (at 60 fps). */
  duration: number;
  /** At the end: loop back to the start, or stop. */
  loop: boolean;
}

export const DEFAULT_DURATION = 600; // 10 s
export const MAX_DURATION = 60 * 60 * 10; // 10 min

export function emptyDocument(): DocumentState {
  return { layers: [], selectedId: null, artboard: 'auto', tracks: [], duration: DEFAULT_DURATION, loop: true };
}

let nextId = 1;
const newId = () => `layer-${Date.now().toString(36)}-${(nextId++).toString(36)}`;
export const randomSeed = () => Math.floor(Math.random() * 100_000);

function uniqueName(name: string, layers: Layer[]): string {
  const taken = new Set(layers.map(l => l.name));
  if (!taken.has(name)) return name;
  for (let i = 2; ; i++) if (!taken.has(`${name} ${i}`)) return `${name} ${i}`;
}

/**
 * A new layer. Code that does not parse still becomes a layer (pasted code often needs a fix): it
 * gets no runnable code, so nothing starts, and the problem shows in the code panel until Run.
 */
export function layerFromPreset(preset: Preset, layers: Layer[], seed = randomSeed()): Layer {
  const a = analyzeSketch(preset.code);
  return {
    id: newId(),
    name: uniqueName(preset.name, layers),
    runtime: preset.runtime,
    p5: preset.p5 ?? '2',
    libraries: normalizeLibraries(preset.libraries),
    code: preset.code,
    draft: preset.code,
    runnable: a.ok ? a.runnable : '',
    params: a.ok ? a.params : [],
    values: a.ok ? mergeValues(a.params, {}) : {},
    problem: a.ok ? null : a.problem,
    seed,
    visible: true,
    locked: false,
    opacity: 1,
    blend: 'normal',
    run: 0,
  };
}

export type Action =
  | { type: 'add'; preset: Preset }
  | { type: 'remove'; id: string }
  | { type: 'select'; id: string | null }
  | { type: 'rename'; id: string; name: string }
  | { type: 'move'; id: string; to: number }
  | { type: 'set'; id: string; patch: Partial<Pick<Layer, 'visible' | 'locked' | 'opacity' | 'blend' | 'seed' | 'p5' | 'libraries'>> }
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
      const layer = layerFromPreset(action.preset, state.layers);
      return { ...state, layers: [...state.layers, layer], selectedId: layer.id };
    }
    case 'remove': {
      const i = state.layers.findIndex(l => l.id === action.id);
      if (i < 0) return state;
      const layers = state.layers.filter(l => l.id !== action.id);
      const selectedId = state.selectedId === action.id ? (layers[Math.min(i, layers.length - 1)]?.id ?? null) : state.selectedId;
      return { ...state, layers, selectedId, tracks: state.tracks.filter(t => t.layerId !== action.id) };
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
      if (to === from) return state;
      const layers = [...state.layers];
      const [layer] = layers.splice(from, 1);
      layers.splice(to, 0, layer!);
      return { ...state, layers };
    }
    case 'set':
      return update(action.id, l => ({
        ...l,
        ...action.patch,
        opacity: Math.max(0, Math.min(1, action.patch.opacity ?? l.opacity)),
        libraries: action.patch.libraries ? normalizeLibraries(action.patch.libraries) : l.libraries,
      }));
    case 'param': {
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
      if (!layer || !layer.params.some(p => p.key === action.key)) return state;
      const track = findTrack(state, action.id, action.key) ?? { layerId: action.id, param: action.key, keys: [] };
      const f = Math.round(action.frame);
      const at = track.keys.find(k => k.frame === f);
      if (at) return withTrack(state, { ...track, keys: track.keys.filter(k => k !== at) });
      // A new key holds what is showing now: the animated value, or the set value on a first key.
      const current = track.keys.length ? undefined : layer.values[action.key];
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
      return { ...next, tracks: next.tracks.filter(t => t.layerId !== action.id) };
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
      return { ...next, tracks: next.tracks.filter(t => t.layerId !== action.id || keep.has(t.param)) };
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
        const code = nodeLayerCode(g);
        const a = analyzeSketch(code);
        if (!a.ok) return l;
        return { ...l, code, draft: code, runnable: a.runnable, params: a.params, values: { ...mergeValues(a.params, l.values), graph }, problem: null, libraries };
      });
      const layer = next.layers.find(l => l.id === action.id);
      if (layer === state.layers.find(l => l.id === action.id)) return state;
      const keep = new Set(layer?.params.map(p => p.key));
      return { ...next, tracks: next.tracks.filter(t => t.layerId !== action.id || keep.has(t.param)) };
    }
    case 'artboard':
      return { ...state, artboard: action.size };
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
  const spec = layer.params.find(p => p.key === track.param);
  return spec ? valueAt(track, frame, spec) : (layer.values[track.param] ?? 0);
}

export interface HistoryState {
  canUndo: boolean;
  canRedo: boolean;
  /** Bumped on every change that is saved with the project (not selection or code drafts). */
  revision: number;
}

export interface DocumentStore {
  getState(): DocumentState;
  subscribe(fn: () => void): () => void;
  dispatch(action: Action): void;
  undo(): void;
  redo(): void;
  getHistory(): HistoryState;
}

/** Actions that are not steps in the undo history. */
const NOT_HISTORY = new Set<Action['type']>(['select', 'draft', 'restart']);
const MERGE_MS = 600;
const MAX_HISTORY = 200;

/** Continuous gestures (a slider drag, a key drag, typing a name) merge into one undo step. */
function mergeKey(a: Action): string | null {
  switch (a.type) {
    case 'param':
      return `param:${a.id}:${a.key}`;
    case 'graph':
      return a.merge ? `graph:${a.id}:${a.merge}` : null;
    case 'set':
      return `set:${a.id}:${Object.keys(a.patch).sort().join(',')}`;
    case 'moveKey':
      return `moveKey:${a.keyId}`;
    case 'duration':
      return 'duration';
    default:
      return null;
  }
}

export function createDocumentStore(initial: DocumentState): DocumentStore {
  let state = initial;
  let past: DocumentState[] = [];
  let future: DocumentState[] = [];
  let lastMerge: { key: string; at: number } | null = null;
  let revision = 0;
  let history: HistoryState = { canUndo: false, canRedo: false, revision };
  const listeners = new Set<() => void>();
  const emit = () => {
    history = { canUndo: past.length > 0, canRedo: future.length > 0, revision };
    for (const fn of listeners) fn();
  };
  // Undo restores content, never the selection the user has since made, unless that layer is gone.
  const keepSelection = (s: DocumentState): DocumentState =>
    s.layers.some(l => l.id === state.selectedId) ? { ...s, selectedId: state.selectedId } : s;

  return {
    getState: () => state,
    getHistory: () => history,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    dispatch(action) {
      const next = reduce(state, action);
      if (next === state) return;
      if (action.type === 'load') {
        past = [];
        future = [];
        lastMerge = null;
      } else if (!NOT_HISTORY.has(action.type)) {
        const key = mergeKey(action);
        const now = performance.now();
        const merging = key !== null && lastMerge?.key === key && now - lastMerge.at < MERGE_MS;
        if (!merging) {
          past = [...past.slice(-(MAX_HISTORY - 1)), state];
          future = [];
        }
        lastMerge = key ? { key, at: now } : null;
        revision++;
      }
      state = next;
      emit();
    },
    undo() {
      const prev = past.at(-1);
      if (!prev) return;
      past = past.slice(0, -1);
      future = [state, ...future];
      state = keepSelection(prev);
      lastMerge = null;
      revision++;
      emit();
    },
    redo() {
      const next = future[0];
      if (!next) return;
      future = future.slice(1);
      past = [...past, state];
      state = keepSelection(next);
      lastMerge = null;
      revision++;
      emit();
    },
  };
}

export function useDocument(store: DocumentStore): DocumentState {
  return useSyncExternalStore(store.subscribe, store.getState);
}

export function useHistory(store: DocumentStore): HistoryState {
  return useSyncExternalStore(store.subscribe, store.getHistory);
}
