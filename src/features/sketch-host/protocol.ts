import type { NodeInfo, NodeReport } from '@/nodes/nodes';
import type { ParamValues } from '@/lib/params';
import type { Runtime } from '@/lib/presets';
import type { SketchPhase } from '@/lib/sketch-types';

/** Messages between the app (host) and a sketch worker. Data only: no functions, no DOM. */

export interface InitMessage {
  type: 'init';
  runtime: Runtime;
  /** URL of the unmodified guest library, served from /vendor. Only for the p5 runtime. */
  libraryUrl: string;
  /** Add-on libraries, loaded in order after p5 and before the code. */
  addonUrls?: string[];
  /** Code with `export` removed (see analyzeSketch), line numbers unchanged. */
  code: string;
  params: ParamValues;
  seed: number;
  /** Document time step per frame, in ms. Fixed, so runs are deterministic. */
  frameMs: number;
  /** Pixels per canvas unit: 2 renders a 1080 sketch at 2160 for export. Default 1. */
  density?: number;
  /** Where 2D canvases draw (see raster.ts). Default 'gpu'. */
  raster?: 'gpu' | 'cpu';
  /** Where geo.js and nodes.js are (src/geo/urls.ts): fetched and run as the globals `geo` and `nodes`. */
  geoUrls?: readonly string[];
  /** URL of FastNoiseLite's source (/vendor), fetched the first time geo.fnl or node noise needs it. */
  noiseUrl?: string;
  /** Record drawing as SVG (export only). */
  record?: boolean;
}

/** Sent to a spare worker before it is needed: loads the guest library so a later init starts fast. */
export interface PreloadMessage {
  type: 'preload';
  libraryUrl: string;
}

export interface StepMessage {
  type: 'step';
  /** How many frames to advance before answering. */
  frames: number;
  /** Send the picture with the answer. Off for catch-up batches, whose pictures are not the frame being looked at. */
  picture: boolean;
  /** Animated parameters: the values for each of those frames, applied just before it draws. */
  params?: ParamValues[];
}

/** New parameter values, applied in place to the sketch's `params` object. */
export interface ParamsMessage {
  type: 'params';
  params: ParamValues;
}

/**
 * Draw the current frame again with new values, as it was drawn the first time: same time, same
 * frameCount, same random sequence. Exact for sketches that repaint every frame; a preview for ones
 * that accumulate (the host replays those in the background).
 */
export interface RedrawMessage {
  type: 'redraw';
  params: ParamValues;
}

/** Asks for the recording so far as SVG (only when init had record: true). */
export interface SvgRequest {
  type: 'svg';
}

/** Tests only: lose the sketch's WebGL context, as a GPU reset would (WEBGL_lose_context). */
export interface LoseContextMessage {
  type: 'loseContext';
}

export type HostToWorker = PreloadMessage | InitMessage | StepMessage | ParamsMessage | RedrawMessage | SvgRequest | LoseContextMessage;

export interface ReadyMessage {
  type: 'ready';
  width: number;
  height: number;
}

export interface FrameMessage {
  type: 'frame';
  /** Absent when the step asked for no picture. */
  bitmap?: ImageBitmap;
  width: number;
  height: number;
  /** Real milliseconds the sketch's own code took per frame drawn for this message (absent: none drawn). */
  codeMs?: number;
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

/** Sent during a long batch: a frame finished, so the sketch is slow, not stuck. */
export interface ProgressMessage {
  type: 'progress';
}

export interface SvgMessage {
  type: 'svg';
  /** Null when the sketch has no recordable 2D canvas. */
  svg: string | null;
  /** What could not be drawn as vectors, such as "images and other canvases". */
  notes: string[];
  /** The element limit was reached; later shapes are missing. */
  truncated: boolean;
}

export type { NodeInfo, NodeReport };

/** A node layer's results changed. */
export interface NodesMessage {
  type: 'nodes';
  info: NodeInfo;
  report: NodeReport;
}

/** Lines the sketch printed with console.log, info, warn or error since the last message. */
export interface LogMessage {
  type: 'log';
  lines: LogLine[];
  /** Lines left out because the sketch printed more than the limit per second. */
  dropped: number;
}

export interface LogLine {
  level: 'log' | 'warn' | 'error';
  text: string;
  /** The Code node that printed it, by name, when one did. */
  source?: string;
  frame: number;
}

/** The sketch's WebGL context was lost (the GPU reset, or the browser took it back): run it again. */
export interface ContextLostMessage {
  type: 'contextLost';
}

export type WorkerToHost = ReadyMessage | FrameMessage | ErrorMessage | ProgressMessage | SvgMessage | NodesMessage | LogMessage | ContextLostMessage;
