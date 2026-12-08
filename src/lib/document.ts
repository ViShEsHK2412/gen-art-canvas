import { useSyncExternalStore } from 'react';
import { analyzeSketch, clampNumber, mergeValues, type CodeProblem, type ParamSpec, type ParamValue, type ParamValues } from './params';
import type { P5Major, Preset, Runtime } from './presets';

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
  | { type: 'set'; id: string; patch: Partial<Pick<Layer, 'visible' | 'locked' | 'opacity' | 'blend' | 'seed' | 'p5'>> }
  | { type: 'artboard'; size: Artboard }
  | { type: 'param'; id: string; key: string; value: ParamValue }
  | { type: 'resetParams'; id: string }
  | { type: 'draft'; id: string; draft: string }
  | { type: 'run'; id: string }
  | { type: 'restart'; id: string };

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
      return { ...state, layers, selectedId };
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
      return update(action.id, l => ({ ...l, ...action.patch, opacity: Math.max(0, Math.min(1, action.patch.opacity ?? l.opacity)) }));
    case 'param':
      return update(action.id, l => {
        const spec = l.params.find(p => p.key === action.key);
        if (!spec) return l;
        const value = spec.kind === 'number' && typeof action.value === 'number' ? clampNumber(spec, action.value) : action.value;
        return { ...l, values: { ...l.values, [action.key]: value } };
      });
    case 'resetParams':
      return update(action.id, l => ({ ...l, values: mergeValues(l.params, {}) }));
    case 'draft':
      return update(action.id, l => ({ ...l, draft: action.draft }));
    case 'run':
      return update(action.id, l => {
        const a = analyzeSketch(l.draft);
        if (!a.ok) return { ...l, problem: a.problem }; // keep the running sketch; show the problem
        return { ...l, code: l.draft, runnable: a.runnable, params: a.params, values: mergeValues(a.params, l.values), problem: null, run: l.run + 1 };
      });
    case 'restart':
      return update(action.id, l => ({ ...l, run: l.run + 1 }));
    case 'artboard':
      return { ...state, artboard: action.size };
  }
}

export interface DocumentStore {
  getState(): DocumentState;
  subscribe(fn: () => void): () => void;
  dispatch(action: Action): void;
}

export function createDocumentStore(initial: DocumentState): DocumentStore {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    dispatch(action) {
      const next = reduce(state, action);
      if (next === state) return;
      state = next;
      for (const fn of listeners) fn();
    },
  };
}

export function useDocument(store: DocumentStore): DocumentState {
  return useSyncExternalStore(store.subscribe, store.getState);
}
