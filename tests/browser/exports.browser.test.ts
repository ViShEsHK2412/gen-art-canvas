import { describe, expect, it } from 'vitest';
import { layerFromPreset } from '@/lib/document';
import { PRESETS } from '@/lib/presets';
import { RenderCancelled, type RenderDocument } from '@/lib/render-types';
import { renderFrames } from '@/features/sketch-host/render-frames';
import { renderSvg } from '@/features/sketch-host/render-svg';
import { writeDocumentSvg as write } from '@/features/svg/svg-client';
import { hashPixels } from '@/test/helpers';
import { checkSupport, type ExportFormat, type ExportSettings } from '@/features/export/encode';
import { runExport } from '@/features/export/export-client';

// The starter document: the first preset at the starter seed, exported at 256 × 256.
const SIZE = 256;
const starter = (): RenderDocument => ({ layers: [layerFromPreset(PRESETS[0]!, [], 4127)], tracks: [] });
/** Offset rings with its dashes marching: a loop where most of the picture stays still. */
const marching = (): RenderDocument => {
  const l = layerFromPreset(PRESETS.find(p => p.id === 'geo-offset-rings')!, [], 4127);
  return { layers: [{ ...l, values: { ...l.values, march: true } }], tracks: [] };
};

/** Whether a GIF has a global colour table, and for each image whether it has a local one. */
function gifTables(bytes: Uint8Array): { global: boolean; local: boolean[] } {
  const global = (bytes[10]! & 0x80) !== 0;
  let at = 13 + (global ? 3 * 2 ** ((bytes[10]! & 7) + 1) : 0);
  const skipBlocks = () => {
    while (bytes[at]! !== 0) at += bytes[at]! + 1;
    at++;
  };
  const local: boolean[] = [];
  while (at < bytes.length && bytes[at] !== 0x3b) {
    if (bytes[at] === 0x21) {
      at += 2; // extension introducer and label
      skipBlocks();
    } else if (bytes[at] === 0x2c) {
      const packed = bytes[at + 9]!;
      local.push((packed & 0x80) !== 0);
      at += 10 + ((packed & 0x80) !== 0 ? 3 * 2 ** ((packed & 7) + 1) : 0);
      at++; // LZW minimum code size
      skipBlocks();
    } else throw new Error(`unexpected GIF block 0x${bytes[at]!.toString(16)} at ${at}`);
  }
  return { global, local };
}

async function decodedFrames(file: File): Promise<Uint8ClampedArray[]> {
  const decoder = new ImageDecoder({ data: file.stream(), type: 'image/gif' });
  await decoder.tracks.ready;
  await decoder.completed;
  const out: Uint8ClampedArray[] = [];
  for (let i = 0; i < decoder.tracks.selectedTrack!.frameCount; i++) {
    const { image } = await decoder.decode({ frameIndex: i });
    const ctx = new OffscreenCanvas(image.displayWidth, image.displayHeight).getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(image, 0, 0);
    image.close();
    out.push(ctx.getImageData(0, 0, SIZE, SIZE).data);
  }
  return out;
}

const settings = (format: ExportFormat, to = 0): ExportSettings => ({
  format,
  width: SIZE,
  height: SIZE,
  density: 1,
  background: 'black',
  from: 0,
  to,
  fps: format === 'gif' ? 20 : 30,
  quality: 'medium',
});

async function opfsFile(name: string): Promise<FileSystemFileHandle> {
  const root = await navigator.storage.getDirectory();
  return root.getFileHandle(name, { create: true });
}

async function pixelsOf(blob: Blob): Promise<Uint8ClampedArray> {
  const bitmap = await createImageBitmap(blob);
  const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  return ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
}

async function directFrame(frame: number, doc = starter()): Promise<Uint8ClampedArray> {
  let data: Uint8ClampedArray | null = null;
  await renderFrames({
    doc,
    width: SIZE,
    height: SIZE,
    density: 1,
    background: 'black',
    frames: [frame],
    signal: new AbortController().signal,
    onFrame: c => {
      data = c.getContext('2d')!.getImageData(0, 0, SIZE, SIZE).data;
    },
  });
  return data!;
}

const run = (format: ExportFormat, dest: Parameters<typeof runExport>[3], to = 0, doc = starter()) => runExport(renderFrames, doc, settings(format, to), dest, new AbortController().signal, () => {});

describe('exports (real workers, real encoders)', { timeout: 60_000 }, () => {
  it('PNG: a valid 256 × 256 picture, the same pixels as the renderer', async () => {
    const handle = await opfsFile('test.png');
    const result = await run('png', { kind: 'file', handle });
    const file = await handle.getFile();
    expect(result.frames).toBe(1);
    expect(new Uint8Array(await file.slice(0, 8).arrayBuffer())).toEqual(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]));
    const bitmap = await createImageBitmap(file);
    expect([bitmap.width, bitmap.height]).toEqual([SIZE, SIZE]);
    expect(hashPixels(await pixelsOf(file))).toBe(hashPixels(await directFrame(0)));
  });

  it('PNG sequence: one file per frame, numbered in order', async () => {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry('seq', { recursive: true }).catch(() => {});
    const folder = await root.getDirectoryHandle('seq', { create: true });
    const result = await run('png-sequence', { kind: 'folder', handle: folder }, 8);
    const names: string[] = [];
    for await (const name of (folder as FileSystemDirectoryHandle & { keys(): AsyncIterable<string> }).keys()) names.push(name);
    expect(result.frames).toBe(5); // 30 fps over frames 0–8: 0, 2, 4, 6, 8
    expect(names.sort()).toEqual(['frame-0001.png', 'frame-0002.png', 'frame-0003.png', 'frame-0004.png', 'frame-0005.png']);
  });

  it('GIF: the right number of frames, at 20 fps', async () => {
    const handle = await opfsFile('test.gif');
    const result = await run('gif', { kind: 'file', handle }, 30);
    const decoder = new ImageDecoder({ data: (await handle.getFile()).stream(), type: 'image/gif' });
    await decoder.tracks.ready;
    await decoder.completed; // frameCount grows while the file is read
    const track = decoder.tracks.selectedTrack!;
    expect(result.frames).toBe(11); // frames 0, 3, … 30
    expect(track.frameCount).toBe(11);
    const first = await decoder.decode({ frameIndex: 0 });
    expect(first.image.duration).toBe(50_000); // 50 ms in microseconds
    expect([first.image.displayWidth, first.image.displayHeight]).toEqual([SIZE, SIZE]);
  });

  it('GIF: one palette for every frame, a global colour table and no local ones', async () => {
    const handle = await opfsFile('palette.gif');
    await run('gif', { kind: 'file', handle }, 30, marching());
    const tables = gifTables(new Uint8Array(await (await handle.getFile()).arrayBuffer()));
    expect(tables.global).toBe(true);
    expect(tables.local).toEqual(Array(11).fill(false));
  });

  it('GIF: no flicker, where two source frames match the GIF frames match too', async () => {
    const handle = await opfsFile('flicker.gif');
    await run('gif', { kind: 'file', handle }, 30, marching());
    const gif = await decodedFrames(await handle.getFile());
    // GIF frames 0, 5 and 10 are document frames 0, 15 and 30.
    const [a, b, c] = await Promise.all([0, 15, 30].map(f => directFrame(f, marching())));
    let same = 0;
    for (const [i, j, x, y] of [[0, 5, a!, b!], [5, 10, b!, c!]] as const) {
      expect(x, 'the fixture moves').not.toEqual(y);
      for (let p = 0; p < x.length; p += 4) {
        if (x[p] !== y[p] || x[p + 1] !== y[p + 1] || x[p + 2] !== y[p + 2]) continue;
        same++;
        expect([gif[i]![p], gif[i]![p + 1], gif[i]![p + 2]], `pixel ${p / 4}`).toEqual([gif[j]![p], gif[j]![p + 1], gif[j]![p + 2]]);
      }
    }
    expect(same, 'most of the fixture stays still').toBeGreaterThan(SIZE * SIZE);
  });

  it('GIF: past 16 frames, every frame is written in order', async () => {
    const handle = await opfsFile('long.gif');
    const result = await run('gif', { kind: 'file', handle }, 60, marching());
    const bytes = new Uint8Array(await (await handle.getFile()).arrayBuffer());
    expect(result.frames).toBe(21);
    expect(gifTables(bytes).local).toEqual(Array(21).fill(false));
    const gif = await decodedFrames(await handle.getFile());
    const source: Uint8ClampedArray[] = [];
    await renderFrames({ doc: marching(), width: SIZE, height: SIZE, density: 1, background: 'black', frames: Array.from({ length: 21 }, (_, i) => i * 3), signal: new AbortController().signal, onFrame: c => void source.push(c.getContext('2d')!.getImageData(0, 0, SIZE, SIZE).data) });
    const distance = (x: Uint8ClampedArray, y: Uint8ClampedArray) => {
      let d = 0;
      for (let p = 0; p < x.length; p += 4) d += Math.abs(x[p]! - y[p]!) + Math.abs(x[p + 1]! - y[p + 1]!) + Math.abs(x[p + 2]! - y[p + 2]!);
      return d;
    };
    // Each GIF frame is nearest its own source frame.
    for (let i = 0; i < 21; i++) {
      const ds = source.map(x => distance(gif[i]!, x));
      expect(ds.indexOf(Math.min(...ds)), `GIF frame ${i}`).toBe(i);
    }
  });


  it('cancel: stops both sides, removes the partial video, and the next export still works', async ({ skip }) => {
    const problem = await checkSupport('webm', SIZE, SIZE, 'medium');
    if (problem) skip(`codec missing in this browser: ${problem}`);
    const root = await navigator.storage.getDirectory();
    const handle = await opfsFile('cancelled.webm');
    const ctrl = new AbortController();
    const done: number[] = [];
    const exporting = runExport(renderFrames, starter(), settings('webm', 118), { kind: 'file', handle }, ctrl.signal, p => {
      done.push(p.done);
      if (p.done === 10) ctrl.abort();
    });
    await expect(exporting).rejects.toBeInstanceOf(RenderCancelled);
    expect(Math.max(...done), 'it stopped soon after the cancel').toBeLessThan(20);
    const names: string[] = [];
    for await (const name of (root as FileSystemDirectoryHandle & { keys(): AsyncIterable<string> }).keys()) names.push(name);
    expect(names, 'the partial file is removed').not.toContain('cancelled.webm');
    const again = await opfsFile('after-cancel.png');
    expect((await run('png', { kind: 'file', handle: again })).frames).toBe(1);
  });

  for (const format of ['mp4', 'webm'] as const) {
    it(`${format}: decodes with the right size and frame count`, async ({ skip }) => {
      const problem = await checkSupport(format, SIZE, SIZE, 'medium');
      // Allowed only for a missing codec, with the reason recorded in the report.
      if (problem) skip(`codec missing in this browser: ${problem}`);
      const handle = await opfsFile(`test.${format}`);
      const result = await run(format, { kind: 'file', handle }, 58);
      const { Input, BlobSource, ALL_FORMATS } = await import('mediabunny');
      const input = new Input({ source: new BlobSource(await handle.getFile()), formats: ALL_FORMATS });
      const track = (await input.getPrimaryVideoTrack())!;
      expect(result.frames).toBe(30);
      expect([track.displayWidth, track.displayHeight]).toEqual([SIZE, SIZE]);
      const stats = await track.computePacketStats();
      expect(stats.packetCount).toBe(30);
      expect(await input.computeDuration()).toBeCloseTo(1, 1);
    });
  }

  it('SVG: parses, with the artboard as its viewBox', async () => {
    const { svg } = await renderSvg({ doc: starter(), write, width: SIZE, height: SIZE, background: 'black', frame: 0, signal: new AbortController().signal });
    const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml');
    expect(parsed.querySelector('parsererror')).toBeNull();
    expect(parsed.documentElement.getAttribute('viewBox')).toBe(`0 0 ${SIZE} ${SIZE}`);
  });

  it('SVG: a PixiJS layer is saved as its picture (D-2h)', async () => {
    const pixi = PRESETS.find(p => p.runtime === 'pixi')!;
    const doc: RenderDocument = { layers: [layerFromPreset(pixi, [], 1)], tracks: [] };
    const r = await renderSvg({ doc, write, width: SIZE, height: SIZE, background: 'black', frame: 0, signal: new AbortController().signal });
    const parsed = new DOMParser().parseFromString(r.svg, 'image/svg+xml');
    expect(parsed.querySelector('parsererror')).toBeNull();
    expect(parsed.querySelector('image')?.getAttribute('href')).toMatch(/^data:image\/png;base64,/);
    expect(r.notes).toContain('1 sketch layer exported as an image');
  });
});
