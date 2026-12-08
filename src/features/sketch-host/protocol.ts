import type { SketchPhase } from '@/lib/sketch-types';

/** Messages between the app (host) and a sketch worker. Data only: no functions, no DOM. */

export interface InitMessage {
  type: 'init';
  /** URL of the unmodified guest library, served from /vendor. */
  libraryUrl: string;
  code: string;
  seed: number;
  /** Document time step per frame, in ms. Fixed, so runs are deterministic. */
  frameMs: number;
}

export interface StepMessage {
  type: 'step';
  /** How many frames to advance before sending one picture back. */
  frames: number;
}

export type HostToWorker = InitMessage | StepMessage;


export interface ReadyMessage {
  type: 'ready';
  width: number;
  height: number;
}

export interface FrameMessage {
  type: 'frame';
  bitmap: ImageBitmap;
  /** p5's own counter; not assumed equal to our frame index (p5 1.x and 2.x differ). */
  frameCount: number;
  millis: number;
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
