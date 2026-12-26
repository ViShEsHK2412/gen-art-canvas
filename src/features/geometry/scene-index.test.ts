import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SceneIndex, type Rect } from './scene-index';

/** What a linear scan says meets the rectangle (touching counts), as the index must. */
const meets = (a: Rect, b: Rect) => a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;

const coord = fc.integer({ min: -500, max: 500 });
const size = fc.integer({ min: 0, max: 200 });
const rect = fc.record({ x: coord, y: coord, w: size, h: size });
const id = fc.integer({ min: 0, max: 30 }).map(n => `o${n}`);
const op = fc.oneof(
  fc.record({ kind: fc.constant('set' as const), id, rect }),
  fc.record({ kind: fc.constant('remove' as const), id }),
);

describe('the scene index matches a linear scan (2.5)', () => {
  it('after random inserts, moves and deletes, rect and point queries agree', () => {
    fc.assert(
      fc.property(fc.array(op, { maxLength: 80 }), rect, fc.record({ x: coord, y: coord }), fc.integer({ min: 0, max: 20 }), (ops, query, p, margin) => {
        const index = new SceneIndex();
        const truth = new Map<string, Rect>();
        for (const o of ops) {
          if (o.kind === 'set') {
            index.update(o.id, o.rect);
            truth.set(o.id, o.rect);
          } else {
            index.remove(o.id);
            truth.delete(o.id);
          }
        }
        const scan = (r: Rect) => [...truth].filter(([, b]) => meets(b, r)).map(([k]) => k).sort();
        expect(index.search(query).sort()).toEqual(scan(query));
        expect(index.searchPoint(p, margin).sort()).toEqual(scan({ x: p.x - margin, y: p.y - margin, w: 2 * margin, h: 2 * margin }));
        expect(index.size).toBe(truth.size);
      }),
      { numRuns: 300 },
    );
  });

  it('an unchanged box leaves the tree alone, and retain drops deleted ids', () => {
    const index = new SceneIndex();
    expect(index.update('a', { x: 0, y: 0, w: 10, h: 10 })).toBe(true);
    expect(index.update('a', { x: 0, y: 0, w: 10, h: 10 })).toBe(false);
    expect(index.update('a', { x: 1, y: 0, w: 10, h: 10 })).toBe(true);
    index.update('b', { x: 50, y: 50, w: 1, h: 1 });
    index.retain(k => k === 'b');
    expect(index.has('a')).toBe(false);
    expect(index.searchPoint({ x: 51, y: 51 })).toEqual(['b']);
  });

  it('one bounds update with 10,000 objects takes at most 0.2 ms (2 ms would call for flatbush, 19 §5)', () => {
    const index = new SceneIndex();
    const n = 10_000;
    index.load(Array.from({ length: n }, (_, i) => ({ id: `o${i}`, bbox: { x: (i % 100) * 20, y: Math.floor(i / 100) * 20, w: 15, h: 15 } })));
    const runs = 2000;
    for (let i = 0; i < 200; i++) index.update(`o${i}`, { x: i, y: i, w: 15, h: 15 }); // warm up
    const t0 = performance.now();
    for (let i = 0; i < runs; i++) {
      const k = (i * 7919) % n;
      index.update(`o${k}`, { x: (i % 97) * 21, y: (i % 89) * 23, w: 15, h: 15 });
    }
    const each = (performance.now() - t0) / runs;
    console.info(`[scene-index] one update with ${n} objects: ${(each * 1000).toFixed(1)} µs`);
    expect(each).toBeLessThan(0.2);
  });
});
