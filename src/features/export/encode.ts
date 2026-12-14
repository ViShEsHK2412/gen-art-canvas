import type { Quality } from 'mediabunny';
import type { Background } from '@/lib/compose';
import { RenderCancelled, RenderError, type RenderDocument, type RenderFrames } from '@/lib/render-types';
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

/** Loads the encoders (mediabunny for video, gifenc) ahead of an export, so it starts at once. */
export const preloadEncoders = () => Promise.all([media(), import('gifenc')]);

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

/** Renders and encodes one export. Rejects with ExportCancelled when the signal aborts. */
export async function runExport(renderFrames: RenderFrames, doc: RenderDocument, s: ExportSettings, dest: Destination, signal: AbortSignal, onProgress: (p: ExportProgress) => void): Promise<ExportResult> {
  const frames = s.format === 'png' ? [s.from] : sampleFrames(s.from, s.to, s.fps);
  const total = frames.length;
  const render = (onFrame: (c: OffscreenCanvas, i: number) => Promise<void> | void) =>
    renderFrames({
      doc,
      width: s.width,
      height: s.height,
      artboard: s.artboard,
      density: s.density,
      background: s.background,
      frames,
      signal,
      onFrame: async (c, i) => {
        await onFrame(c, i);
        onProgress({ done: i + 1, total });
      },
    });
  onProgress({ done: 0, total });

  if (s.format === 'png') {
    let blob: Blob | null = null;
    await render(async c => {
      blob = await c.convertToBlob({ type: 'image/png' });
    });
    const name = await save(dest, blob!);
    return { name, bytes: (blob as Blob | null)?.size ?? 0, frames: 1 };
  }

  if (s.format === 'png-sequence') {
    if (dest.kind !== 'folder') throw new RenderError('A PNG sequence needs a folder.');
    let bytes = 0;
    const digits = Math.max(4, String(total).length);
    await render(async (c, i) => {
      const blob = await c.convertToBlob({ type: 'image/png' });
      const file = await dest.handle.getFileHandle(`frame-${String(i + 1).padStart(digits, '0')}.png`, { create: true });
      const w = await file.createWritable();
      await w.write(blob);
      await w.close();
      bytes += blob.size;
    });
    return { name: dest.handle.name, bytes, frames: total };
  }

  if (s.format === 'gif') {
    const { GIFEncoder, nearestColorIndex, quantize } = await import('gifenc');
    const gif = GIFEncoder();
    const delay = Math.round(1000 / s.fps);
    // One palette for every frame, so colours don't flicker from frame to frame. A palette needs to
    // see the frames before any is written, and a second render pass costs nearly a whole export
    // (sketches that build up over time simulate from frame 0 each pass), so frames are rendered once
    // and kept as lossless PNGs, which are small, while every frame lends a sample of its pixels to
    // the palette. Then each PNG is decoded, mapped to the palette and written, in order.
    const stride = 4 * Math.max(1, Math.ceil(total / GIF_SAMPLES)); // about 16 frames' worth of every 4th pixel
    const pngs: Blob[] = [];
    const parts: Uint8ClampedArray[] = [];
    await render(async c => {
      const data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
      const part = new Uint8ClampedArray(Math.ceil(data.length / (stride * 4)) * 4);
      for (let p = 0, j = 0; p < data.length; p += stride * 4, j += 4) part.set(data.subarray(p, p + 4), j);
      parts.push(part);
      pngs.push(await c.convertToBlob({ type: 'image/png' }));
    });
    const sample = new Uint8ClampedArray(parts.reduce((n, p) => n + p.length, 0));
    parts.reduce((at, p) => (sample.set(p, at), at + p.length), 0);
    const palette = quantize(sample, 256);
    const toIndices = paletteIndexer(palette, nearestColorIndex);
    // The palette goes with the first frame only: it becomes the global colour table, and later
    // frames, written without one, have no local table.
    onProgress({ done: 0, total, stage: 'colours' });
    for (let i = 0; i < pngs.length; i++) {
      if (signal.aborted) throw new RenderCancelled();
      const bitmap = await createImageBitmap(pngs[i]!, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      gif.writeFrame(toIndices(data), canvas.width, canvas.height, i === 0 ? { palette, delay, repeat: 0 } : { delay });
      pngs[i] = new Blob(); // let the PNG go
      onProgress({ done: i + 1, total, stage: 'colours' });
    }
    gif.finish();
    const blob = new Blob([gif.bytes() as Uint8Array<ArrayBuffer>], { type: 'image/gif' });
    const name = await save(dest, blob);
    return { name, bytes: blob.size, frames: total };
  }

  // Video: frames are composed on a canvas and encoded as they arrive.
  const problem = await checkSupport(s.format, s.width, s.height, s.quality);
  if (problem) throw new RenderError(problem);
  const { BufferTarget, CanvasSource, Mp4OutputFormat, Output, StreamTarget, WebMOutputFormat } = await media();
  const q = await quality(s.quality);
  type Source = InstanceType<typeof CanvasSource>;
  // With a file to write to, the video streams straight into it, so a long export never has to fit
  // in memory. A download has to be built in memory first.
  const writable = dest.kind === 'file' ? await dest.handle.createWritable() : null;
  const buffer = writable ? null : new BufferTarget();
  const target = writable ? new StreamTarget(writable as unknown as WritableStream, { chunked: true }) : buffer!;
  const output = new Output({ format: s.format === 'mp4' ? new Mp4OutputFormat({ fastStart: writable ? 'reserve' : 'in-memory' }) : new WebMOutputFormat(), target });
  let source: Source | null = null;
  let started = false;
  try {
    await render(async (c, i) => {
      if (!source) {
        source = new CanvasSource(c, { codec: s.format === 'mp4' ? 'avc' : 'vp9', quality: q, keyFrameInterval: 2 });
        output.addVideoTrack(source, { frameRate: s.fps, maximumPacketCount: total });
        await output.start();
        started = true;
      }
      await source.add(i / s.fps, 1 / s.fps);
    });
    await output.finalize();
  } catch (err) {
    if (started) await output.cancel().catch(() => {});
    await writable?.abort().catch(() => {});
    // Leave nothing half-made behind (remove() is in Chromium; elsewhere the file stays empty).
    if (dest.kind === 'file') await (dest.handle as FileSystemFileHandle & { remove?: () => Promise<void> }).remove?.().catch(() => {});
    throw err;
  }
  if (writable && dest.kind === 'file') {
    const file = await dest.handle.getFile();
    return { name: dest.handle.name, bytes: file.size, frames: total };
  }
  const blob = new Blob([buffer!.buffer!], { type: formatInfo(s.format).mime });
  const name = await save(dest, blob);
  return { name, bytes: blob.size, frames: total };
}
