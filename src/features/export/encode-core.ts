// The export worker's side of an export (1.19): each frame's layer pictures are composed here, then
// written as PNG, GIF or video, so none of that runs on the main thread. The main thread only steps
// the sketch hosts and hands their pictures over (export-client.ts).
import { GIFEncoder, nearestColorIndex, quantize } from 'gifenc';
import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH, QUALITY_MEDIUM, QUALITY_VERY_HIGH, StreamTarget, WebMOutputFormat } from 'mediabunny';
import { compose, type ComposeItem } from '@/lib/compose';
import { RenderCancelled, RenderError } from '@/lib/render-types';
import { checkSupport, formatInfo, GIF_SAMPLES, paletteIndexer, type ExportProgress, type ExportSettings } from './encode';

/** Where the worker writes. A download is built in memory and handed back to be saved by the page. */
export type CoreDestination = { kind: 'file'; handle: FileSystemFileHandle } | { kind: 'folder'; handle: FileSystemDirectoryHandle } | { kind: 'download' };

export interface CoreResult {
  name: string;
  bytes: number;
  frames: number;
  /** A download's file, for the page to save. */
  blob?: Blob;
}

export interface FrameSink {
  /** Composes and writes frame `index`; settles once it is written (the encoder has taken it). */
  frame(items: readonly ComposeItem[], index: number): Promise<void>;
  finish(): Promise<CoreResult>;
  /** Stops and leaves nothing half-made behind. */
  cancel(): Promise<void>;
}

const QUALITY = { medium: QUALITY_MEDIUM, high: QUALITY_HIGH, best: QUALITY_VERY_HIGH };

async function write(handle: FileSystemFileHandle, blob: Blob): Promise<void> {
  const w = await handle.createWritable();
  await w.write(blob);
  await w.close();
}

const removeFile = (dest: CoreDestination) => (dest.kind === 'file' ? (dest.handle as FileSystemFileHandle & { remove?: () => Promise<void> }).remove?.().catch(() => {}) : undefined);

/** Hands a finished single file back: written to its file, or returned for the page to download. */
async function deliver(dest: CoreDestination, blob: Blob, frames: number, name: string): Promise<CoreResult> {
  if (dest.kind === 'file') {
    await write(dest.handle, blob);
    return { name: dest.handle.name, bytes: blob.size, frames };
  }
  if (dest.kind === 'download') return { name, bytes: blob.size, frames, blob };
  throw new RenderError('A single file cannot be saved into a folder.');
}

/**
 * Starts writing one export of `total` frames. `name` is the download's file name.
 * Every byte matches the main-thread export of Phase 0: the same compositing, palette and encoder.
 */
export async function createSink(s: ExportSettings, dest: CoreDestination, total: number, name: string, signal: AbortSignal, onProgress: (p: ExportProgress) => void): Promise<FrameSink> {
  const canvas = new OffscreenCanvas(s.width, s.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new RenderError(`This browser could not make a ${s.width} × ${s.height} canvas. Try a smaller size.`);
  const draw = (items: readonly ComposeItem[]) => {
    compose(ctx, items, s.background, s.artboard);
    for (const it of items) {
      it.bitmap.close();
      it.mask?.bitmap.close();
    }
  };

  if (s.format === 'png') {
    let blob: Blob | null = null;
    return {
      async frame(items) {
        draw(items);
        blob = await canvas.convertToBlob({ type: 'image/png' });
      },
      finish: () => deliver(dest, blob!, 1, name),
      cancel: async () => {},
    };
  }

  if (s.format === 'png-sequence') {
    if (dest.kind !== 'folder') throw new RenderError('A PNG sequence needs a folder.');
    let bytes = 0;
    const digits = Math.max(4, String(total).length);
    return {
      async frame(items, i) {
        draw(items);
        const blob = await canvas.convertToBlob({ type: 'image/png' });
        await write(await dest.handle.getFileHandle(`frame-${String(i + 1).padStart(digits, '0')}.png`, { create: true }), blob);
        bytes += blob.size;
      },
      finish: async () => ({ name: dest.handle.name, bytes, frames: total }),
      cancel: async () => {},
    };
  }

  if (s.format === 'gif') {
    // One palette for every frame, so colours don't flicker from frame to frame. A palette needs to
    // see the frames before any is written, and a second render pass costs nearly a whole export
    // (sketches that build up over time simulate from frame 0 each pass), so frames are rendered once
    // and kept as lossless PNGs, which are small, while every frame lends a sample of its pixels to
    // the palette. Then each PNG is decoded, mapped to the palette and written, in order.
    const stride = 4 * Math.max(1, Math.ceil(total / GIF_SAMPLES)); // about 16 frames' worth of every 4th pixel
    const pngs: Blob[] = [];
    const parts: Uint8ClampedArray[] = [];
    return {
      async frame(items) {
        draw(items);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        const part = new Uint8ClampedArray(Math.ceil(data.length / (stride * 4)) * 4);
        for (let p = 0, j = 0; p < data.length; p += stride * 4, j += 4) part.set(data.subarray(p, p + 4), j);
        parts.push(part);
        pngs.push(await canvas.convertToBlob({ type: 'image/png' }));
      },
      async finish() {
        const gif = GIFEncoder();
        const delay = Math.round(1000 / s.fps);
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
          const c = new OffscreenCanvas(bitmap.width, bitmap.height);
          const g = c.getContext('2d', { willReadFrequently: true })!;
          g.drawImage(bitmap, 0, 0);
          bitmap.close();
          const data = g.getImageData(0, 0, c.width, c.height).data;
          gif.writeFrame(toIndices(data), c.width, c.height, i === 0 ? { palette, delay, repeat: 0 } : { delay });
          pngs[i] = new Blob(); // let the PNG go
          onProgress({ done: i + 1, total, stage: 'colours' });
        }
        gif.finish();
        return deliver(dest, new Blob([gif.bytes() as Uint8Array<ArrayBuffer>], { type: 'image/gif' }), total, name);
      },
      cancel: async () => {},
    };
  }

  // Video: frames are composed on the canvas and encoded as they arrive.
  const problem = await checkSupport(s.format, s.width, s.height, s.quality);
  if (problem) throw new RenderError(problem);
  // With a file to write to, the video streams straight into it, so a long export never has to fit
  // in memory. A download has to be built in memory first.
  const writable = dest.kind === 'file' ? await dest.handle.createWritable() : null;
  const buffer = writable ? null : new BufferTarget();
  const target = writable ? new StreamTarget(writable as unknown as WritableStream, { chunked: true }) : buffer!;
  const output = new Output({ format: s.format === 'mp4' ? new Mp4OutputFormat({ fastStart: writable ? 'reserve' : 'in-memory' }) : new WebMOutputFormat(), target });
  let source: CanvasSource | null = null;
  let started = false;
  return {
    async frame(items, i) {
      draw(items);
      if (!source) {
        source = new CanvasSource(canvas, { codec: s.format === 'mp4' ? 'avc' : 'vp9', quality: QUALITY[s.quality], keyFrameInterval: 2 });
        output.addVideoTrack(source, { frameRate: s.fps, maximumPacketCount: total });
        await output.start();
        started = true;
      }
      await source.add(i / s.fps, 1 / s.fps);
    },
    async finish() {
      await output.finalize();
      if (writable && dest.kind === 'file') return { name: dest.handle.name, bytes: (await dest.handle.getFile()).size, frames: total };
      return deliver(dest, new Blob([buffer!.buffer!], { type: formatInfo(s.format).mime }), total, name);
    },
    async cancel() {
      if (started) await output.cancel().catch(() => {});
      await writable?.abort().catch(() => {});
      // Leave nothing half-made behind (remove() is in Chromium; elsewhere the file stays empty).
      await removeFile(dest);
    },
  };
}
