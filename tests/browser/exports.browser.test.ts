import { describe, expect, it } from 'vitest';
import { layerFromPreset } from '@/lib/document';
import { PRESETS } from '@/lib/presets';
import type { RenderDocument } from '@/lib/render-types';
import { renderFrames } from '@/features/sketch-host/render-frames';
import { renderSvg } from '@/features/sketch-host/render-svg';
import { hashPixels } from '@/test/helpers';
import { checkSupport, runExport, type ExportFormat, type ExportSettings } from '@/features/export/encode';

// The starter document: the first preset at the starter seed, exported at 256 × 256.
const SIZE = 256;
const starter = (): RenderDocument => ({ layers: [layerFromPreset(PRESETS[0]!, [], 4127)], tracks: [] });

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

async function directFrame(frame: number): Promise<Uint8ClampedArray> {
  let data: Uint8ClampedArray | null = null;
  await renderFrames({
    doc: starter(),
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

const run = (format: ExportFormat, dest: Parameters<typeof runExport>[3], to = 0) => runExport(renderFrames, starter(), settings(format, to), dest, new AbortController().signal, () => {});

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
    const { svg } = await renderSvg({ doc: starter(), width: SIZE, height: SIZE, background: 'black', frame: 0, signal: new AbortController().signal });
    const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml');
    expect(parsed.querySelector('parsererror')).toBeNull();
    expect(parsed.documentElement.getAttribute('viewBox')).toBe(`0 0 ${SIZE} ${SIZE}`);
  });

  it('SVG: refuses a PixiJS layer with the existing message', async () => {
    const pixi = PRESETS.find(p => p.runtime === 'pixi')!;
    const doc: RenderDocument = { layers: [layerFromPreset(pixi, [], 1)], tracks: [] };
    await expect(renderSvg({ doc, width: SIZE, height: SIZE, background: 'black', frame: 0, signal: new AbortController().signal })).rejects.toThrow('drawn with WebGL');
  });
});
