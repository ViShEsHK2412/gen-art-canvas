import pixelmatch from 'pixelmatch';
import { describe, expect, it } from 'vitest';
import { commands } from 'vitest/browser';
import { renderFrames } from '@/features/sketch-host/render-frames';
import { emptyDocument, layerFromPreset } from '@/lib/document';
import { PRESET_SEED, PRESETS } from '@/lib/presets';
import { REBUILT_PRESETS } from '../rebuilt-presets';

/**
 * Each rebuilt preset's frame 0 (at the seed it is added with) against its stored golden, at 540 px.
 * A missing golden is written and the test fails, so a new one is looked at before it is committed;
 * VITE_UPDATE_GOLDENS=1 rewrites them all (give the reason in the commit).
 */
const UPDATE = import.meta.env.VITE_UPDATE_GOLDENS === '1';
const DIR = 'tests/fixtures/presets';
const SIZE = 540;

async function frame0(id: string): Promise<ImageData> {
  const preset = PRESETS.find(p => p.id === id)!;
  const layer = layerFromPreset(preset, [], PRESET_SEED);
  let img: ImageData | null = null;
  await renderFrames({
    doc: { ...emptyDocument(), layers: [layer] },
    width: SIZE,
    height: SIZE,
    artboard: { width: 1080, height: 1080 },
    density: 1,
    background: 'black',
    frames: [0],
    signal: new AbortController().signal,
    onFrame: c => void (img = c.getContext('2d')!.getImageData(0, 0, SIZE, SIZE)),
  });
  return img!;
}

async function toPng(img: ImageData): Promise<string> {
  const c = new OffscreenCanvas(img.width, img.height);
  c.getContext('2d')!.putImageData(img, 0, 0);
  const bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

async function fromPng(b64: string): Promise<ImageData> {
  const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/png' }));
  const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
}

describe('rebuilt presets match their goldens', () => {
  for (const id of REBUILT_PRESETS) {
    it(id, { timeout: 120_000 }, async () => {
      const now = await frame0(id);
      const file = `${DIR}/${id}.png`;
      const stored = UPDATE ? null : await commands.readFile(file, 'base64').catch(() => null);
      if (!stored) {
        await commands.writeFile(file, await toPng(now), 'base64');
        expect(UPDATE, `${id}: no golden yet, so one was written to ${file}. Look at it, then run again.`).toBe(true);
        return;
      }
      const golden = await fromPng(stored);
      expect([now.width, now.height]).toEqual([golden.width, golden.height]);
      expect(pixelmatch(now.data, golden.data, undefined, now.width, now.height, { threshold: 0 }), `${id} frame 0`).toBe(0);
    });
  }
});
