// The panels' view-model types (1.21): the document as layers in groups one level deep, with their
// keys as tracks. Built from Document v2 by src/features/document/views.ts; here so components,
// which sit below the features, can name them.
import type { Track } from './animation';
import type { BlendMode } from './document';
import type { CodeProblem, ParamSpec, ParamValues } from './params';
import type { P5Major, Runtime } from './presets';
import type { LayerTransform, MaskMode } from './transform';

/** A sketch or a generator as a row: its fields with the animated ones at their set values. */
export interface LayerView {
  id: string;
  name: string;
  runtime: Runtime;
  /** Which p5 runs a p5 layer (a generator: '2'). */
  p5: P5Major;
  libraries: string[];
  /** The code that runs (a generator's: its template). */
  code: string;
  /** What the code panel holds; differs from `code` until Run. */
  draft: string;
  /** The code ready for the worker; '' when it does not parse. */
  runnable: string;
  params: ParamSpec[];
  /** The declared params' set values; a generator's graph as JSON. */
  values: ParamValues;
  problem: CodeProblem | null;
  seed: number;
  visible: boolean;
  locked: boolean;
  opacity: number;
  blend: BlendMode;
  /** Bumped by Restart. */
  run: number;
  transform: LayerTransform;
  mask: MaskMode;
  /** Its top-level group, or null. */
  group: string | null;
}

/** A top-level group as a folder in the layer list. */
export interface GroupView {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  collapsed: boolean;
}

/** The document as the panels see it. */
export interface DocView {
  /** Bottom to top. */
  layers: LayerView[];
  groups: GroupView[];
  /** The primary selected object (the last picked), or null. */
  selectedId: string | null;
  /** Every selected object, in pick order (2.8). */
  selection: readonly string[];
  artboard: 'auto' | { width: number; height: number };
  tracks: Track[];
  duration: number;
  loop: boolean;
}
