// What the main thread and the evaluator worker say to each other (1.14). One batched call per frame
// through comlink; bitmaps and typed arrays travel with Comlink.transfer, never copied.
import type { Patch } from 'immer';
import type { BlendMode, DocumentV2, Id } from '@/features/document/types';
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
  /**
   * Run pictures the client still holds (`runId`s): one of these the worker does not draw again, it
   * answers with no bitmap. Dragging one Shape on L redrew and re-uploaded all 51 runs every frame.
   */
  have?: string[];
}

/** A run picture's identity: its members and versions, the world rect it covers, and its scale. */
export const runId = (key: string, rect: Rect, scale: number) => `${key}@${rect.x},${rect.y},${rect.w},${rect.h}x${scale}`;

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
  /** Null: the client said it holds this picture (`EvalRequest.have`). */
  bitmap: ImageBitmap | null;
}

export interface LiveObject {
  id: Id;
  geometry: PackedGeometry;
  style: CompiledItem[];
  placement: Placement;
  /** The placement as a matrix [a, b, c, d, tx, ty], for the live layer. */
  matrix: [number, number, number, number, number, number];
  /** The object's blend: an item that blends normally takes it, as in the settled drawing. */
  blend: BlendMode;
}

export interface EvalResult {
  gen: number;
  docVersion: number;
  frame: number;
  superseded?: true;
  runs: RunPicture[];
  live: LiveObject[];
  /** [objIndex, x0, y0, x1, y1] × n: objIndex counts the drawn objects, bottom to top. A culled object gives its last known bounds. */
  bounds: Float32Array;
  /** The drawn objects bounds refers to, bottom to top. */
  order: Id[];
  /** Drawn objects left out of this frame because they are off-screen (2.5): computed at most to their geometry. */
  culled: number;
  /** The objects evaluated for this frame, each with its times in `timings`. */
  timed: Id[];
  /**
   * Milliseconds per object, packed: `timed[i]` took geometry `timings[3i]`, style `[3i + 1]`, raster
   * `[3i + 2]`. One typed array posts in 0.05 ms; 2,000 small objects took 1.5 ms on every answer.
   */
  timings: Float32Array;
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
