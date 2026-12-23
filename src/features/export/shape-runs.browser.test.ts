// The export's Shapes (1.21), drawn as the export worker draws them. The order check: the same
// document with its objects listed in another order exports the same pixels, byte for byte.
import { describe, expect, it } from 'vitest';
import { fromProject } from '@/features/document/project-v2';
import type { DocumentV2 } from '@/features/document/types';
import { shuffled } from '@/features/evaluator/core';
import sDoc from '../../../tests/fixtures/reference-docs/s.json';
import mDoc from '../../../tests/fixtures/reference-docs/m.json';
import { ShapeRuns } from './shape-runs';

const same = (a: Uint8ClampedArray, b: Uint8ClampedArray) => a.length === b.length && a.every((v, i) => v === b[i]);
const noCode = () => Promise.reject(new Error('inline'));

async function pixelsOf(doc: DocumentV2, frame: number, scale: number): Promise<{ order: string[]; below: string[]; px: Uint8ClampedArray[] }> {
  const { runs, order } = await new ShapeRuns(doc).at(frame, doc.artboard as { width: number; height: number }, scale);
  const px = runs.map(r => {
    const b = r.item.bitmap;
    const c = new OffscreenCanvas(b.width, b.height).getContext('2d')!;
    c.drawImage(b, 0, 0);
    b.close();
    return c.getImageData(0, 0, c.canvas.width, c.canvas.height).data;
  });
  return { order, below: runs.map(r => r.below), px };
}

/** The document with its objects map written in another order (the drawing order is the tree's). */
const reordered = (doc: DocumentV2, seed: number): DocumentV2 => ({ ...doc, objects: Object.fromEntries(shuffled(Object.entries(doc.objects), seed)) });

describe('the export draws Shapes the same whatever order the file lists them in', () => {
  for (const [name, raw] of [['S', sDoc], ['M', mDoc]] as const) {
    it(`${name}: 3 orders, frames 0 and 37, byte-identical runs`, { timeout: 120_000 }, async () => {
      const { doc } = await fromProject(raw, noCode);
      const scale = 0.5; // half size: the whole of M's artboard stays quick
      for (const frame of [0, 37]) {
        const base = await pixelsOf(doc, frame, scale);
        expect(base.px.length, `${name} has runs`).toBeGreaterThan(0);
        for (let seed = 1; seed <= 3; seed++) {
          const got = await pixelsOf(reordered(doc, seed), frame, scale);
          expect(got.order, `${name} order, seed ${seed}`).toEqual(base.order);
          expect(got.below).toEqual(base.below);
          got.px.forEach((p, i) => expect(same(p, base.px[i]!), `${name} run ${i} frame ${frame} seed ${seed}`).toBe(true));
        }
      }
    });
  }
});
