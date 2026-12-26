import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { PathData } from '@/features/document/types';
import { flattenPath } from './flatten';
import { primitivePaths, rectPoints, type CornerKind } from './primitives';
import { createPath } from './path';

const TOL = 0.001;
/** Signed area summed over the paths (a hole that runs the other way subtracts), from a fine flattening. */
function area(paths: readonly PathData[]): number {
  let a = 0;
  for (const p of paths) {
    const { xy } = flattenPath(p, TOL);
    for (let i = 0; i < xy.length; i += 2) {
      const j = (i + 2) % xy.length;
      a += xy[i]! * xy[j + 1]! - xy[j]! * xy[i + 1]!;
    }
  }
  return Math.abs(a / 2);
}
function box(paths: readonly PathData[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of paths) {
    const { xy } = flattenPath(p, TOL);
    for (let i = 0; i < xy.length; i += 2) {
      x0 = Math.min(x0, xy[i]!);
      x1 = Math.max(x1, xy[i]!);
      y0 = Math.min(y0, xy[i + 1]!);
      y1 = Math.max(y1, xy[i + 1]!);
    }
  }
  return { x0, y0, x1, y1 };
}
/**
 * Curves are drawn as cubics, one per quarter turn at most (as every editor does): those bulge out of
 * the true circle by up to 0.027% of the radius, so curved areas are compared within 0.06%.
 */
const CUBIC = 6e-4;
const near = (got: number, want: number, curved: number) => expect(Math.abs(got - want)).toBeLessThanOrEqual(CUBIC * curved + 1e-6);
const rect = (w: number, h: number, radii: number[], kinds: CornerKind[]) => [createPath('r', rectPoints(w, h, radii, kinds), true)];
const kindArb = fc.constantFrom<CornerKind>('round', 'inverted', 'chamfer');

describe('rectangle', () => {
  it('its box is w × h whatever the radii and corner kinds', () => {
    fc.assert(
      fc.property(fc.double({ min: 1, max: 2000, noNaN: true }), fc.double({ min: 1, max: 2000, noNaN: true }), fc.array(fc.double({ min: 0, max: 5000, noNaN: true }), { minLength: 4, maxLength: 4 }), fc.array(kindArb, { minLength: 4, maxLength: 4 }), (w, h, radii, kinds) => {
        const b = box(rect(w, h, radii, kinds));
        const e = 1e-6 * Math.max(w, h);
        expect(b.x0).toBeCloseTo(0, 6);
        expect(b.y0).toBeCloseTo(0, 6);
        expect(Math.abs(b.x1 - w)).toBeLessThan(e + 1e-9);
        expect(Math.abs(b.y1 - h)).toBeLessThan(e + 1e-9);
      }),
    );
  });

  it('radii too big for a side shrink together by one factor, so neighbours never overlap', () => {
    fc.assert(
      fc.property(fc.double({ min: 1, max: 500, noNaN: true }), fc.double({ min: 1, max: 500, noNaN: true }), fc.array(fc.double({ min: 0, max: 5000, noNaN: true }), { minLength: 4, maxLength: 4 }), (w, h, radii) => {
        const [a, b, c, d] = radii as [number, number, number, number];
        const f = Math.min(1, ...[[a + b, w], [b + c, h], [c + d, w], [d + a, h]].filter(([sum]) => sum! > 0).map(([sum, side]) => side! / sum!));
        // Chamfers cut r²/2 each; that only adds up when no two cuts overlap.
        const want = w * h - radii.reduce((s, r) => s + (r * f) ** 2 / 2, 0);
        expect(area(rect(w, h, radii, ['chamfer', 'chamfer', 'chamfer', 'chamfer']))).toBeCloseTo(want, 6);
      }),
    );
  });

  it.each([
    ['round', (r: number) => r * r * (1 - Math.PI / 4)],
    ['chamfer', (r: number) => (r * r) / 2],
    ['inverted', (r: number) => (Math.PI * r * r) / 4],
  ] as const)('%s corners take away the area they should', (kind, cut) => {
    const w = 300, h = 200, radii = [10, 30, 50, 70];
    const want = w * h - radii.reduce((s, r) => s + cut(r), 0);
    const curved = kind === 'chamfer' ? 0 : radii.reduce((s, r) => s + (Math.PI * r * r) / 4, 0);
    near(area(rect(w, h, radii, [kind, kind, kind, kind])), want, curved);
  });

  it('a radius bigger than the sides makes a circle of a square', () => {
    near(area(rect(100, 100, [500, 500, 500, 500], ['round', 'round', 'round', 'round'])), Math.PI * 50 * 50, Math.PI * 50 * 50);
  });

  it('w = 0 still makes a path, of no area', () => {
    const p = primitivePaths('z', 'rect', { w: 0, h: 50, radius: 10, cornerKind: 'round', radiusLinked: true });
    expect(area(p)).toBeCloseTo(0, 6);
    expect(box(p).y1).toBeCloseTo(50, 6);
  });

  it('per-corner radii and kinds apply when not linked', () => {
    const v = { w: 100, h: 100, radiusLinked: false, radius_tl: 20, radius_tr: 0, radius_br: 0, radius_bl: 0, kind_tl: 'chamfer', kind_tr: 'round', kind_br: 'round', kind_bl: 'round' };
    expect(area(primitivePaths('c', 'rect', v))).toBeCloseTo(10000 - 200, 3);
  });
});

describe('ellipse', () => {
  it('whole: π·a·b, its box w × h', () => {
    const p = primitivePaths('e', 'ellipse', { w: 200, h: 100, start: 0, end: 360, inner: 0 });
    near(area(p), Math.PI * 100 * 50, Math.PI * 100 * 50);
    const b = box(p);
    expect([b.x0, b.y0, b.x1, b.y1].map(v => Math.round(v * 1000) / 1000)).toEqual([0, 0, 200, 100]);
  });
  it('a donut takes out the inner ellipse', () => {
    near(area(primitivePaths('e', 'ellipse', { w: 200, h: 200, start: 0, end: 360, inner: 0.5 })), Math.PI * 100 * 100 * 0.75, Math.PI * 100 * 100 * 1.25);
  });
  it('a quarter pie and a quarter ring', () => {
    const q = (Math.PI * 100 * 100) / 4;
    near(area(primitivePaths('e', 'ellipse', { w: 200, h: 200, start: 0, end: 90, inner: 0 })), q, q);
    near(area(primitivePaths('e', 'ellipse', { w: 200, h: 200, start: 90, end: 180, inner: 0.5 })), q * 0.75, q * 1.25);
  });
  it('an arc that wraps past 0°', () => {
    const q = (Math.PI * 100 * 100) / 4;
    near(area(primitivePaths('e', 'ellipse', { w: 200, h: 200, start: 315, end: 45, inner: 0 })), q, q);
  });
});

describe('polygon and star', () => {
  it('fills w × h exactly with sharp corners', () => {
    for (const sides of [3, 4, 5, 7, 60]) {
      const b = box(primitivePaths('p', 'polygon', { w: 300, h: 150, sides, radius: 0, cornerKind: 'round' }));
      expect([b.x0, b.y0, b.x1, b.y1].map(v => Math.round(v * 1e6) / 1e6)).toEqual([0, 0, 300, 150]);
    }
  });
  it('4 sides, first corner at the top, is a diamond (half its box); 60 sides, the exact 60-gon', () => {
    expect(area(primitivePaths('p', 'polygon', { w: 100, h: 100, sides: 4, radius: 0 }))).toBeCloseTo(100 * 100 / 2, 3);
    // A regular n-gon in a circle of radius r: (n / 2)·sin(2π / n)·r² (60 sides fill the box: an even count reaches both axes).
    expect(area(primitivePaths('p', 'polygon', { w: 100, h: 100, sides: 60, radius: 0 }))).toBeCloseTo(30 * Math.sin(Math.PI / 30) * 50 * 50, 6);
  });
  it('a star with inner = 1 is a polygon of twice the points', () => {
    const star = primitivePaths('s', 'star', { w: 100, h: 100, sides: 6, inner: 1, radius: 0 });
    const poly = primitivePaths('q', 'polygon', { w: 100, h: 100, sides: 12, radius: 0 });
    expect(area(star)).toBeCloseTo(area(poly), 6);
  });
  it('rounding takes area off every corner, never more than the corners have', () => {
    const sharp = area(primitivePaths('p', 'polygon', { w: 100, h: 100, sides: 5, radius: 0 }));
    const round = area(primitivePaths('p', 'polygon', { w: 100, h: 100, sides: 5, radius: 10, cornerKind: 'round' }));
    const huge = area(primitivePaths('p', 'polygon', { w: 100, h: 100, sides: 5, radius: 1e6, cornerKind: 'round' }));
    expect(round).toBeLessThan(sharp);
    expect(huge).toBeGreaterThan(0);
  });
});

describe('ids', () => {
  it('paths are `${obj}:${i}` with points 0…n−1 and nextId n, the same for the same Params', () => {
    const a = primitivePaths('obj', 'star', { w: 100, h: 100, sides: 5, inner: 0.4, radius: 4, cornerKind: 'chamfer' });
    expect(a[0]!.id).toBe('obj:0');
    const ids = a[0]!.chunks.flat().map(p => p.id);
    expect(ids).toEqual(ids.map((_, i) => i));
    expect(a[0]!.nextId).toBe(ids.length);
    expect(primitivePaths('obj', 'star', { w: 100, h: 100, sides: 5, inner: 0.4, radius: 4, cornerKind: 'chamfer' })).toBe(a);
  });
});
