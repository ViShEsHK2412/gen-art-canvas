import { describe, expect, it } from 'vitest';
import { markCenter, mod, rulerLabels, rulerMarks, rulerSpacing } from './graphite-ruler';

describe('ruler spacing: the smallest {1, 2, 5} × 10ⁿ at ≥ 80 screen px', () => {
  it.each([
    [0.01, 10_000],
    [0.05, 2000],
    [0.1, 1000],
    [0.25, 500],
    [0.5, 200],
    [1, 100],
    [2, 50],
    [4, 20],
    [8, 10],
    [16, 5],
    [32, 5],
    [64, 2],
    [1000, 0.1],
  ])('at zoom %s the interval is %s art px', (zoom, interval) => {
    const s = rulerSpacing(zoom);
    expect(s.interval).toBeCloseTo(interval, 9);
    expect(s.spacing).toBeGreaterThanOrEqual(80 - 1e-6);
  });
});

describe('marks and labels (Graphite)', () => {
  it('mod floors and wraps negatives', () => {
    expect(mod(-30, 100)).toBe(70);
    expect(mod(250, 100)).toBe(50);
  });

  it('a mark covers whole device pixels', () => {
    expect(markCenter(10.3, 1)).toBe(9.5);
    expect(markCenter(10.3, 2)).toBe(10); // two device px thick: (round(20.6) - 1) / 2
  });

  it('every tenth mark is major, every second minor, the rest micro', () => {
    const m = rulerMarks(0, 100, 200, 1);
    const lengths = m.slice(0, 11).map(x => x.length);
    expect(lengths).toEqual([16, 3, 6, 3, 6, 3, 6, 3, 6, 3, 16]);
    expect(m[1]!.at - m[0]!.at).toBeCloseTo(10, 6);
  });

  it('labels count from the artboard origin, negatives to its left', () => {
    const l = rulerLabels(150, 100, 100, 400, 1);
    expect(l.map(x => x.text)).toEqual(['-200', '-100', '0', '100', '200']);
    expect(l[2]!.at).toBe(150);
  });

  it('fractional intervals print without trailing zeros', () => {
    expect(rulerLabels(0, 100, 0.1, 250, 1).map(x => x.text)).toEqual(['-0.1', '0', '0.1', '0.2']);
  });
});
