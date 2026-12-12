import { wcagContrast } from 'culori';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SCHEMES, generatePalette } from './generate';
import { isPalette } from '.';

describe('generated palettes', () => {
  it('every scheme, hue and mode gives a valid palette with at least 2 distinct colours and ink at 3:1 or more', () => {
    fc.assert(
      fc.property(fc.constantFrom(...SCHEMES.map(s => s.value)), fc.double({ min: 0, max: 360, noNaN: true }), fc.boolean(), (scheme, hue, dark) => {
        const p = generatePalette(scheme, hue, dark);
        expect(isPalette(p)).toBe(true);
        expect(new Set([p.background, p.ink, ...p.accents]).size).toBeGreaterThanOrEqual(2);
        expect(wcagContrast(p.ink, p.background)).toBeGreaterThanOrEqual(3);
      }),
    );
  });

  it('is the same for the same inputs, and a rarer last accent', () => {
    expect(generatePalette('triad', 200)).toEqual(generatePalette('triad', 200));
    expect(generatePalette('triad', 200).weights).toEqual([1, 1, 0.4]);
    expect(generatePalette('accent', 10).accents).toHaveLength(1);
  });
});
