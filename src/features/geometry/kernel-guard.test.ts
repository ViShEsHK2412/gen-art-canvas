// The guard must catch Paper going wrong. Paper rc.1 passes every awkward shape, so these tests make
// it go wrong on purpose: a throw, a NaN, and a plausible-looking but wrong result.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { circle, rect } from '../../../tests/fixtures/shapes/awkward';

const mode = vi.hoisted(() => ({ value: 'real' as 'real' | 'throw' | 'nan' | 'wrong' }));

vi.mock('paper/boolean', async original => {
  const real = await original<typeof import('paper/boolean')>();
  const square = (s: number) => ({ fillRule: 'nonzero' as const, paths: [{ segments: [[0, 0], [s, 0], [s, s], [0, s]], closed: true }] });
  const fake =
    <A extends unknown[]>(fn: (...args: A) => ReturnType<typeof real.unite>) =>
    (...args: A) => {
      if (mode.value === 'throw') throw new Error('Paper failed');
      if (mode.value === 'nan') return { fillRule: 'nonzero' as const, paths: [{ segments: [[0, 0], [Number.NaN, 0], [5, 5]], closed: true }] };
      // A valid shape of the wrong size: only the area check can catch it.
      if (mode.value === 'wrong') return square(3);
      return fn(...args);
    };
  return { ...real, unite: fake(real.unite), intersect: fake(real.intersect), subtract: fake(real.subtract), exclude: fake(real.exclude) };
});

const { guardLog, kernel } = await import('./kernel');

afterEach(() => {
  mode.value = 'real';
});

describe('the guard', () => {
  const a = [circle(0, 0, 50)], b = [rect(0, -25, 100, 50)];
  for (const m of ['throw', 'nan', 'wrong'] as const) {
    it(`falls back to Clipper2 when Paper's result ${m === 'throw' ? 'throws' : m === 'nan' ? 'has NaN in it' : 'has the wrong area'}`, () => {
      const real = kernel.boolean('unite', a, b, 'nonzero');
      expect(real.approximated).toBe(false);
      mode.value = m;
      guardLog.length = 0;
      const r = kernel.boolean('unite', a, b, 'nonzero');
      expect(r.approximated).toBe(true);
      expect(guardLog[0]!.reason).toBe(m === 'throw' ? 'threw' : m === 'nan' ? 'not-finite' : 'area');
      // The refitted result covers the same area as Paper's real one, within the guard's tolerance.
      mode.value = 'real';
      const want = kernel.area(real.paths);
      expect(Math.abs(kernel.area(r.paths) - want) / want).toBeLessThan(1e-3);
    });
  }
});
