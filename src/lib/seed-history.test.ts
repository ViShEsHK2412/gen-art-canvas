import { describe, expect, it } from 'vitest';
import { SEED_HISTORY, rolled, stepped } from './seed-history';

describe('seed history', () => {
  it('the first roll keeps the seed it started from', () => {
    expect(rolled(undefined, 5, 9)).toEqual({ seeds: [5, 9], at: 1 });
  });

  it('steps back and forward, and stops at both ends', () => {
    const h = rolled(rolled(undefined, 1, 2), 2, 3);
    expect(h).toEqual({ seeds: [1, 2, 3], at: 2 });
    expect(stepped(h, 1)).toBeNull();
    const back = stepped(stepped(h, -1)!, -1)!;
    expect(back.seeds[back.at]).toBe(1);
    expect(stepped(back, -1)).toBeNull();
    expect(stepped(undefined, -1)).toBeNull();
  });

  it('rolling after stepping back drops the seeds ahead', () => {
    const h = stepped(rolled(rolled(undefined, 1, 2), 2, 3), -1)!;
    expect(rolled(h, 2, 7)).toEqual({ seeds: [1, 2, 7], at: 2 });
  });

  it('a seed typed in since the last roll joins the history before the new one', () => {
    expect(rolled({ seeds: [1, 2], at: 1 }, 40, 41)).toEqual({ seeds: [1, 2, 40, 41], at: 3 });
  });

  it('keeps the last 20', () => {
    let h = rolled(undefined, 0, 1);
    for (let i = 2; i < 30; i++) h = rolled(h, i - 1, i);
    expect(h.seeds).toHaveLength(SEED_HISTORY);
    expect(h.seeds[0]).toBe(10);
    expect(h.seeds[h.at]).toBe(29);
  });
});
