import { describe, expect, it } from 'vitest';
import { createGeo } from '@/geo/geo.js';

const geo = createGeo(1);
const N = 12;
/** A grid with the given live cells. */
const grid = (live: Array<[number, number]>) => {
  const c = new Uint8Array(N * N);
  for (const [x, y] of live) c[y * N + x] = 1;
  return c;
};
const run = (cells: Uint8Array, rule: string, steps: number) => {
  let c = cells;
  for (let i = 0; i < steps; i++) c = geo.cellular(c, N, N, rule);
  return c;
};

describe('geo.cellular rules', () => {
  const LIFE = 'B3/S23';
  it('Life: a blinker has period 2', () => {
    const blinker = grid([[4, 5], [5, 5], [6, 5]]);
    const one = run(blinker, LIFE, 1);
    expect(one).not.toEqual(blinker);
    expect(one).toEqual(grid([[5, 4], [5, 5], [5, 6]]));
    expect(run(blinker, LIFE, 2)).toEqual(blinker);
  });

  it('Life: a block never changes', () => {
    const block = grid([[3, 3], [4, 3], [3, 4], [4, 4]]);
    expect(run(block, LIFE, 5)).toEqual(block);
  });

  it('Life: a glider moves one cell diagonally every 4 generations, wrapping', () => {
    const glider: Array<[number, number]> = [[1, 0], [2, 1], [0, 2], [1, 2], [2, 2]];
    expect(run(grid(glider), LIFE, 4)).toEqual(grid(glider.map(([x, y]) => [x + 1, y + 1])));
    expect(run(grid(glider), LIFE, 4 * N)).toEqual(grid(glider));
  });

  it('HighLife: also born with 6 neighbours, otherwise as Life', () => {
    // A dead cell with 6 live neighbours (and nothing else nearby changing it).
    const six = grid([[4, 4], [5, 4], [6, 4], [4, 6], [5, 6], [6, 6]]);
    expect(run(six, 'B36/S23', 1)[5 * N + 5]).toBe(1);
    expect(run(six, LIFE, 1)[5 * N + 5]).toBe(0);
  });

  it("Day & Night: the inverse of a pattern evolves as the inverse (it treats on and off alike)", () => {
    const g = createGeo(7);
    const soup = g.withSeed(3, () => Uint8Array.from({ length: N * N }, () => (g.rand() < 0.4 ? 1 : 0)));
    const inverse = (c: Uint8Array) => c.map(v => 1 - v);
    const DN = 'B3678/S34678';
    expect(run(inverse(soup), DN, 6)).toEqual(inverse(run(soup, DN, 6)));
  });

  it("Brian's Brain: on, then dying, then off; off turns on with exactly 2 on neighbours", () => {
    const pair = grid([[5, 5], [6, 5]]);
    const one = run(pair, 'brain', 1);
    expect(one[5 * N + 5]).toBe(2);
    expect(one[4 * N + 5]).toBe(1); // above the pair: 2 on neighbours
    expect(run(pair, 'brain', 2)[5 * N + 5]).toBe(0);
  });

  it('refuses an unknown rule', () => {
    expect(() => geo.cellular(new Uint8Array(4), 2, 2, 'conway')).toThrow(/B3\/S23/);
  });
});
