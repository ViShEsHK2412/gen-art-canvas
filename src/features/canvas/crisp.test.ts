import { describe, expect, it } from 'vitest';
import { CRISP_MAX_PIXELS, crispDensity, previewDensity } from './crisp';

describe('crisp density', () => {
  it('is 1 up to 1.25 screen pixels per canvas pixel', () => {
    expect(crispDensity(1, 1, 1080, 1080)).toBe(1);
    expect(crispDensity(1, 1.25, 1080, 1080)).toBe(1);
    expect(crispDensity(0.5, 2, 1080, 1080)).toBe(1);
  });

  it('is ceil(k × dpr), from 2 to 4', () => {
    expect(crispDensity(1, 1.5, 400, 400)).toBe(2);
    expect(crispDensity(2, 1, 400, 400)).toBe(2);
    expect(crispDensity(2.2, 1, 400, 400)).toBe(3);
    expect(crispDensity(4, 1.25, 400, 400)).toBe(4);
    expect(crispDensity(64, 2, 400, 400)).toBe(4);
  });

  it('is lowered until the picture is within 16 MP', () => {
    // 1080²: 4× is 18.7 MP, 3× is 10.5 MP.
    expect(crispDensity(8, 1, 1080, 1080)).toBe(3);
    // 4K: even 2× is 33 MP.
    expect(crispDensity(8, 1, 3840, 2160)).toBe(1);
    for (const [w, h] of [[1080, 1080], [2000, 1500], [4000, 4000], [1, 1]] as const) {
      const d = crispDensity(16, 2, w, h);
      expect(d === 1 || w * h * d * d <= CRISP_MAX_PIXELS).toBe(true);
    }
  });

  it('never replays an empty layer', () => {
    expect(crispDensity(8, 2, 0, 100)).toBe(1);
    expect(crispDensity(Number.NaN, 2, 100, 100)).toBe(1);
  });

  it('Draft halves the preview density', () => {
    expect(previewDensity('draft')).toBe(0.5);
    expect(previewDensity('full')).toBe(1);
  });
});
