// What the main thread and the evaluator worker say to each other (1.14). One batched call per frame
// through comlink; bitmaps and typed arrays travel with Comlink.transfer, never copied.
import type { Patch } from 'immer';
import type { DocumentV2, Id } from '@/features/document/types';
import type { PatchEvent } from '@/features/document/store';
import type { PackedGeometry } from '@/features/geometry/pack';
import type { CompiledItem } from '@/features/style/compile';

/** A world rect by origin and size, in artboard units. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Quality = 'draft' | 'final';

export interface EvalRequest {
  gen: number;
  docVersion: number;
  frame: number;
  quality: Quality;
  /** The world rect on screen, and how many device pixels one unit takes (zoom × dpr × density). */
  view: { rect: Rect; zoom: number; dpr: number; density: number };
  /** Hole-punched: left out of the settled art, their geometry returned to draw live. */
  live: Id[];
  previews: Id[];
}

/** Where an object sits: what the placed stage resolved. */
export interface Placement {
  x: number;
  y: number;
  scale: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  /** The turning point, in the object's own units. */
  anchor: [number, number];
  opacity: number;
}

export interface RunPicture {
  /** The run's members and their versions: the same key is the same picture at the same scale. */
  key: string;
  below: Id;
  above: Id;
  rect: Rect;
  scale: number;
  bitmap: ImageBitmap;
}

export interface LiveObject {
  id: Id;
  geometry: PackedGeometry;
  style: CompiledItem[];
  placement: Placement;
  /** The placement as a matrix [a, b, c, d, tx, ty], for the live layer. */
  matrix: [number, number, number, number, number, number];
}

export interface EvalResult {
  gen: number;
  docVersion: number;
  frame: number;
  superseded?: true;
  runs: RunPicture[];
  live: LiveObject[];
  /** [objIndex, x0, y0, x1, y1] × n: objIndex counts the drawn objects, bottom to top. */
  bounds: Float32Array;
  /** The drawn objects bounds refers to, bottom to top. */
  order: Id[];
  timings: Record<Id, { geometry: number; style: number; raster: number }>;
  errors: Record<Id, string>;
}

export interface EvaluatorApi {
  open(snap: DocumentV2, o: { docVersion: number; shuffle?: number }): Promise<void>;
  /** The store's patch events since the last call, in order. */
  patch(b: PatchEvent[]): void;
  /** A tiny note: evaluations older than `gen` stop at their next checkpoint. */
  supersede(gen: number): void;
  evaluate(r: EvalRequest): Promise<EvalResult>;
}

export type { Patch };
