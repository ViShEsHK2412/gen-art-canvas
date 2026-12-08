import type { Background } from './compose';
import type { DocumentState, Layer } from './document';

export type RenderDocument = Pick<DocumentState, 'layers' | 'tracks'>;

/** A problem that stops a render, written for the person reading the dialog. */
export class RenderError extends Error {}

export class RenderCancelled extends Error {
  constructor() {
    super('Export cancelled.');
  }
}

/** Layers that appear in a render: visible, with code that runs, bottom to top. */
export function renderLayers(doc: RenderDocument): Layer[] {
  return doc.layers.filter(l => l.visible && l.opacity > 0 && l.runnable);
}

export interface RenderOptions {
  doc: RenderDocument;
  /** Output size in pixels. */
  width: number;
  height: number;
  /** Pixels per sketch unit for the sketches themselves (1, 2 or 4). */
  density: number;
  background: Background;
  /** Document frames to render, ascending. */
  frames: readonly number[];
  signal: AbortSignal;
  /** Called with the composed picture for each frame; awaited, so encoders can apply backpressure. */
  onFrame: (canvas: OffscreenCanvas, index: number) => Promise<void> | void;
}

/** Renders document frames offline, separate from the preview (provided by the sketch host). */
export type RenderFrames = (opts: RenderOptions) => Promise<void>;

export interface SvgRenderOptions {
  doc: RenderDocument;
  /** Artboard size, in sketch units. */
  width: number;
  height: number;
  background: Background;
  /** The document frame to record. */
  frame: number;
  signal: AbortSignal;
}

export interface SvgRender {
  svg: string;
  /** Shapes in the file. */
  shapes: number;
  /** What could not be drawn as vectors, per layer, such as "Grain: images and other canvases". */
  notes: string[];
}

/** Records one frame as SVG (provided by the sketch host). */
export type RenderSvg = (opts: SvgRenderOptions) => Promise<SvgRender>;
