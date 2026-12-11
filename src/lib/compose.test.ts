import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyMask, outputMatrix } from './compose';

describe('applyMask', () => {
  it('keeps pixels where the mask is light and hides them where it is dark', () => {
    const layer = new Uint8ClampedArray([10, 20, 30, 255, 10, 20, 30, 255]);
    const mask = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 0, 255]);
    applyMask(layer, mask, false);
    expect([layer[3], layer[7]]).toEqual([255, 0]);
  });

  it('inverts', () => {
    const layer = new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 255]);
    applyMask(layer, new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 0, 255]), true);
    expect([layer[3], layer[7]]).toEqual([0, 255]);
  });

  it('uses the mask alpha too', () => {
    const layer = new Uint8ClampedArray([0, 0, 0, 200]);
    applyMask(layer, new Uint8ClampedArray([255, 0, 0, 0]), false);
    expect(layer[3]).toBe(0);
  });
});

describe('outputMatrix', () => {
  it('can always be undone for non-zero scales', () => {
    const size = fc.integer({ min: 1, max: 8192 });
    fc.assert(
      fc.property(size, size, size, size, fc.double({ min: 0.01, max: 20, noNaN: true }), fc.double({ min: -3600, max: 3600, noNaN: true }), (bw, bh, aw, ah, scale, rotation) => {
        const [a, b, c, d] = outputMatrix({ width: bw, height: bh }, aw * 2, ah * 2, aw, ah, { x: 0, y: 0, scale, rotation, anchorX: 0.5, anchorY: 0.5 });
        return Math.abs(a * d - b * c) > 0;
      }),
    );
  });

  it('places a layer the size of the artboard exactly on it', () => {
    // + 0 turns -0 into 0: the same position.
    expect(outputMatrix({ width: 400, height: 400 }, 400, 400, 400, 400).map(v => v + 0)).toEqual([1, 0, 0, 1, 0, 0]);
  });
});
