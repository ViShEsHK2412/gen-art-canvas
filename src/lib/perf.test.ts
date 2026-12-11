import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { contexts, owned, Ring } from './perf';

describe('Ring', () => {
  it('keeps only the last `size` values', () => {
    const r = new Ring(3);
    for (const v of [1, 2, 3, 4, 5]) r.push(v);
    expect(r.length).toBe(3);
    expect(r.mean()).toBe(4);
  });

  it('gives the nearest-rank percentile', () => {
    const r = new Ring(100);
    for (let i = 1; i <= 100; i++) r.push(i);
    expect(r.percentile(95)).toBe(95);
    expect(r.percentile(100)).toBe(100);
    expect(r.percentile(0)).toBe(1);
  });

  it('is 0 when empty', () => {
    expect(new Ring(4).percentile(95)).toBe(0);
    expect(new Ring(4).mean()).toBe(0);
  });

  it('p95 lies between the smallest and largest value kept', () => {
    fc.assert(
      fc.property(fc.array(fc.double({ min: 0, max: 1000, noNaN: true }), { minLength: 1, maxLength: 300 }), vs => {
        const r = new Ring(120);
        for (const v of vs) r.push(v);
        const kept = vs.slice(-120);
        const p = r.percentile(95);
        return p >= Math.min(...kept) && p <= Math.max(...kept);
      }),
    );
  });
});

describe('contexts', () => {
  it('counts acquire and release per kind and never goes negative', () => {
    const start = contexts.live();
    contexts.acquire('pixi-layer');
    contexts.acquire('pixi-layer');
    contexts.release('pixi-layer');
    expect(contexts.live('pixi-layer')).toBe(1);
    contexts.release('pixi-layer');
    contexts.release('pixi-layer');
    expect(contexts.live('pixi-layer')).toBe(0);
    expect(contexts.live()).toBe(start);
  });
});

describe('owned', () => {
  it('tracks bitmap bytes and never goes negative', () => {
    owned.add(10, 10);
    expect(owned.bytes).toBe(400);
    owned.remove(10, 10);
    owned.remove(10, 10);
    expect(owned.bytes).toBe(0);
  });
});
