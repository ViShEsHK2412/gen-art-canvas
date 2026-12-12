import { describe, expect, it } from 'vitest';
import { choiceFor, clampSide, sizeOf } from './artboard-sizes';

describe('artboard sizes', () => {
  it('matches a size to its preset, or Custom', () => {
    expect(choiceFor('auto')).toBe('auto');
    expect(choiceFor({ width: 1080, height: 1350 })).toBe('1080x1350');
    expect(choiceFor({ width: 1350, height: 1080 })).toBe('custom');
    expect(choiceFor({ width: 800, height: 800 })).toBe('custom');
    expect(sizeOf('2480x3508')).toEqual({ width: 2480, height: 3508 });
    expect(sizeOf('custom')).toBeNull();
    expect(sizeOf('auto')).toBeNull();
  });

  it('clamps typed sides to 1–16384 whole pixels', () => {
    expect(clampSide(0)).toEqual({ value: 1, clamped: true });
    expect(clampSide(99999)).toEqual({ value: 16384, clamped: true });
    expect(clampSide(1080.4)).toEqual({ value: 1080, clamped: false });
    expect(clampSide(-5)).toEqual({ value: 1, clamped: true });
    expect(clampSide(16384)).toEqual({ value: 16384, clamped: false });
  });
});
