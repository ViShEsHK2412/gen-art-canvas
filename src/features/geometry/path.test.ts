import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { cubicAt, flattenPath, toleranceFor } from './flatten';
import { pack, transferables, unpack } from './pack';
import { autoHandles, createPath, insertAfter, MAX_CHUNK, movePoint, moveHandle, pointById, points, removePoint, setMode, toCommands, toCubics, toSegmentValues, type NewPoint, type PathData, type PointMode } from './path';

const coord = fc.double({ min: -2000, max: 2000, noNaN: true }).map(n => (n === 0 ? 0 : n));
const handle = fc.option(fc.tuple(fc.double({ min: -300, max: 300, noNaN: true }), fc.double({ min: -300, max: 300, noNaN: true })), { nil: null });
const mode = fc.constantFrom<PointMode>('corner', 'smooth', 'symmetric', 'auto');
const newPoint: fc.Arbitrary<NewPoint> = fc.record({ x: coord, y: coord, in: handle, out: handle, mode });
const path: fc.Arbitrary<PathData> = fc.tuple(fc.array(newPoint, { minLength: 1, maxLength: 40 }), fc.boolean()).map(([pts, closed]) => createPath('p', pts, closed));

const ids = (p: PathData) => points(p).map(q => q.id);
const strip = (p: PathData) => points(p).map(({ id, x, y, mode: m }) => ({ id, x, y, mode: m }));

describe('the path model', () => {
  it('insert then delete restores ids and coordinates', () => {
    fc.assert(
      fc.property(path, newPoint, fc.nat(), (p, q, at) => {
        const all = points(p);
        const after = at % (all.length + 1) === all.length ? null : all[at % (all.length + 1)]!.id;
        const { path: grown, id } = insertAfter(p, after, { ...q, mode: 'corner' });
        expect(pointById(grown, id)).toBeDefined();
        const back = removePoint(grown, id);
        expect(strip(back)).toEqual(strip(p));
        // Only auto handles can depend on the neighbours; every other point is untouched.
        for (const pt of points(back)) if (pt.mode !== 'auto') expect(pt).toEqual(pointById(p, pt.id));
      }),
    );
  });

  it('ids are never reused, and no edit renumbers another point', () => {
    fc.assert(
      fc.property(path, fc.array(fc.tuple(fc.boolean(), fc.nat(), newPoint), { maxLength: 60 }), (start, steps) => {
        let p = start;
        const seen = new Set(ids(p));
        for (const [add, at, q] of steps) {
          const all = points(p);
          const before = ids(p);
          if (add || all.length < 2) {
            const res = insertAfter(p, all.length ? all[at % all.length]!.id : null, q);
            expect(seen.has(res.id)).toBe(false);
            seen.add(res.id);
            p = res.path;
            expect(ids(p).filter(i => i !== res.id)).toEqual(before);
          } else {
            const gone = all[at % all.length]!.id;
            p = removePoint(p, gone);
            expect(ids(p)).toEqual(before.filter(i => i !== gone));
          }
          expect(p.chunks.every(c => c.length > 0 && c.length <= MAX_CHUNK)).toBe(true);
        }
      }),
    );
  });

  it('a long path splits into chunks of at most 256, and one edit copies one chunk', () => {
    const p = createPath('long', Array.from({ length: 1000 }, (_, i) => ({ x: i, y: i % 7, in: null, out: null, mode: 'corner' as const })));
    expect(p.chunks.map(c => c.length)).toEqual([256, 256, 256, 232]);
    const moved = movePoint(p, 600, 5, 5);
    expect(moved.chunks.filter((c, i) => c !== p.chunks[i])).toHaveLength(1);
  });

  it('a mode change keeps the point where it is', () => {
    fc.assert(
      fc.property(path, fc.nat(), mode, (p, at, m) => {
        const pt = points(p)[at % points(p).length]!;
        const after = pointById(setMode(p, pt.id, m), pt.id)!;
        expect([after.x, after.y, after.mode]).toEqual([pt.x, pt.y, m]);
      }),
    );
  });

  it('smooth handles are collinear, symmetric ones mirrored, auto ones from the neighbours', () => {
    const p = createPath('m', [
      { x: 0, y: 0, in: null, out: null, mode: 'corner' },
      { x: 100, y: 0, in: [-10, 20], out: [30, 5], mode: 'corner' },
      { x: 200, y: 50, in: null, out: null, mode: 'corner' },
    ]);
    const cross = (a: [number, number], b: [number, number]) => a[0] * b[1] - a[1] * b[0];
    const smooth = pointById(setMode(p, 1, 'smooth'), 1)!;
    expect(cross(smooth.in!, smooth.out!)).toBeCloseTo(0, 9);
    expect(Math.hypot(...smooth.in!)).toBeCloseTo(Math.hypot(-10, 20), 9);
    expect(Math.hypot(...smooth.out!)).toBeCloseTo(Math.hypot(30, 5), 9);
    const sym = pointById(setMode(p, 1, 'symmetric'), 1)!;
    expect(sym.in![0]).toBeCloseTo(-sym.out![0], 9);
    expect(sym.in![1]).toBeCloseTo(-sym.out![1], 9);
    const auto = pointById(setMode(p, 1, 'auto'), 1)!;
    const want = autoHandles({ x: 100, y: 0 }, { x: 0, y: 0 }, { x: 200, y: 50 });
    expect([auto.in, auto.out]).toEqual([want.in, want.out]);
    expect(Math.hypot(...auto.in!)).toBeCloseTo(100 / 3, 9);
    expect(Math.hypot(...auto.out!)).toBeCloseTo(Math.hypot(100, 50) / 3, 9);
  });

  it('auto handles follow a moved neighbour; dragging an auto handle makes the point smooth', () => {
    let p = createPath('a', [
      { x: 0, y: 0, in: null, out: null, mode: 'corner' },
      { x: 100, y: 0, in: null, out: null, mode: 'auto' },
      { x: 200, y: 0, in: null, out: null, mode: 'corner' },
    ]);
    expect(pointById(p, 1)!.out).toEqual([100 / 3, 0]);
    p = movePoint(p, 2, 200, 100);
    expect(pointById(p, 1)!.out![1]).toBeGreaterThan(0);
    p = moveHandle(p, 1, 'out', [10, 10]);
    const pt = pointById(p, 1)!;
    expect(pt.mode).toBe('smooth');
    expect(pt.in![0] * pt.out![1] - pt.in![1] * pt.out![0]).toBeCloseTo(0, 9);
  });

  it('converts to cubics, Paper segments and drawing commands (a straight closing side is the close itself)', () => {
    const p = createPath('c', [
      { x: 0, y: 0, in: null, out: [10, 0], mode: 'corner' },
      { x: 100, y: 0, in: null, out: null, mode: 'corner' },
      { x: 100, y: 100, in: [0, -10], out: null, mode: 'corner' },
    ], true);
    expect(toCubics(p)).toEqual([
      [0, 0, 10, 0, 100, 0, 100, 0],
      [100, 0, 100, 0, 100, 90, 100, 100],
      [100, 100, 100, 100, 0, 0, 0, 0],
    ]);
    expect(toSegmentValues(p)[0]).toEqual([[0, 0], [0, 0], [10, 0]]);
    expect(toCommands([p])).toEqual([['M', 0, 0], ['C', 10, 0, 100, 0, 100, 0], ['C', 100, 0, 100, 90, 100, 100], ['Z']]);
  });
});

/** The distance from a point to a polyline. */
function distance(px: number, py: number, xy: Float64Array, closed: boolean): number {
  let best = Infinity;
  const n = xy.length / 2;
  for (let i = 0; i < n - 1 + (closed ? 1 : 0); i++) {
    const ax = xy[2 * i]!, ay = xy[2 * i + 1]!, bx = xy[(2 * (i + 1)) % xy.length]!, by = xy[(2 * (i + 1) + 1) % xy.length]!;
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(px - ax - t * dx, py - ay - t * dy));
  }
  return n === 1 ? Math.hypot(px - xy[0]!, py - xy[1]!) : best;
}

describe('flattening', () => {
  it('stays within the tolerance of the curve (sampled)', () => {
    fc.assert(
      fc.property(path, fc.constantFrom(0.01, 0.03, 0.125, 0.25, 1, 4), (p, tolerance) => {
        const line = flattenPath(p, tolerance);
        for (const c of toCubics(p))
          for (let k = 0; k <= 32; k++) {
            const [x, y] = cubicAt(c, k / 32);
            expect(distance(x, y, line.xy, line.closed)).toBeLessThanOrEqual(tolerance * 1.0001 + 1e-9);
          }
      }),
      { numRuns: 150 },
    );
  });

  it('holds on the shapes a chord test gets wrong: a loop whose ends meet, and a spike that doubles back', () => {
    const loop = createPath('loop', [
      { x: 0, y: 0, in: null, out: [300, -300], mode: 'corner' },
      { x: 0, y: 0, in: [-300, -300], out: null, mode: 'corner' },
    ]);
    const spike = createPath('spike', [
      { x: 0, y: 0, in: null, out: [2.7e-8, 0], mode: 'corner' },
      { x: 0, y: 0, in: [0, -300], out: null, mode: 'corner' },
    ]);
    for (const p of [loop, spike])
      for (const tolerance of [0.01, 0.25]) {
        const line = flattenPath(p, tolerance);
        for (let k = 0; k <= 256; k++) {
          const [x, y] = cubicAt(toCubics(p)[0]!, k / 256);
          expect(distance(x, y, line.xy, false)).toBeLessThanOrEqual(tolerance);
        }
      }
  });

  it('a circle at 0.25 px takes a few dozen points, not hundreds', () => {
    const k = 0.5523 * 100;
    const circle = createPath('o', [
      { x: 100, y: 0, in: [0, -k], out: [0, k], mode: 'symmetric' },
      { x: 0, y: 100, in: [k, 0], out: [-k, 0], mode: 'symmetric' },
      { x: -100, y: 0, in: [0, k], out: [0, -k], mode: 'symmetric' },
      { x: 0, y: -100, in: [-k, 0], out: [k, 0], mode: 'symmetric' },
    ], true);
    const n = flattenPath(circle, 0.25).xy.length / 2;
    expect(n).toBeGreaterThan(16);
    expect(n).toBeLessThanOrEqual(128);
  });

  it('flat parts get few points: a straight path is just its corners', () => {
    const p = createPath('s', [0, 1, 2, 3].map(i => ({ x: i * 100, y: 0, in: null, out: null, mode: 'corner' as const })));
    expect([...flattenPath(p, 0.25).xy]).toEqual([0, 0, 100, 0, 200, 0, 300, 0]);
  });

  it('the tolerance is a power of two, the same within a 2× zoom band, and halves per band', () => {
    fc.assert(
      fc.property(fc.integer({ min: -8, max: 8 }), fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }), fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }), fc.constantFrom(1, 2, 3), (k, a, b, dpr) => {
        // Two zooms in the band (2^k, 2^(k+1)] of zoom × dpr.
        const za = (2 ** k * (2 - a)) / dpr, zb = (2 ** k * (2 - b)) / dpr;
        // Rounding can land a zoom on the band's lower edge, which belongs to the band below.
        const inBand = (z: number) => z * dpr > 2 ** k && z * dpr <= 2 ** (k + 1) && z * 2 * dpr > 2 ** (k + 1);
        fc.pre(inBand(za) && inBand(zb));
        const t = toleranceFor(za, dpr);
        expect(toleranceFor(zb, dpr)).toBe(t);
        expect(Number.isInteger(Math.log2(t))).toBe(true);
        expect(t).toBeLessThanOrEqual(0.25 / (za * dpr));
        expect(t).toBeGreaterThan(0.125 / (za * dpr));
        expect(toleranceFor(za * 2, dpr)).toBe(t / 2);
      }),
    );
  });
});

describe('packed geometry', () => {
  it('a pack and unpack round trip is exact to float32, with every path in its object', () => {
    fc.assert(
      fc.property(fc.array(fc.array(path, { maxLength: 3 }), { maxLength: 4 }), objects => {
        const packed = pack(objects);
        const back = unpack(packed);
        const want = objects.flatMap((list, o) =>
          list.map(p => {
            const all = points(p);
            return { object: o, start: [Math.fround(all[0]!.x), Math.fround(all[0]!.y)], segments: toCubics(p).map(c => c.slice(2).map(Math.fround)), closed: p.closed };
          }),
        );
        expect(back).toEqual(want);
        expect(transferables(packed)).toHaveLength(4);
      }),
    );
  });

  it('its buffers transfer, and are emptied on the sending side', () => {
    const packed = pack([[createPath('t', [{ x: 1, y: 2, in: null, out: null, mode: 'corner' }, { x: 3, y: 4, in: null, out: null, mode: 'corner' }])]]);
    const copy = structuredClone(packed, { transfer: transferables(packed) });
    expect(packed.xy.length).toBe(0);
    expect(unpack(copy)[0]!.segments).toEqual([[1, 2, 3, 4, 3, 4]]);
  });
});
