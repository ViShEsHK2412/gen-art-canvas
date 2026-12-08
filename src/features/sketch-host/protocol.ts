import type { ParamValues } from '@/lib/params';
import type { Runtime } from '@/lib/presets';
import type { SketchPhase } from '@/lib/sketch-types';

/** Messages between the app (host) and a sketch worker. Data only: no functions, no DOM. */

export interface InitMessage {
  type: 'init';
  runtime: Runtime;
  /** URL of the unmodified guest library, served from /vendor. Only for the p5 runtime. */
  libraryUrl: string;
  /** Code with `export` removed (see analyzeSketch), line numbers unchanged. */
  code: string;
  params: ParamValues;
  seed: number;
  /** Document time step per frame, in ms. Fixed, so runs are deterministic. */
  frameMs: number;
  /** Pixels per canvas unit: 2 renders a 1080 sketch at 2160 for export. Default 1. */
  density?: number;
}

export interface StepMessage {
  type: 'step';
  /** How many frames to advance before sending one picture back. */
  frames: number;
  /** Animated parameters: the values for each of those frames, applied just before it draws. */
  params?: ParamValues[];
}

/** New parameter values, applied in place to the sketch's `params` object. */
export interface ParamsMessage {
  type: 'params';
  params: ParamValues;
}

/** Draw the current frame again without advancing time (shows a parameter change while paused). */
export interface RefreshMessage {
  type: 'refresh';
}

export type HostToWorker = InitMessage | StepMessage | ParamsMessage | RefreshMessage;

export interface ReadyMessage {
  type: 'ready';
  width: number;
  height: number;
}

export interface FrameMessage {
  type: 'frame';
  bitmap: ImageBitmap;
  width: number;
  height: number;
}

export interface ErrorMessage {
  type: 'error';
  phase: SketchPhase;
  name: string;
  message: string;
  /** 1-based line in the user's sketch, when the engine reports one. */
  line?: number;
  column?: number;
}

export type WorkerToHost = ReadyMessage | FrameMessage | ErrorMessage;
