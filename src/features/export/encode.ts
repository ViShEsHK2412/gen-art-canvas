import type { Quality } from 'mediabunny';
import type { Background } from '@/lib/compose';
import { RenderError } from '@/lib/render-types';
import { FPS } from '@/lib/sketch-types';

export type ExportFormat = 'mp4' | 'webm' | 'gif' | 'png' | 'png-sequence' | 'svg' | 'html';
export type VideoQuality = 'medium' | 'high' | 'best';

export const FORMATS: ReadonlyArray<{ value: ExportFormat; label: string; ext: string; mime: string }> = [
  { value: 'mp4', label: 'MP4 video (H.264)', ext: 'mp4', mime: 'video/mp4' },
  { value: 'webm', label: 'WebM video (VP9)', ext: 'webm', mime: 'video/webm' },
  { value: 'gif', label: 'GIF', ext: 'gif', mime: 'image/gif' },
  { value: 'png', label: 'PNG image (one frame)', ext: 'png', mime: 'image/png' },
  { value: 'png-sequence', label: 'PNG sequence (a folder of frames)', ext: 'png', mime: 'image/png' },
  { value: 'svg', label: 'SVG (vectors, one frame)', ext: 'svg', mime: 'image/svg+xml' },
  { value: 'html', label: 'Web page (HTML)', ext: 'html', mime: 'text/html' },
];

/** Frame rates that divide the document's 60, so every exported frame is a real document frame. */
export const RATES: Record<'video' | 'gif', readonly number[]> = { video: [60, 30], gif: [20, 10] };

// The encoders load on first use, so they cost nothing until something is exported.
const media = () => import('mediabunny');
const quality = async (q: VideoQuality): Promise<Quality> => {
  const m = await media();
  return { medium: m.QUALITY_MEDIUM, high: m.QUALITY_HIGH, best: m.QUALITY_VERY_HIGH }[q];
};

/**
 * Loads mediabunny ahead of an export, for the dialog's codec check. The encoders themselves run in
 * the export worker (export-client.ts), which is made on the first export.
 */
export const preloadEncoders = () => media();

export const isVideo = (f: ExportFormat) => f === 'mp4' || f === 'webm';
/** Formats rendered frame by frame (not one frame, an SVG or the live web page). */
export const isAnimated = (f: ExportFormat) => f !== 'png' && f !== 'svg' && f !== 'html';
export const formatInfo = (f: ExportFormat) => FORMATS.find(x => x.value === f)!;

/** Document frames sampled at `fps` from `from` to `to` (inclusive, in document frames). */
export function sampleFrames(from: number, to: number, fps: number): number[] {
  const step = Math.max(1, Math.round(FPS / fps));
  const out: number[] = [];
  for (let f = from; f <= to; f += step) out.push(f);
  return out;
}

/** Whether this browser can encode the format at that size; the reason when it cannot. */
export async function checkSupport(format: ExportFormat, width: number, height: number, q: VideoQuality): Promise<string | null> {
  if (!isVideo(format)) return null;
  if (typeof VideoEncoder === 'undefined') return 'This browser cannot encode video (it has no WebCodecs). Use Chrome or Edge, or export a PNG sequence.';
  const codec = format === 'mp4' ? 'avc' : 'vp9';
  const { canEncodeVideo } = await media();
  const ok = await canEncodeVideo(codec, { width, height, quality: await quality(q) }).catch(() => false);
  if (ok) return null;
  return `This browser cannot encode ${format === 'mp4' ? 'H.264' : 'VP9'} at ${width} × ${height}.${format === 'mp4' ? ' Try a smaller size or WebM.' : ' Try a smaller size.'}`;
}

/** Where an export is written. A file handle comes from the save picker; without one the file downloads. */
export type Destination = { kind: 'file'; handle: FileSystemFileHandle } | { kind: 'folder'; handle: FileSystemDirectoryHandle } | { kind: 'download'; name: string };

export interface ExportSettings {
  format: ExportFormat;
  width: number;
  height: number;
  /** The artboard, in sketch units: where layers are placed before scaling to the output. */
  artboard?: { width: number; height: number };
  density: number;
  background: Background;
  /** Document frames, inclusive. A PNG uses only `from`. */
  from: number;
  to: number;
  fps: number;
  quality: VideoQuality;
}

export interface ExportProgress {
  done: number;
  total: number;
  /** 'colours': a GIF's second stage, writing the rendered frames in its one palette. */
  stage?: 'colours';
}

/** How many frames' worth of pixels a GIF samples to choose its palette. */
export const GIF_SAMPLES = 16;

/**
 * Maps pixels to their nearest palette entry, the same entry for the same colour in every frame.
 * gifenc's applyPalette caches by bins of nearby colours, keyed by whichever colour in a bin a frame
 * meets first, so one colour can map differently in two frames, which flickers. Here each bin (6 bits
 * a channel) maps by its centre colour, once, for every frame: the same answer whatever comes first.
 */
export function paletteIndexer(palette: readonly (readonly number[])[], nearest: (colors: number[][], pixel: number[]) => number): (rgba: Uint8ClampedArray) => Uint8Array {
  const colors = palette.map(c => [...c]);
  const bins = new Int16Array(1 << 18).fill(-1);
  return rgba => {
    const out = new Uint8Array(rgba.length / 4);
    for (let i = 0, p = 0; p < rgba.length; i++, p += 4) {
      const key = ((rgba[p]! >> 2) << 12) | ((rgba[p + 1]! >> 2) << 6) | (rgba[p + 2]! >> 2);
      let idx = bins[key]!;
      if (idx < 0) bins[key] = idx = nearest(colors, [(rgba[p]! & 0xfc) | 2, (rgba[p + 1]! & 0xfc) | 2, (rgba[p + 2]! & 0xfc) | 2]);
      out[i] = idx;
    }
    return out;
  };
}

export interface ExportResult {
  /** File or folder name, for the confirmation. */
  name: string;
  bytes: number;
  frames: number;
  /** SVG only: shapes in the file, and what could not be saved as vectors. */
  shapes?: number;
  notes?: string[];
}

export async function save(dest: Destination, blob: Blob): Promise<string> {
  if (dest.kind === 'file') {
    const w = await dest.handle.createWritable();
    await w.write(blob);
    await w.close();
    return dest.handle.name;
  }
  if (dest.kind === 'download') {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = dest.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return dest.name;
  }
  throw new RenderError('A single file cannot be saved into a folder.');
}
