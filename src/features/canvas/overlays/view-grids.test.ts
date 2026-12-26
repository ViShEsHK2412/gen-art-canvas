import { describe, expect, it } from 'vitest';
import type { Graphics } from 'pixi.js';
import { drawPixelGrid } from './pixel-grid';
import { safeBoxes } from './safe-areas';
import { tracks } from './layout-grid';
import type { GridsDraw } from './view-grids';

/** Records each rect drawn, in device px. */
function fake(dpr: number) {
  const rects: number[][] = [];
  const g = { rect: (x: number, y: number, w: number, h: number) => (rects.push([x * dpr, y * dpr, w * dpr, h * dpr]), g), fill: () => g } as unknown as Graphics;
  return { g, rects };
}
const colors = { ink: '#ffffff', fill: '#000000' };
const draw = (k: number, x: number, y: number): GridsDraw => ({ cam: { k, x, y }, viewport: { w: 200, h: 100 }, artboard: { width: 10, height: 5 }, pixelGrid: true, layoutGrid: null, safeAreas: false, guides: [], hot: null });

describe('the pixel grid (2.12)', () => {
  it.each([1, 1.25, 2, 3])('at DPR %s every line is one device pixel on the device grid', dpr => {
    const { g, rects } = fake(dpr);
    drawPixelGrid(g, draw(6.3, 10.37, 7.11), dpr, colors);
    expect(rects.length).toBe(11 + 6);
    for (const [x, y, w, h] of rects) {
      const vertical = w! < h!;
      const pos = vertical ? x! : y!, thick = vertical ? w! : h!;
      expect(Math.abs(pos - Math.round(pos))).toBeLessThan(1e-6);
      expect(thick).toBeCloseTo(1, 6);
    }
  });

  it('is not drawn below 400%', () => {
    const { g, rects } = fake(1);
    drawPixelGrid(g, draw(3.99, 0, 0), 1, colors);
    expect(rects).toHaveLength(0);
  });
});

describe('layout grid and safe areas', () => {
  it('12 columns fill the width inside the margins with gutters between', () => {
    const t = tracks(1080, 12, 48, 24);
    expect(t).toHaveLength(12);
    expect(t[0]![0]).toBe(48);
    expect(t[11]![1]).toBeCloseTo(1080 - 48, 9);
    expect(t[1]![0] - t[0]![1]).toBeCloseTo(24, 9);
  });

  it('no room for the tracks: none drawn', () => {
    expect(tracks(100, 12, 48, 24)).toEqual([]);
  });

  it('9:16 gets the 4:5 and 1:1 crops; 16:9 only the two boxes', () => {
    const tall = safeBoxes(1080, 1920);
    expect(tall).toHaveLength(4);
    expect(tall[3]).toEqual([0, (1920 - 1080) / 2, 1080, (1920 + 1080) / 2]);
    expect(safeBoxes(1920, 1080)).toHaveLength(2);
  });
});
