// The v1 document model (DocumentState): what v1 project files hold. The v1 reader
// (project-file.ts, then migrate.ts) builds it; the app runs on Document v2 (src/features/document).
// Also the drawing-order and editing helpers the panels use on their view models.
import type { Track } from './animation';
import { analyzeSketch, mergeValues, type CodeProblem, type ParamSpec, type ParamValues } from './params';
import { normalizeLibraries } from './libraries';
import type { P5Major, Preset, Runtime } from './presets';
import { IDENTITY, type LayerTransform, type MaskMode } from './transform';

export type BlendMode = 'normal' | 'add' | 'screen' | 'multiply' | 'overlay' | 'difference' | 'lighten' | 'darken' | 'color-dodge' | 'color-burn' | 'hard-light' | 'soft-light' | 'exclusion';
export const BLEND_MODES: ReadonlyArray<{ value: BlendMode; label: string }> = [
  { value: 'normal', label: 'Normal' },
  { value: 'add', label: 'Add' },
  { value: 'screen', label: 'Screen' },
  { value: 'multiply', label: 'Multiply' },
  { value: 'overlay', label: 'Overlay' },
  { value: 'difference', label: 'Difference' },
  { value: 'lighten', label: 'Lighten' },
  { value: 'darken', label: 'Darken' },
  { value: 'color-dodge', label: 'Colour dodge' },
  { value: 'color-burn', label: 'Colour burn' },
  { value: 'hard-light', label: 'Hard light' },
  { value: 'soft-light', label: 'Soft light' },
  { value: 'exclusion', label: 'Exclusion' },
];

/**
 * The 12 a style item offers (D-2e): the separable modes, in the usual order. Add stays readable in old
 * files (shown as legacy); hue, saturation, colour and luminosity join in Phase 6.
 */
export const STYLE_BLENDS: ReadonlyArray<{ value: BlendMode; label: string }> = (
  ['normal', 'darken', 'multiply', 'color-burn', 'lighten', 'screen', 'color-dodge', 'overlay', 'soft-light', 'hard-light', 'difference', 'exclusion'] as const
).map(v => BLEND_MODES.find(b => b.value === v)!);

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
  /** Where it sits on the artboard. Keyframed through the @x, @y, @scale and @rotation tracks. */
  transform: LayerTransform;
  /** Set, the layer is not drawn: it masks the layer directly below. */
  mask: MaskMode;
  /** The group it belongs to, or null. A group's layers are always next to each other. */
  group: string | null;
}

/** A folder in the layer list. It hides, locks and fades its layers together. */
export interface LayerGroup {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  /** Folded in the layer list. */
  collapsed: boolean;
}

/** 'auto' follows the bottom layer's canvas size, so a 400 × 400 sketch gets a 400 × 400 artboard. */
export type Artboard = 'auto' | { width: number; height: number };

export interface DocumentState {
  layers: Layer[]; // bottom to top
  groups: LayerGroup[];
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
  return { layers: [], groups: [], selectedId: null, artboard: 'auto', tracks: [], duration: DEFAULT_DURATION, loop: true };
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
    transform: IDENTITY,
    mask: 'off',
    group: null,
  };
}

/**
 * Keeps each group's layers next to each other: a layer moved into the middle of another group, or a
 * group split by a move, is gathered back to where the group's topmost layer is.
 */
export function tidyLayers(layers: Layer[]): Layer[] {
  const out: Layer[] = [];
  const done = new Set<string>();
  // Walk top down so a group lands where its topmost layer is.
  for (let i = layers.length - 1; i >= 0; i--) {
    const l = layers[i]!;
    if (!l.group) {
      out.push(l);
      continue;
    }
    if (done.has(l.group)) continue;
    done.add(l.group);
    for (let j = i; j >= 0; j--) if (layers[j]!.group === l.group) out.push(layers[j]!);
  }
  out.reverse();
  return out.every((l, i) => l === layers[i]) ? layers : out;
}

/** What draws, bottom to top: visible layers with their group's visibility and opacity applied. */
export interface StackItem<L = Layer> {
  layer: L;
  /** Layer opacity × group opacity. */
  opacity: number;
  /** The layer that masks this one, and how. */
  mask: { layer: L; inverted: boolean } | null;
}

/** What drawing order needs from a layer (panels pass a slimmer view of it than the whole layer). */
export type StackLayer = Pick<Layer, 'id' | 'visible' | 'opacity' | 'mask' | 'group'> & { runnable: unknown };

/**
 * The layers that draw, bottom to top. A mask layer is not drawn itself: it masks the layer directly
 * below it (in the same group), while it is visible. Hidden groups hide their layers.
 */
export function stackOf<L extends StackLayer = Layer>(doc: { layers: readonly L[]; groups: readonly LayerGroup[] }, runs: (l: L) => boolean = l => !!l.runnable): StackItem<L>[] {
  const groups = new Map((doc.groups ?? []).map(g => [g.id, g]));
  const shown = (l: L) => {
    const g = l.group ? groups.get(l.group) : undefined;
    return l.visible && (!g || g.visible) && runs(l);
  };
  const out: StackItem<L>[] = [];
  doc.layers.forEach((l, i) => {
    if (l.mask !== 'off' || !shown(l)) return;
    const g = l.group ? groups.get(l.group) : undefined;
    const opacity = l.opacity * (g ? g.opacity : 1);
    if (opacity <= 0) return;
    const above = doc.layers[i + 1];
    const mask = above && above.mask !== 'off' && above.group === l.group && shown(above) ? { layer: above, inverted: above.mask === 'inverted' } : null;
    out.push({ layer: l, opacity, mask });
  });
  return out;
}

/** Whether a layer can be edited: unlocked, and not in a locked group. */
export function editable(doc: { groups: readonly LayerGroup[] }, l: Pick<Layer, 'locked' | 'group'>): boolean {
  return !l.locked && !doc.groups.some(g => g.id === l.group && g.locked);
}
