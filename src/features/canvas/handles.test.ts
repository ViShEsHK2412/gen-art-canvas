import { describe, expect, it } from 'vitest';
import { IDENTITY } from '@/lib/transform';
import { dragTo, HANDLE, hitTest, layout, nudge, snap, startDrag, STEM, type Point } from './handles';

const box = (x: number, y: number, w: number, h: number): Point[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const onDevicePixel = (v: number, dpr: number) => Math.abs(v * dpr - Math.round(v * dpr)) < 1e-9;

describe('handle layout', () => {
  for (const dpr of [1, 1.25, 1.5, 2, 3])
    it(`at DPR ${dpr}: handles are 8 ± 0.5 px on whole device pixels, lines on pixel centres`, () => {
      const l = layout(box(100.3, 50.7, 200.2, 120.9), [200, 110], dpr);
      for (const c of l.corners) {
        expect(Math.abs(c.size - HANDLE)).toBeLessThanOrEqual(0.5);
        expect(onDevicePixel(c.x, dpr) && onDevicePixel(c.y, dpr) && onDevicePixel(c.size, dpr)).toBe(true);
      }
      // A 1-device-px line sits half a device pixel off the grid: it covers one row exactly.
      for (const [x, y] of [...l.box, l.anchor, l.stem.from]) {
        expect(onDevicePixel(x - 0.5 / dpr, dpr)).toBe(true);
        expect(onDevicePixel(y - 0.5 / dpr, dpr)).toBe(true);
      }
      expect(Math.hypot(l.stem.to[0] - l.stem.from[0], l.stem.to[1] - l.stem.from[1])).toBeCloseTo(STEM, 0);
    });

  it('handles stay the same screen size whatever the zoom (the layout is in screen px)', () => {
    for (const k of [0.01, 0.1, 1, 10, 64]) {
      const l = layout(box(10, 10, 100 * k, 100 * k), [10, 10], 1);
      expect(l.corners[0]!.size).toBe(HANDLE);
    }
  });

  it('the stem points along the layer’s own up when turned, and a flat box still has one', () => {
    const turned = layout([[0, 0], [0, 100], [-50, 100], [-50, 0]], [0, 0], 1); // turned 90°
    expect(turned.stem.to[0]).toBeGreaterThan(turned.stem.from[0]);
    const flat = layout([[0, 50], [100, 50], [100, 50], [0, 50]], [50, 50], 1);
    expect(flat.stem.to[1]).toBeLessThan(flat.stem.from[1]);
  });

  it('snap: whole device pixels, plus half for odd widths', () => {
    expect(snap(10.3, 1)).toBe(10.5);
    expect(snap(10.3, 2, 2)).toBe(10.5);
    expect(snap(10.3, 1.25)).toBeCloseTo(10.4 + 0.4, 9);
  });
});

describe('hit testing', () => {
  const l = layout(box(100, 100, 200, 100), [200, 150], 1);
  it('rotate first, then corners (with 4.5 px of reach), then the box', () => {
    expect(hitTest(l, l.knob.x, l.knob.y)).toBe('rotate');
    expect(hitTest(l, 100 + 4 + 4, 100)).toBe('scale');
    expect(hitTest(l, 100 + 4 + 4.4, 100 + 4 + 4.4)).toBe('scale');
    expect(hitTest(l, 200, 150)).toBe('move');
    expect(hitTest(l, 50, 50)).toBe(null);
  });
  it('a locked box grabs nothing', () => {
    expect(hitTest({ ...l, locked: true }, 200, 150)).toBe(null);
  });
  it('a layer 100,000 px away still lays out and hits', () => {
    const far = layout(box(100_000, -100_000, 50, 50), [100_025, -99_975], 1.5);
    expect(hitTest(far, 100_025, -99_975)).toBe('move');
  });
});

describe('dragging', () => {
  it('moves, along one axis with Shift', () => {
    const d = startDrag('move', [0, 0], [0, 0], IDENTITY);
    expect(dragTo(d, [10.4, 3], false)).toEqual({ x: 10, y: 3 });
    expect(dragTo(d, [10, 3], true)).toEqual({ x: 10, y: 0 });
  });
  it('scales about the anchor', () => {
    const d = startDrag('scale', [10, 0], [0, 0], IDENTITY);
    expect(dragTo(d, [25, 0], false)).toEqual({ scale: 2.5 });
  });
  it('rotates, in 15° steps with Shift', () => {
    const d = startDrag('rotate', [10, 0], [0, 0], IDENTITY);
    expect(dragTo(d, [0, 10], false)).toEqual({ rotation: 90 });
    expect(dragTo(d, [10, 2], true)).toEqual({ rotation: 15 });
  });
  it('arrows nudge 1, or 10 with Shift', () => {
    expect(nudge('ArrowLeft', false, IDENTITY)).toEqual({ x: -1, y: 0 });
    expect(nudge('ArrowDown', true, IDENTITY)).toEqual({ x: 0, y: 10 });
    expect(nudge('a', false, IDENTITY)).toBe(null);
  });
});
