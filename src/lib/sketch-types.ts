/** Shared sketch types. Lowest layer: imported by components, features and app alike. */

export type SketchPhase = 'load' | 'setup' | 'draw';

/** Every state a running sketch can be in. The UI renders exactly these. */
export type SketchStatus =
  | { kind: 'empty' }
  | { kind: 'booting' }
  | { kind: 'running'; fps: number }
  | { kind: 'paused' }
  | { kind: 'error'; phase: SketchPhase; name: string; message: string; line?: number; column?: number }
  | { kind: 'hung'; phase: 'setup' | 'draw'; afterMs: number };

export interface FrameInfo {
  /** Our frame index: how many frames the host has advanced. */
  frame: number;
  /** Document time in ms. */
  timeMs: number;
  width: number;
  height: number;
}

export type FrameListener = (bitmap: ImageBitmap, info: FrameInfo) => void;

export interface FrameSource {
  /** Called for every new picture. The listener owns the bitmap and must close it. */
  subscribe(listener: FrameListener): () => void;
}

export interface TickSource {
  onTick(fn: (info: FrameInfo) => void): () => void;
}
