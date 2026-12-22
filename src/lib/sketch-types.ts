/** Shared sketch types. Lowest layer: imported by components, features and app alike. */

export type SketchPhase = 'load' | 'setup' | 'draw';

export type SketchProblem =
  | { kind: 'error'; phase: SketchPhase; name: string; message: string; line?: number; column?: number }
  | { kind: 'hung'; phase: 'setup' | 'draw'; afterMs: number };

/** One layer's sketch, as its host sees it. */
export type HostStatus = { kind: 'booting' } | { kind: 'ready' } | SketchProblem;

/** The shared clock. */
export interface TransportState {
  playing: boolean;
  /** The frame every in-step layer has reached. */
  frame: number;
  /** Frames advanced in the last second. */
  fps: number;
}

/** What the UI shows for a layer: the host's status, with `ready` split by the transport into paused or running. */
export type SketchStatus =
  | { kind: 'empty' }
  | { kind: 'booting' }
  | { kind: 'running'; fps: number }
  | { kind: 'paused' }
  | SketchProblem;

export function sketchStatus(host: HostStatus | null, transport: TransportState): SketchStatus {
  if (!host) return { kind: 'empty' };
  if (host.kind !== 'ready') return host;
  return transport.playing ? { kind: 'running', fps: transport.fps } : { kind: 'paused' };
}

export interface FrameInfo {
  /** Frames advanced. */
  frame: number;
  /** Document time in ms. */
  timeMs: number;
  /** The sketch's size in its own units; the bitmap is this times the host's density (1.16). */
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

/** The document's fixed frame rate: every layer steps 1/60 s per frame. */
export const FPS = 60;
