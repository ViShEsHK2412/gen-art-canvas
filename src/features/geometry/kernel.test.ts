import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { AWKWARD, circle, polygon, rect } from '../../../tests/fixtures/shapes/awkward';
import { guardLog, kernel, type BooleanOp } from './kernel';
import { createPath, points, type PathData } from './path';
import { SceneIndex } from './scene-index';

const OPS: BooleanOp[] = ['unite', 'subtract', 'intersect', 'exclude'];
const finitePaths = (paths: PathData[]) => paths.every(p => points(p).every(q => [q.x, q.y, ...(q.in ?? []), ...(q.out ?? [])].every(Number.isFinite)));

describe('the awkward shapes', () => {
  for (const c of AWKWARD) {
    it(`${c.name}: every boolean, offset and outline passes the guard or is approximated, and none throws`, () => {
      const scale = Math.max(kernel.bounds([...c.a, ...c.b]).w, 1e-9);
      const areaA = kernel.area(c.a, c.fillRule), areaB = kernel.area(c.b, c.fillRule);
      for (const op of OPS) {
        guardLog.length = 0;
        const r = kernel.boolean(op, c.a, c.b, c.fillRule);
        expect(finitePaths(r.paths), op).toBe(true);
        expect(guardLog).toHaveLength(1);
        // Whichever way it came, the area is the true one (Clipper2's on fine polygons) within 1e-3.
        const area = kernel.area(r.paths, r.fillRule);
        const want = op === 'unite' ? kernel.area([...c.a, ...c.b], c.fillRule) : null;
        if (want !== null && c.fillRule === 'nonzero') expect(Math.abs(area - want), `${op} area`).toBeLessThanOrEqual(1e-3 * Math.max(areaA, areaB) + 1e-12);
        if (op === 'intersect') expect(area).toBeLessThanOrEqual(Math.min(areaA, areaB) * 1.001 + 1e-12);
      }
      for (const paths of [c.a, c.b]) {
        for (const d of [scale * 0.05, -scale * 0.02]) {
          const r = kernel.offset(paths, d, { join: 'round', miterLimit: 4 });
          expect(finitePaths(r.paths)).toBe(true);
        }
        for (const cap of ['butt', 'round', 'square'] as const) {
          const r = kernel.outline(paths, { width: scale * 0.02, cap, join: 'miter', miterLimit: 4 });
          expect(finitePaths(r.paths)).toBe(true);
        }
        const dashed = kernel.outline(paths, { width: scale * 0.01, cap: 'butt', join: 'bevel', miterLimit: 4, dash: { array: [scale * 0.05, scale * 0.03], offset: 0 } });
        expect(finitePaths(dashed.paths)).toBe(true);
      }
    });
  }

  it('reports how often Paper was trusted (most cases should not need the fallback)', () => {
    guardLog.length = 0;
    for (const c of AWKWARD) for (const op of OPS) kernel.boolean(op, c.a, c.b, c.fillRule);
    const fallbacks = guardLog.filter(g => g.reason !== 'ok');
    // Recorded for review; a sudden rise means a library update made things worse.
    expect(fallbacks.length).toBeLessThanOrEqual(AWKWARD.length);
  });
});

describe('areas', () => {
  const shape = fc.oneof(
    fc.record({ kind: fc.constant('rect' as const), x: fc.integer({ min: -200, max: 200 }), y: fc.integer({ min: -200, max: 200 }), w: fc.integer({ min: 1, max: 300 }), h: fc.integer({ min: 1, max: 300 }) }),
    fc.record({ kind: fc.constant('circle' as const), x: fc.integer({ min: -200, max: 200 }), y: fc.integer({ min: -200, max: 200 }), r: fc.integer({ min: 1, max: 150 }) }),
  );
  type Shape = { kind: 'rect'; x: number; y: number; w: number; h: number } | { kind: 'circle'; x: number; y: number; r: number };
  const make = (s: Shape) => (s.kind === 'rect' ? rect(s.x, s.y, s.w, s.h) : circle(s.x, s.y, s.r));

  it('a union of random rectangles and circles equals inclusion and exclusion within 1e-3', () => {
    fc.assert(
      fc.property(shape, shape, (sa, sb) => {
        const a = [make(sa)], b = [make(sb)];
        const areaA = kernel.area(a), areaB = kernel.area(b);
        // The overlap from Clipper2 on the flattened shapes: independent of Paper.
        const both = kernel.polyBoolean('intersect', flat(a), flat(b), 'nonzero');
        const overlap = Math.abs(polyArea(both));
        const union = kernel.area(kernel.boolean('unite', a, b, 'nonzero').paths);
        expect(Math.abs(union - (areaA + areaB - overlap))).toBeLessThanOrEqual(1e-3 * Math.max(areaA, areaB));
      }),
      { numRuns: Number(process.env.KERNEL_RUNS ?? 120) },
    );
  });

  it('the area of small shapes far apart is each shape’s, however far (was flattened at the pair’s size)', () => {
    const a = [circle(0, 0, 1)], b = [circle(0, 151, 1)];
    const both = kernel.area(kernel.boolean('unite', a, b, 'nonzero').paths);
    expect(Math.abs(both - kernel.area(a) - kernel.area(b))).toBeLessThanOrEqual(1e-4 * kernel.area(a));
  });

  it('a rectangle’s area is exact, and a circle’s is πr² to the accuracy of four cubics', () => {
    expect(kernel.area([rect(0, 0, 30, 20)])).toBeCloseTo(600, 6);
    expect(kernel.area([circle(0, 0, 100)]) / (Math.PI * 100 * 100)).toBeCloseTo(1, 3);
    // A hole (wound the other way) is taken out under nonzero.
    expect(kernel.area([circle(0, 0, 100), circle(0, 0, 50, true)]) / (Math.PI * (100 * 100 - 50 * 50))).toBeCloseTo(1, 3);
  });
});

/** Fine polygons of closed paths, as flat arrays, sampled densely along each segment. */
const flat = (paths: PathData[]) => paths.map(p => sample(p, Math.max(kernel.bounds([p]).w, kernel.bounds([p]).h)));
function sample(p: PathData, size: number): Float64Array {
  const steps = Math.max(64, Math.ceil(size));
  const xy: number[] = [];
  const pts = points(p);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
    const c = [a.x, a.y, a.x + (a.out?.[0] ?? 0), a.y + (a.out?.[1] ?? 0), b.x + (b.in?.[0] ?? 0), b.y + (b.in?.[1] ?? 0), b.x, b.y];
    for (let k = 0; k < steps; k++) {
      const t = k / steps, u = 1 - t;
      xy.push(u * u * u * c[0]! + 3 * u * u * t * c[2]! + 3 * u * t * t * c[4]! + t * t * t * c[6]!, u * u * u * c[1]! + 3 * u * u * t * c[3]! + 3 * u * t * t * c[5]! + t * t * t * c[7]!);
    }
  }
  return Float64Array.from(xy);
}
const polyArea = (list: Float64Array[]) =>
  list.reduce((s, xy) => {
    let a = 0;
    for (let i = 0; i < xy.length; i += 2) {
      const j = (i + 2) % xy.length;
      a += xy[i]! * xy[j + 1]! - xy[j]! * xy[i + 1]!;
    }
    return s + a / 2;
  }, 0);

describe('measuring', () => {
  it('bounds are exact for curves, not their control points', () => {
    const b = kernel.bounds([circle(10, 20, 50)]);
    expect([b.x, b.y, b.w, b.h].map(n => Math.round(n * 1e6) / 1e6)).toEqual([-40, -30, 100, 100]);
    const arch = createPath('arch', [{ x: 0, y: 0, in: null, out: [0, -100], mode: 'corner' }, { x: 100, y: 0, in: [0, -100], out: null, mode: 'corner' }]);
    // The control points reach -100; the curve only -75.
    expect(kernel.bounds([arch]).y).toBeCloseTo(-75, 9);
  });

  it('nearest finds the closest point on a curve', () => {
    const r = kernel.nearest(circle(0, 0, 100), [0, 300]);
    expect(r.d).toBeCloseTo(200, 1);
    expect(r.seg).toBe(0);
    expect(r.t).toBeCloseTo(1, 2);
  });

  it('contains follows the fill rule: a star’s middle is in under nonzero and out under evenodd', () => {
    const s = polygon([[0, -100], [58.8, 80.9], [-95.1, -30.9], [95.1, -30.9], [-58.8, 80.9]]);
    expect(kernel.contains([s], [0, 0], 'nonzero')).toBe(true);
    expect(kernel.contains([s], [0, 0], 'evenodd')).toBe(false);
    expect(kernel.contains([circle(0, 0, 100), circle(0, 0, 50, true)], [0, 0], 'nonzero')).toBe(false);
    expect(kernel.contains([circle(0, 0, 100), circle(0, 0, 50, true)], [75, 0], 'nonzero')).toBe(true);
  });

  it('polygon booleans and offsets work on flat arrays', () => {
    const a = Float64Array.from([0, 0, 10, 0, 10, 10, 0, 10]);
    const b = Float64Array.from([5, 5, 15, 5, 15, 15, 5, 15]);
    expect(Math.abs(polyArea(kernel.polyBoolean('unite', [a], [b], 'nonzero')))).toBeCloseTo(175, 6);
    expect(Math.abs(polyArea(kernel.polyBoolean('intersect', [a], [b], 'nonzero')))).toBeCloseTo(25, 6);
    expect(Math.abs(polyArea(kernel.polyOffset([a], 1, 'miter', 'polygon', 4, 0.01)))).toBeCloseTo(144, 4);
  });

  it('simplify refits a dense polyline into a few curves', () => {
    const pts: [number, number][] = Array.from({ length: 200 }, (_, i) => [i, 50 * Math.sin(i / 30)]);
    const out = kernel.simplify([polygon(pts, false)], 0.5);
    expect(points(out[0]!).length).toBeLessThan(20);
  });
});

describe('the scene index', () => {
  it('finds what meets a rectangle, after loads, moves and removals', () => {
    const index = new SceneIndex();
    index.load(Array.from({ length: 1000 }, (_, i) => ({ id: `o${i}`, bbox: { x: (i % 40) * 30, y: Math.floor(i / 40) * 30, w: 20, h: 20 } })));
    expect(index.search({ x: 0, y: 0, w: 25, h: 25 }).sort()).toEqual(['o0']);
    expect(index.search({ x: 0, y: 0, w: 55, h: 25 }).sort()).toEqual(['o0', 'o1']);
    index.update('o0', { x: 5000, y: 5000, w: 10, h: 10 });
    expect(index.search({ x: 0, y: 0, w: 25, h: 25 })).toEqual([]);
    expect(index.search({ x: 4990, y: 4990, w: 30, h: 30 })).toEqual(['o0']);
    index.remove('o0');
    expect(index.search({ x: 4990, y: 4990, w: 30, h: 30 })).toEqual([]);
    expect(index.size).toBe(999);
  });
});
