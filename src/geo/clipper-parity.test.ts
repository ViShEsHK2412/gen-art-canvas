// The gate for 1.10: geo's booleans and offsets give the same shapes on Clipper2 as on Clipper 6.
// Both run through geo's own adapter, on the awkward polygons and on random polygon sets, for every
// op and join. "The same" is about the region, not how it is written down: the area where the two
// results differ (their xor) must fit in a band along the outline one grid step wide (geo rounds to
// 1/1000), or as wide as the 0.25 arc tolerance where a join or end is rounded. Ring counts are not
// compared: Clipper2 splits an xor's touching rings differently, with the same region.
import ClipperLib from 'clipper-lib';
import * as Clipper2 from 'clipper2-ts';
import fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import { flatten } from '@/features/geometry/flatten';
import { AWKWARD } from '../../tests/fixtures/shapes/awkward';
import { createGeo } from './geo.js';

type Pt = [number, number];
type Shapes = Pt[][];

const g = globalThis as { ClipperLib?: unknown; Clipper2?: unknown };
afterEach(() => {
  delete g.ClipperLib;
  delete g.Clipper2;
});

/** Runs fn with only one of the two libraries loaded. */
function on<T>(lib: 1 | 2, fn: (geo: ReturnType<typeof createGeo>) => T): T {
  delete g.ClipperLib;
  delete g.Clipper2;
  if (lib === 1) g.ClipperLib = ClipperLib;
  else g.Clipper2 = Clipper2;
  return fn(createGeo(1));
}

const toInt = (shapes: Shapes) => shapes.map(r => r.map(([x, y]) => ({ x: Math.round(x * 1000), y: Math.round(y * 1000) })));
const NZ = Clipper2.FillRule.NonZero;
/** The region's area and outline length, in geo units. */
function region(shapes: Shapes) {
  const merged = Clipper2.union(toInt(shapes), NZ);
  let perimeter = 0;
  for (const r of merged) for (let i = 0; i < r.length; i++) perimeter += Math.hypot(r[i]!.x - r[(i + 1) % r.length]!.x, r[i]!.y - r[(i + 1) % r.length]!.y);
  return { merged, area: Math.abs(Clipper2.areaPaths(merged)) / 1e6, perimeter: perimeter / 1000 };
}

/** The two results cover the same region, up to a band `band` wide along the outline. */
function expectSame(a: Shapes, b: Shapes, what: string, band: number) {
  const ra = region(a), rb = region(b);
  const differ = Math.abs(Clipper2.areaPaths(Clipper2.xor(ra.merged, rb.merged, NZ))) / 1e6;
  const allowed = band * Math.max(ra.perimeter, rb.perimeter) + 1e-6 * Math.max(ra.area, rb.area);
  expect(differ, `${what}: the results differ over ${differ} (allowed ${allowed}; areas ${ra.area}, ${rb.area})`).toBeLessThanOrEqual(allowed);
}

/** Two steps of geo's 1/1000 grid: inputs and new crossing points are both rounded to it. */
const GRID = 2e-3;
const ARC = 0.25;

type Op = { name: string; band: number; run: (geo: ReturnType<typeof createGeo>, a: Shapes, b: Shapes) => Shapes };
const OPS: Op[] = [
  { name: 'union', band: GRID, run: (geo, a, b) => geo.union(a, b) },
  { name: 'union of one set', band: GRID, run: (geo, a) => geo.union(a) },
  { name: 'difference', band: GRID, run: (geo, a, b) => geo.difference(a, b) },
  { name: 'intersection', band: GRID, run: (geo, a, b) => geo.intersection(a, b) },
  { name: 'xor', band: GRID, run: (geo, a, b) => geo.xor(a, b) },
  ...(['round', 'miter', 'square'] as const).flatMap(join => [
    { name: `offset out, ${join}`, band: join === 'miter' ? GRID : ARC, run: (geo: ReturnType<typeof createGeo>, a: Shapes) => geo.offset(a, 4, { join, miterLimit: 3 }) },
    { name: `offset in, ${join}`, band: join === 'miter' ? GRID : ARC, run: (geo: ReturnType<typeof createGeo>, a: Shapes) => geo.offset(a, -2, { join }) },
    ...(['round', 'butt', 'square'] as const).map(end => ({ name: `outline, ${join} join, ${end} end`, band: join === 'miter' && end === 'butt' ? GRID : ARC, run: (geo: ReturnType<typeof createGeo>, a: Shapes) => geo.outline(a, 3, { join, end }) })),
  ]),
];

const polys = (paths: Parameters<typeof flatten>[0]): Shapes =>
  flatten(paths, 0.5).map(l => {
    const out: Pt[] = [];
    for (let i = 0; i < l.xy.length; i += 2) out.push([l.xy[i]!, l.xy[i + 1]!]);
    return out;
  });

describe('Clipper2 against Clipper 6, through geo', () => {
  for (const c of AWKWARD) {
    // Sizes far outside geo's ×1000 integer grid are not geo's use (0.001-wide shapes round to nothing).
    if (c.name.startsWith('tiny')) continue;
    it(`${c.name}: every op and join`, () => {
      const a = polys(c.a), b = polys(c.b);
      for (const op of OPS) expectSame(on(1, geo => op.run(geo, a, b)), on(2, geo => op.run(geo, a, b)), op.name, op.band);
    });
  }

  it('500 random polygon sets, every op and join', { timeout: 120_000 }, () => {
    // Points on a 0.01 grid (ten of geo's grid steps), so no feature is smaller than what geo keeps.
    const coord = fc.integer({ min: -10_000, max: 10_000 }).map(n => n / 100);
    const pt = fc.tuple(coord, coord);
    // Real shapes: at least 3 points 0.01 apart, and some area. Degenerate ones are below.
    const ring = fc.array(pt, { minLength: 3, maxLength: 10 }).filter(r => {
      const distinct = r.filter((p, i) => r.slice(0, i).every(q => Math.hypot(p[0] - q[0], p[1] - q[1]) >= 0.01));
      let area = 0;
      for (let i = 0; i < r.length; i++) area += r[i]![0] * r[(i + 1) % r.length]![1] - r[(i + 1) % r.length]![0] * r[i]![1];
      // No vertex where the outline turns back on itself (a spike or a needle tip): the two libraries
      // finish those differently (see the degenerate shapes below).
      const turnsBack = r.some((p, i) => {
        const a = r[(i + r.length - 1) % r.length]!, b = r[(i + 1) % r.length]!;
        const ux = p[0] - a[0], uy = p[1] - a[1], vx = b[0] - p[0], vy = b[1] - p[1];
        const l = Math.hypot(ux, uy) * Math.hypot(vx, vy);
        return l === 0 || (ux * vx + uy * vy) / l < -0.9986;
      });
      return distinct.length >= 3 && Math.abs(area / 2) >= 0.01 && !turnsBack;
    });
    const set = fc.array(ring, { minLength: 1, maxLength: 3 });
    fc.assert(
      fc.property(set, set, (a, b) => {
        for (const op of OPS) {
          // Offsets and outlines one ring at a time: with several rings wound opposite ways, which one
          // is the outline depends on the lowest point, and the libraries break ties there differently.
          // Rings with holes are covered by the awkward shapes (a ring, a "B"), which agree.
          const sets = op.name.startsWith('offset') || op.name.startsWith('outline') ? (a as Shapes).map(r => [r]) : [a as Shapes];
          for (const set of sets) expectSame(on(1, geo => op.run(geo, set, b as Shapes)), on(2, geo => op.run(geo, set, b as Shapes)), op.name, op.band);
        }
      }),
      { numRuns: 500 },
    );
  });

  // Rings with no area, paths that go out and back, needles, single points: the two libraries disagree here
  // (and Clipper 6 is not consistent with itself: a 3 × 3 square around a point plus a spike came to
  // 10.5). geo cleans paths as Clipper 6 did, and shrinking a flat ring gives nothing; past that, they
  // must only not throw and stay finite.
  it('degenerate shapes never throw and stay finite', () => {
    const DEGENERATE: Shapes[] = [
      [[[0, 0], [0, 0], [0, 0]]],
      [[[5, 5]]],
      [[[0, 0], [0, 1], [0, 0]], [[0, 0]]],
      [[[-1, 0], [1, 0], [0, 0]]],
      [[[10, 0], [0, 0], [0, -10], [0, 0]]],
      [[[0, 0], [0, 0.0005], [0, 0]]],
      [[[0, 0], [100, 0.001], [100, 0]]],
      // A needle (its tip turns back almost 180°) and a ring with a spike: their miter tips and
      // rounded ends differ visibly between the libraries.
      [[[0.0002, 0], [0, 100], [0, -0.01], [0, 0]]],
      [[[-0.77, 0], [0, 0], [0, 0.026]], [[0.01, 0], [0, -2.0125], [0, 0]]],
    ];
    for (const a of DEGENERATE)
      for (const op of OPS)
        for (const lib of [1, 2] as const) {
          const out = on(lib, geo => op.run(geo, a, a));
          expect(out.flat(2).every(Number.isFinite), `${op.name} on ${JSON.stringify(a)}`).toBe(true);
        }
  });

  it('shrinking a ring with no inside gives nothing, and a single-point ring grows into nothing, on both', () => {
    for (const lib of [1, 2] as const) {
      expect(on(lib, geo => geo.offset([[[10, 0], [0, 0], [0, -10], [0, 0]]], -2))).toEqual([]);
      expect(on(lib, geo => geo.offset([[[3, 3], [3, 3], [3, 3]]], 4))).toEqual([]);
    }
  });
});
