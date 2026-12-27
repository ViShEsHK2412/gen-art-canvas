import type { Background, ComposeItem } from './compose';
import { stackOf, type DocumentState, type Layer, type StackItem } from './document';

export type RenderDocument = Pick<DocumentState, 'layers' | 'tracks'> & Partial<Pick<DocumentState, 'groups'>>;

/** A problem that stops a render, written for the person reading the dialog. */
export class RenderError extends Error {}

export class RenderCancelled extends Error {
  constructor() {
    super('Export cancelled.');
  }
}

/** Layers that appear in a render, bottom to top, with what masks them. Group visibility and opacity apply. */
export function renderStack(doc: RenderDocument): StackItem[] {
  return stackOf({ layers: doc.layers, groups: doc.groups ?? [] });
}

/** Every layer a render runs: the drawn ones and the masks they use, bottom to top. */
export function renderLayers(doc: RenderDocument): Layer[] {
  const stack = renderStack(doc);
  const used = new Set(stack.flatMap(s => (s.mask ? [s.layer.id, s.mask.layer.id] : [s.layer.id])));
  return doc.layers.filter(l => used.has(l.id));
}

export interface RenderOptions {
  doc: RenderDocument;
  /** Output size in pixels. */
  width: number;
  height: number;
  /** The artboard, in sketch units (default: the output size). */
  artboard?: { width: number; height: number };
  /** Pixels per sketch unit for the sketches themselves (1, 2 or 4). */
  density: number;
  background: Background;
  /** Document frames to render, ascending. */
  frames: readonly number[];
  signal: AbortSignal;
  /** Called with the composed picture for each frame; awaited, so encoders can apply backpressure. */
  onFrame?: (canvas: OffscreenCanvas, index: number) => Promise<void> | void;
  /**
   * Instead of `onFrame`: called with each frame's layer pictures, bottom to top, uncomposed. The
   * pictures are the callee's from then on (to transfer to the export worker, then close).
   */
  onLayers?: (items: ComposeItem[], index: number, ids: string[]) => Promise<void> | void;
  /** Vector objects are drawn elsewhere (the export worker): a stack with no sketch layers is fine. */
  shapes?: boolean;
}

/** Renders document frames offline, separate from the preview (provided by the sketch host). */
export type RenderFrames = (opts: RenderOptions) => Promise<void>;

/** What the SVG document writer (2.18) needs: the v2 document and each sketch layer's placed markup. */
export interface SvgDocumentRequest {
  /** The v2 document behind the view (`sourceDocument`). */
  doc: object;
  frame: number;
  width: number;
  height: number;
  background: Background;
  /** Each sketch layer's placed markup, by object id. */
  sketches: Record<string, string>;
  /** <defs> content that markup refers to (masks, filters). */
  defs: string[];
}

/** Writes the whole document SVG (the svg feature's worker; the app passes it in). */
export type WriteSvgDocument = (request: SvgDocumentRequest, signal?: AbortSignal) => Promise<{ svg: string; elements: number; notes: string[] }>;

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
