// geo's booleans and offsets on Clipper2. Step 1.10 compared them with Clipper 6 on the awkward polygons
// and 500 random sets (same region within the grid or arc tolerance) before Clipper 6 left geo; these
// are the checks that stand without it.
import * as Clipper2 from 'clipper2-ts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createGeo } from './geo.js';

type Pt = [number, number];
type Shapes = Pt[][];
const g = globalThis as { Clipper2?: unknown };
beforeEach(() => {
  g.Clipper2 = Clipper2;
});
afterEach(() => {
  delete g.Clipper2;
});

type Geo = ReturnType<typeof createGeo>;
const OPS: { name: string; run: (geo: Geo, a: Shapes, b: Shapes) => Shapes }[] = [
  { name: 'union', run: (geo, a, b) => geo.union(a, b) },
  { name: 'union of one set', run: (geo, a) => geo.union(a) },
  { name: 'difference', run: (geo, a, b) => geo.difference(a, b) },
  { name: 'intersection', run: (geo, a, b) => geo.intersection(a, b) },
  { name: 'xor', run: (geo, a, b) => geo.xor(a, b) },
  ...(['round', 'miter', 'square'] as const).flatMap(join => [
    { name: `offset out, ${join}`, run: (geo: Geo, a: Shapes) => geo.offset(a, 4, { join, miterLimit: 3 }) },
    { name: `offset in, ${join}`, run: (geo: Geo, a: Shapes) => geo.offset(a, -2, { join }) },
    ...(['round', 'butt', 'square'] as const).map(end => ({ name: `outline, ${join} join, ${end} end`, run: (geo: Geo, a: Shapes) => geo.outline(a, 3, { join, end }) })),
  ]),
];
const area = (shapes: Shapes) => Math.abs(Clipper2.areaPaths(Clipper2.union(shapes.map(r => r.map(([x, y]) => ({ x: Math.round(x * 1000), y: Math.round(y * 1000) }))), Clipper2.FillRule.NonZero))) / 1e6;

describe('geo booleans and offsets on Clipper2', () => {
  it('asks for Clipper when it is not turned on', () => {
    delete g.Clipper2;
    expect(() => createGeo(1).union([[[0, 0], [1, 0], [1, 1]]])).toThrow(/need Clipper/);
  });

  it('gives the exact areas of squares combined and grown', () => {
    const geo = createGeo(1);
    const a: Shapes = [[[0, 0], [10, 0], [10, 10], [0, 10]]], b: Shapes = [[[5, 5], [15, 5], [15, 15], [5, 15]]];
    expect(area(geo.union(a, b))).toBeCloseTo(175, 6);
    expect(area(geo.intersection(a, b))).toBeCloseTo(25, 6);
    expect(area(geo.difference(a, b))).toBeCloseTo(75, 6);
    expect(area(geo.xor(a, b))).toBeCloseTo(150, 6);
    expect(area(geo.offset(a, 1, { join: 'miter' }))).toBeCloseTo(144, 6);
    expect(area(geo.offset(a, -1))).toBeCloseTo(64, 6);
  });

  // Rings with no area, paths that go out and back, needles, single points: they must not throw and
  // must stay finite; geo cleans paths as Clipper 6 did.
  it('degenerate shapes never throw and stay finite', () => {
    const DEGENERATE: Shapes[] = [
      [[[0, 0], [0, 0], [0, 0]]],
      [[[5, 5]]],
      [[[0, 0], [0, 1], [0, 0]], [[0, 0]]],
      [[[-1, 0], [1, 0], [0, 0]]],
      [[[10, 0], [0, 0], [0, -10], [0, 0]]],
      [[[0, 0], [0, 0.0005], [0, 0]]],
      [[[0, 0], [100, 0.001], [100, 0]]],
      [[[0.0002, 0], [0, 100], [0, -0.01], [0, 0]]],
      [[[-0.77, 0], [0, 0], [0, 0.026]], [[0.01, 0], [0, -2.0125], [0, 0]]],
    ];
    const geo = createGeo(1);
    for (const a of DEGENERATE)
      for (const op of OPS) expect(op.run(geo, a, a).flat(2).every(Number.isFinite), `${op.name} on ${JSON.stringify(a)}`).toBe(true);
  });

  it('shrinking a ring with no inside gives nothing, and a single-point ring grows into nothing', () => {
    const geo = createGeo(1);
    expect(geo.offset([[[10, 0], [0, 0], [0, -10], [0, 0]]], -2)).toEqual([]);
    expect(geo.offset([[[3, 3], [3, 3], [3, 3]]], 4)).toEqual([]);
  });
});
